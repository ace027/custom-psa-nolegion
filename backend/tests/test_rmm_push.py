"""RMM push outbox: services enqueue, the worker delivers with retries."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import text

from app import db as dbmod
from app import rmm_push, webhooks
from app.integrations import registry
from app.integrations.base import VendorError
from app.integrations.custom_rmm import RmmHttpError

SECRET = "rmm-super-secret"
RMM = {
    "kind": "rmm",
    "name": "Custom RMM",
    "base_url": "https://rmm.example.com",
    "credentials": {
        "tenant_id": "11111111-1111-1111-1111-111111111111",
        "client_id": "11111111-1111-1111-1111-111111111111",
        "client_secret": SECRET,
    },
    "config": {"app_id_uri": "api://custom-rmm"},
}


class FakeRmm:
    def __init__(self):
        self.calls = []
        self.fail: Exception | None = None
        self.offboard_error: Exception | None = None
        self.ids: dict[int, str] = {}
        self.site_ids: dict[int, str] = {}

    def put_client(self, psa_company_id, name, status="active"):
        if self.fail:
            raise self.fail
        self.calls.append(("put_client", psa_company_id, name, status))
        return {"id": self.ids.setdefault(psa_company_id, str(uuid.uuid4()))}

    def put_site(self, psa_company_id, psa_site_id, name):
        if self.fail:
            raise self.fail
        self.calls.append(("put_site", psa_company_id, psa_site_id, name))
        return {"id": self.site_ids.setdefault(psa_site_id, str(uuid.uuid4()))}

    def offboard_client(self, psa_company_id):
        if self.offboard_error:
            raise self.offboard_error
        self.calls.append(("offboard", psa_company_id))
        return {}


@pytest.fixture
def rmm(monkeypatch, admin):
    fake = FakeRmm()
    monkeypatch.setattr(registry, "build_adapter", lambda integration: fake)
    r = admin.post("/api/v1/integrations", json=RMM)
    assert r.status_code == 201, r.text
    fake.integration_id = r.json()["id"]
    return fake


def deliver(now=None):
    with dbmod.new_session() as db:
        return rmm_push.deliver_due(db, now or datetime.now(UTC) + timedelta(seconds=1))


def jobs(owner):
    return owner.execute(
        text("SELECT kind, key, status, attempts, last_error FROM rmm_push_jobs ORDER BY id")
    ).all()


def test_no_rmm_integration_means_no_jobs(admin, owner, make_org):
    org = make_org("Acme Corp")
    admin.patch(f"/api/v1/organizations/{org['id']}", json={"name": "Acme Inc"})
    assert jobs(owner) == []


def test_enqueues_coalesce_and_deliver_stores_the_client_id(admin, owner, rmm, make_org):
    org = make_org("Acme Corp")
    admin.patch(f"/api/v1/organizations/{org['id']}", json={"name": "Acme Inc"})
    assert jobs(owner) == [("client", str(org["id"]), "pending", 0, None)]
    assert deliver() == 1
    assert rmm.calls == [("put_client", org["id"], "Acme Inc", "active")]
    stored = owner.execute(text("SELECT rmm_client_id FROM organizations")).scalar()
    assert str(stored) == rmm.ids[org["id"]]
    assert jobs(owner)[0][2] == "done"
    assert deliver() == 0


def test_site_waits_for_the_client_without_counting_an_attempt(admin, owner, rmm, make_org):
    org = make_org("Acme Corp")
    site = admin.post(f"/api/v1/organizations/{org['id']}/sites", json={"name": "HQ"}).json()
    # make the client job unavailable so the site job runs first
    owner.execute(text("UPDATE rmm_push_jobs SET status='done' WHERE kind='client'"))
    assert deliver() == 0
    row = [j for j in jobs(owner) if j[0] == "site"][0]
    assert row[2:4] == ("pending", 0) and rmm.calls == []
    owner.execute(text("UPDATE rmm_push_jobs SET status='pending' WHERE kind='client'"))
    owner.execute(text("UPDATE rmm_push_jobs SET next_attempt_at = now()"))
    assert deliver() == 2
    assert rmm.calls[-1] == ("put_site", org["id"], site["id"], "HQ")


def test_linking_a_client_queues_its_active_sites_after_the_client_job(admin, owner, rmm, make_org):
    org = make_org("Acme Corp")
    hq = admin.post(f"/api/v1/organizations/{org['id']}/sites", json={"name": "HQ"}).json()
    branch = admin.post(f"/api/v1/organizations/{org['id']}/sites", json={"name": "Branch"}).json()
    old = admin.post(f"/api/v1/organizations/{org['id']}/sites", json={"name": "Old"}).json()
    owner.execute(text("UPDATE sites SET archived_at = now() WHERE id = :i"), {"i": old["id"]})
    make_org("Empty Co")  # a client with no sites queues no site jobs
    owner.execute(text("DELETE FROM rmm_push_jobs WHERE kind='site'"))
    assert deliver() == 2  # both client jobs
    site_jobs = [j for j in jobs(owner) if j[0] == "site"]
    assert sorted(j[1] for j in site_jobs) == sorted([str(hq["id"]), str(branch["id"])])
    assert {j[2] for j in site_jobs} == {"pending"}
    assert deliver() == 2
    sent = [c for c in rmm.calls if c[0] == "put_site"]
    assert sorted(c[2] for c in sent) == sorted([hq["id"], branch["id"]])
    assert rmm.calls.index(sent[0]) > rmm.calls.index(
        ("put_client", org["id"], "Acme Corp", "active")
    )
    deliver()  # client already linked: no new site jobs
    assert len([j for j in jobs(owner) if j[0] == "site"]) == 2


def test_archive_offboards_and_404_counts_as_done(admin, owner, rmm, make_org):
    org = make_org("Acme Corp")
    deliver()
    admin.post(f"/api/v1/organizations/{org['id']}/archive")
    rmm.offboard_error = RmmHttpError(404, "RMM returned HTTP 404")
    assert deliver() == 1
    assert [j[2] for j in jobs(owner) if j[0] == "offboard"] == ["done"]
    rmm.offboard_error = None
    admin.post(f"/api/v1/organizations/{org['id']}/unarchive")
    admin.post(f"/api/v1/organizations/{org['id']}/archive")
    deliver()
    assert ("offboard", org["id"]) in rmm.calls


def test_restore_requeues_technicians_after_the_client(admin, owner, rmm, make_org):
    rmm.put_technician_clients = lambda oid, name, ids: rmm.calls.append(("put_tech", oid))
    owner.execute(
        text("UPDATE users SET entra_oid = :o WHERE id = :u"),
        {"o": "1ca6e077-0000-0000-0000-000000000001", "u": admin.user["id"]},
    )
    org = make_org("Acme Corp")
    deliver()
    admin.post(f"/api/v1/organizations/{org['id']}/archive")
    deliver()
    rmm.calls.clear()
    admin.post(f"/api/v1/organizations/{org['id']}/unarchive")
    pending = [j[0] for j in jobs(owner) if j[2] == "pending"]
    assert sorted(pending) == ["client", "technician"]
    deliver()
    kinds = [c[0] for c in rmm.calls]
    assert kinds[0] == "put_client" and "put_tech" in kinds


def test_failure_backs_off_then_fails_after_max_attempts(admin, owner, rmm, make_org):
    make_org("Acme Corp")
    rmm.fail = VendorError("RMM returned HTTP 500 for PUT /x")
    now = datetime.now(UTC) + timedelta(seconds=1)
    assert deliver(now) == 0
    row = jobs(owner)[0]
    assert row[2:4] == ("pending", 1) and "HTTP 500" in row[4]
    assert deliver(now) == 0  # backoff has not elapsed
    assert jobs(owner)[0][3] == 1
    for _ in range(1, webhooks.MAX_ATTEMPTS):
        now += timedelta(hours=7)
        deliver(now)
    row = jobs(owner)[0]
    assert row[2] == "failed" and row[3] == webhooks.MAX_ATTEMPTS
    assert SECRET not in row[4]
    with dbmod.new_session() as db:
        st = rmm_push.status(db, rmm.integration_id)
    assert st["pending"] == 0 and st["failed"] == 1 and "HTTP 500" in st["last_error"]


def test_a_2xx_without_a_client_id_counts_as_a_failed_attempt(admin, owner, rmm, make_org):
    make_org("Acme Corp")
    rmm.put_client = lambda *a, **k: {}
    now = datetime.now(UTC) + timedelta(seconds=1)
    assert deliver(now) == 0
    row = jobs(owner)[0]
    assert row[2:4] == ("pending", 1) and "no valid client id" in row[4]
    assert deliver(now) == 0  # backed off, not retried every tick
    assert jobs(owner)[0][3] == 1


def test_site_job_stores_and_updates_the_rmm_site_id(admin, owner, rmm, make_org):
    org = make_org("Acme Corp")
    site = admin.post(f"/api/v1/organizations/{org['id']}/sites", json={"name": "HQ"}).json()
    assert deliver() == 2
    stored = owner.execute(text("SELECT rmm_site_id FROM sites")).scalar()
    assert str(stored) == rmm.site_ids[site["id"]]
    rmm.site_ids[site["id"]] = str(uuid.uuid4())  # the RMM's id changed
    admin.patch(f"/api/v1/sites/{site['id']}", json={"name": "Head Office"})
    owner.execute(text("UPDATE rmm_push_jobs SET next_attempt_at = now()"))
    deliver()
    stored = owner.execute(text("SELECT rmm_site_id FROM sites")).scalar()
    assert str(stored) == rmm.site_ids[site["id"]]


def test_a_2xx_without_a_site_id_counts_as_a_failed_attempt(admin, owner, rmm, make_org):
    org = make_org("Acme Corp")
    admin.post(f"/api/v1/organizations/{org['id']}/sites", json={"name": "HQ"})
    rmm.put_site = lambda *a, **k: {}
    now = datetime.now(UTC) + timedelta(seconds=1)
    assert deliver(now) == 1  # the client job settles; the site job does not
    row = [j for j in jobs(owner) if j[0] == "site"][0]
    assert row[2:4] == ("pending", 1) and "no valid site id" in row[4]
    assert owner.execute(text("SELECT rmm_site_id FROM sites")).scalar() is None


def test_status_counts_pending(admin, rmm, make_org):
    make_org("Acme Corp")
    with dbmod.new_session() as db:
        assert rmm_push.status(db, rmm.integration_id) == {
            "pending": 1,
            "failed": 0,
            "last_error": None,
        }


def test_credentials_can_be_rotated_after_a_reconcile(admin, rmm):
    with dbmod.new_session() as db:
        rmm_push.reconcile_due(db, datetime.now(UTC))
    assert "rmm_reconciled_at" in admin.get("/api/v1/integrations").json()[0]["config"]
    url = f"/api/v1/integrations/{rmm.integration_id}"
    r = admin.patch(url, json={"credentials": RMM["credentials"]})
    assert r.status_code == 200, r.text
    r = admin.patch(
        url, json={"config": {"app_id_uri": "api://other"}, "credentials": RMM["credentials"]}
    )
    assert r.status_code == 200, r.text
    assert "rmm_reconciled_at" in r.json()["config"]
