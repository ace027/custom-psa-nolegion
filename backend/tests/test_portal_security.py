"""The security page in the client portal: who may see it, and that it says what was not measured."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.main import app
from tests.conftest import RouteRecorder
from tests.test_asset_sync import iso, setup_rmm
from tests.test_portal import add_contact, link_emails, portal_on, sign_in, token_for  # noqa: F401
from tests.test_security_posture import ago
from tests.vendorfakes import dev, run_sync, vendors  # noqa: F401

PAGE = "/api/v1/portal/security"


@pytest.fixture
def org(admin, make_org, vendors):  # noqa: F811
    org, i, _ = setup_rmm(
        admin,
        make_org,
        vendors,
        [
            dev("1", "PC-OK", "SER-GOOD-001", end=iso(400), last_seen=ago(1)),
            dev("2", "PC-QUIET", "SER-QUIET-02", end=iso(-5), last_seen=ago(20)),
            dev("3", "PC-NEVER", "SER-NEVER-03"),
        ],
    )
    run_sync(i["id"])
    return org


def allow(admin, org, *, published=True, flag=True, name="pat"):
    contact = add_contact(admin, org["id"], name, f"{name}@acme.com")
    url = f"/api/v1/organizations/{org['id']}/security-sharing"
    assert admin.put(url, json={"published": published}).json()["published"] is published
    r = admin.patch(f"/api/v1/contacts/{contact['id']}", json={"portal_security": flag})
    assert r.json()["portal_security"] is flag
    return contact


def checks(body):
    return {c["check"]: c for c in body["checks"]}


def test_both_switches_start_off(admin, org):
    contact = add_contact(admin, org["id"], "Pat", "pat@acme.com")
    assert contact["portal_security"] is False
    assert admin.get(f"/api/v1/organizations/{org['id']}").json()["security_published"] is False


@pytest.mark.parametrize(("published", "flag"), [(False, False), (True, False), (False, True)])
def test_one_switch_is_not_enough(admin, org, sign_in, published, flag, owner):  # noqa: F811
    allow(admin, org, published=published, flag=flag)
    c = sign_in("pat@acme.com")
    assert c.get("/api/v1/portal/me").json()["can_see_security"] is False
    assert c.get(PAGE).status_code == 403
    reason = "SELECT detail->>'reason' FROM audit_log WHERE action = 'portal.denied'"
    assert owner.execute(text(reason)).scalar_one() == "security_not_shared"


def test_the_page_shows_counts_and_what_was_not_measured(admin, org, sign_in, owner):  # noqa: F811
    allow(admin, org)
    c = sign_in("pat@acme.com")
    assert c.get("/api/v1/portal/me").json()["can_see_security"] is True
    r = c.get(PAGE)
    assert r.status_code == 200, r.text
    body, rows = r.json(), checks(r.json())
    assert (body["devices"], body["out_of_date"], body["score"]) == (3, False, None)
    assert body["as_of"] and len(body["not_measured"]) == 8
    assert (rows["silent"]["problems"], rows["silent"]["not_measured"]) == (1, 1)
    assert (rows["warranty"]["problems"], rows["warranty"]["not_measured"]) == (1, 1)
    assert rows["firewall"]["problems"] is None  # the agent sent nothing: not the same as 0
    # which devices are weak never leaves the staff app
    assert "PC-" not in r.text and "SER-" not in r.text
    viewed = "SELECT detail FROM audit_log WHERE action = 'portal.security_viewed'"
    assert "contact_id" in owner.execute(text(viewed)).scalar_one()


def test_devices_without_the_agent_count_as_not_measured(admin, org, sign_in, owner):  # noqa: F811
    owner.execute(
        text("INSERT INTO assets (organization_id, kind, name) VALUES (:o, 'server', 'SRV')"),
        {"o": org["id"]},
    )
    allow(admin, org)
    rows = checks(sign_in("pat@acme.com").get(PAGE).json())
    assert (rows["unmanaged"]["problems"], rows["unmanaged"]["not_measured"]) == (1, 0)
    assert rows["silent"]["not_measured"] == 2  # PC-NEVER and SRV


def test_an_accepted_risk_is_shown_without_its_reason(admin, org, sign_in, owner):  # noqa: F811
    asset = owner.execute(text("SELECT id FROM assets WHERE name = 'PC-QUIET'")).scalar_one()
    body = {"asset_id": asset, "check": "silent", "reason": "On a boat", "expires_on": iso(30)}
    assert admin.post("/api/v1/security/accepted-risks", json=body).status_code == 201
    allow(admin, org)
    r = sign_in("pat@acme.com").get(PAGE)
    row = checks(r.json())["silent"]
    assert (row["problems"], row["accepted"]) == (0, 1) and "boat" not in r.text


def test_an_old_sync_is_reported(admin, org, sign_in, owner):  # noqa: F811
    owner.execute(text("UPDATE integrations SET last_sync_at = now() - interval '19 days'"))
    allow(admin, org)
    assert sign_in("pat@acme.com").get(PAGE).json()["out_of_date"] is True


def test_another_client_is_never_counted(admin, make_org, org, sign_in, owner):  # noqa: F811
    other = make_org("Globex")
    owner.execute(
        text("INSERT INTO assets (organization_id, kind, name) VALUES (:o, 'server', 'SECRET')"),
        {"o": other["id"]},
    )
    allow(admin, org)
    c = sign_in("pat@acme.com")
    # there is no way to ask for another client either
    assert c.get(PAGE, params={"organization_id": other["id"]}).json()["devices"] == 3


def test_withdrawing_and_a_new_email_stop_access(admin, org, sign_in):  # noqa: F811
    contact = allow(admin, org)
    c = sign_in("pat@acme.com")
    assert c.get(PAGE).status_code == 200
    url = f"/api/v1/organizations/{org['id']}/security-sharing"
    admin.post("/api/v1/auth/dev-login", json={"email": "admin@example.com"})
    assert admin.put(url, json={"published": False}).status_code == 200
    assert c.get(PAGE).status_code == 403
    r = admin.patch(f"/api/v1/contacts/{contact['id']}", json={"email": "new@acme.com"})
    assert r.json()["portal_security"] is False


def test_only_an_admin_can_share(login, admin, org):
    contact = add_contact(admin, org["id"], "Pat", "pat@acme.com")
    tech = login("tech")
    url = f"/api/v1/organizations/{org['id']}/security-sharing"
    assert tech.put(url, json={"published": True}).status_code == 403
    r = tech.patch(f"/api/v1/contacts/{contact['id']}", json={"portal_security": True})
    assert r.status_code == 403


def test_sharing_an_unknown_client_is_refused(admin):
    r = admin.put("/api/v1/organizations/999/security-sharing", json={"published": True})
    assert r.status_code == 404


def test_the_page_needs_a_sign_in():
    c = TestClient(RouteRecorder(app), headers={"X-Requested-With": "psa"})
    assert c.get(PAGE).status_code == 401


def test_an_inactive_client_has_no_summary(admin, org, sign_in, owner):  # noqa: F811
    allow(admin, org)
    c = sign_in("pat@acme.com")
    owner.execute(text("UPDATE organizations SET status = 'inactive'"))
    assert c.get(PAGE).status_code == 404


def test_a_client_without_devices_is_not_all_clear(admin, org, make_org, sign_in):  # noqa: F811
    allow(admin, make_org("Globex"))
    body = sign_in("pat@acme.com").get(PAGE).json()
    assert (body["devices"], body["score"]) == (0, None)
    assert {(c["problems"], c["not_measured"]) for c in body["checks"]} == {(None, None)}
    assert {"Backups", "Open monitoring alerts"} <= set(body["not_measured"])
