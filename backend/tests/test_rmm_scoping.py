"""Technician scope push to the RMM: payloads fail closed, triggers enqueue, daily reconcile,
push status and retry."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import text

from app import db as dbmod
from app import rmm_push
from app.auth import oidc
from app.integrations import registry
from tests.test_rmm_push import RMM, FakeRmm, deliver, jobs


class TechRmm(FakeRmm):
    def put_technician_clients(self, tech_id, display_name, psa_company_ids):
        if self.fail:
            raise self.fail
        self.calls.append(("tech", tech_id, display_name, psa_company_ids))
        return {}


@pytest.fixture
def rmm(monkeypatch, admin):
    fake = TechRmm()
    monkeypatch.setattr(registry, "build_adapter", lambda integration: fake)
    r = admin.post("/api/v1/integrations", json=RMM)
    assert r.status_code == 201, r.text
    fake.integration_id = r.json()["id"]
    return fake


def link_org(owner, make_org, name):
    org = make_org(name)
    owner.execute(
        text("UPDATE organizations SET rmm_client_id = gen_random_uuid() WHERE id = :i"),
        {"i": org["id"]},
    )
    return org["id"]


def staff(make_user, owner, role, email, oid="oid-x", active=True):
    u = make_user(role, email, active)
    if oid:
        owner.execute(
            text("UPDATE users SET entra_oid = :o WHERE id = :i"), {"o": oid, "i": u["id"]}
        )
    return u


def tech_calls(rmm):
    return [c for c in rmm.calls if c[0] == "tech"]


def test_tech_gets_all_linked_clients_and_others_get_empty(rmm, owner, make_user, make_org):
    a, b = link_org(owner, make_org, "A"), link_org(owner, make_org, "B")
    owner.execute(text("UPDATE organizations SET archived_at = now() WHERE id = :i"), {"i": b})
    make_org("Unlinked")
    owner.execute(text("DELETE FROM rmm_push_jobs"))  # keep it unlinked
    staff(make_user, owner, "tech", "t@example.com", "oid-t")
    staff(make_user, owner, "read_only", "r@example.com", "oid-r")
    staff(make_user, owner, "tech", "off@example.com", "oid-off", active=False)
    with dbmod.new_session() as db:
        rmm_push.enqueue_all_technicians(db)
        db.commit()
    deliver()
    got = {c[1]: c[3] for c in tech_calls(rmm)}
    assert got["oid-t"] == [a]
    assert got["oid-r"] == [] and got["oid-off"] == []


def test_user_without_oid_makes_no_call(rmm, owner, make_user):
    staff(make_user, owner, "tech", "t@example.com", oid=None)
    with dbmod.new_session() as db:
        rmm_push.enqueue(
            db, "technician", owner.execute(text("SELECT id FROM users WHERE role='tech'")).scalar()
        )
        db.commit()
    deliver()
    assert tech_calls(rmm) == []
    assert jobs(owner)[0][2] == "done"


def test_deactivated_user_next_attempt_sends_empty(rmm, owner, make_user, make_org, admin):
    link_org(owner, make_org, "A")
    u = staff(make_user, owner, "tech", "t@example.com", "oid-t")
    assert admin.patch(f"/api/v1/users/{u['id']}", json={"is_active": False}).status_code == 200
    deliver()
    assert tech_calls(rmm) == [("tech", "oid-t", "tech user", [])]


def test_role_change_and_create_enqueue(rmm, owner, make_user, admin):
    u = staff(make_user, owner, "read_only", "r@example.com", "oid-r")
    assert jobs(owner) == []
    admin.patch(f"/api/v1/users/{u['id']}", json={"role": "tech"})
    assert [(j[0], j[1]) for j in jobs(owner)] == [("technician", str(u["id"]))]
    owner.execute(text("DELETE FROM rmm_push_jobs"))
    admin.patch(f"/api/v1/users/{u['id']}", json={"role": "tech"})  # unchanged
    assert jobs(owner) == []
    r = admin.post(
        "/api/v1/users", json={"email": "n@example.com", "display_name": "N", "role": "tech"}
    )
    assert jobs(owner)[0][1] == str(r.json()["id"])


def test_first_login_binding_enqueues(rmm, owner, make_user, monkeypatch):
    u = make_user("tech", "tech@example.com")
    monkeypatch.setattr(oidc, "get_settings", lambda: type("S", (), {"entra_tenant_id": "t1"})())
    with dbmod.new_session() as db:
        oidc.resolve_user_from_claims(
            db, {"tid": "t1", "oid": "oid-1", "email": "tech@example.com"}
        )
        db.commit()
    assert [(j[0], j[1]) for j in jobs(owner)] == [("technician", str(u["id"]))]


def test_linking_a_client_enqueues_every_technician(rmm, owner, make_user, make_org):
    staff(make_user, owner, "tech", "t1@example.com", "oid-1")
    staff(make_user, owner, "manager", "t2@example.com", "oid-2")
    org = make_org("Acme")
    deliver()  # client job stores the rmm id
    kinds = sorted(j[0] for j in jobs(owner) if j[2] == "pending")
    assert kinds == ["technician", "technician"]
    deliver()
    assert sorted(c[1] for c in tech_calls(rmm)) == ["oid-1", "oid-2"]
    assert all(c[3] == [org["id"]] for c in tech_calls(rmm))


def test_reconcile_runs_once_per_24h(rmm, owner, make_user, make_org):
    org = link_org(owner, make_org, "Acme")
    site = owner.execute(
        text("INSERT INTO sites (organization_id, name) VALUES (:o, 'HQ') RETURNING id"), {"o": org}
    ).scalar()
    staff(make_user, owner, "tech", "t@example.com", "oid-t")
    now = datetime.now(UTC)
    with dbmod.new_session() as db:
        rmm_push.reconcile_due(db, now)
    assert sorted((j[0], j[1]) for j in jobs(owner)) == sorted(
        [
            ("client", str(org)),
            ("site", str(site)),
            (
                "technician",
                str(owner.execute(text("SELECT id FROM users WHERE role='tech'")).scalar()),
            ),
        ]
    )
    owner.execute(text("DELETE FROM rmm_push_jobs"))
    with dbmod.new_session() as db:
        rmm_push.reconcile_due(db, now + timedelta(hours=23))
    assert jobs(owner) == []
    with dbmod.new_session() as db:
        rmm_push.reconcile_due(db, now + timedelta(hours=25))
    assert len(jobs(owner)) == 3


def test_view_shows_counts_and_retry_requeues(rmm, owner, admin, make_org, login):
    make_org("Acme")
    owner.execute(text("UPDATE rmm_push_jobs SET status='failed', last_error='boom'"))
    iid = rmm.integration_id
    push = admin.get("/api/v1/integrations").json()[0]["rmm_push"]
    assert push == {"pending": 0, "failed": 1, "last_error": "boom"}
    assert (
        login("tech", "t@example.com")
        .post(f"/api/v1/integrations/{iid}/rmm-push/retry")
        .status_code
        == 403
    )
    r = admin.post(f"/api/v1/integrations/{iid}/rmm-push/retry")
    assert r.status_code == 200 and r.json() == {"requeued": 1}
    assert admin.get("/api/v1/integrations").json()[0]["rmm_push"]["pending"] == 1


def test_retry_rejects_other_kinds(admin):
    r = admin.post(
        "/api/v1/integrations",
        json={
            "kind": "hudu",
            "name": "H",
            "base_url": "https://hudu.example.com",
            "credentials": {"api_key": "k"},
            "config": {"layouts": {}},
        },
    )
    if r.status_code == 201:
        assert (
            admin.post(f"/api/v1/integrations/{r.json()['id']}/rmm-push/retry").status_code == 409
        )
