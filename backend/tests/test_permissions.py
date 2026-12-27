"""Every role x every endpoint. Default is deny."""

import pytest

from app import live
from app import permissions as P
from tests.test_api_keys import bearer

ROLES = ["admin", "manager", "tech", "billing", "read_only"]


def test_matrix_shape():
    assert set(P.MATRIX) == set(P.ROLES)
    assert P.has_permission("admin", P.AUDIT_READ)
    assert not P.has_permission("tech", P.AUDIT_READ)
    assert not P.has_permission("unknown-role", P.ORG_READ)


def test_automation_permissions_admin_only():
    for perm in (P.APIKEY_MANAGE, P.AUTOMATION_MANAGE):
        assert P.has_permission("admin", perm)
        for role in ("tech", "billing", "read_only"):
            assert not P.has_permission(role, perm)
    assert P.APIKEY_MANAGE == "apikey:manage"
    assert P.AUTOMATION_MANAGE == "automation:manage"
    assert {
        P.USER_MANAGE,
        P.APIKEY_MANAGE,
        P.PORTAL_MANAGE,
        P.CONFIG_MANAGE,
        P.AUDIT_READ,
    } <= P.KEY_FORBIDDEN


def test_project_cancel_admin_only():
    assert P.PROJECT_CANCEL == "project:cancel"
    for role in P.ROLES:
        assert P.has_permission(role, P.PROJECT_CANCEL) is (role == "admin"), role


def test_project_write_admin_and_tech_only():
    assert P.PROJECT_WRITE == "project:write"
    for role in ("admin", "tech"):
        assert P.has_permission(role, P.PROJECT_WRITE)
    for role in ("billing", "read_only"):
        assert not P.has_permission(role, P.PROJECT_WRITE)
    assert P.PROJECT_WRITE not in P.KEY_FORBIDDEN


def test_crm_permissions():
    assert P.CRM_READ == "crm:read"
    assert P.CRM_WRITE == "crm:write"
    for role in ROLES:
        assert P.has_permission(role, P.CRM_READ)
    for role in ("admin", "tech"):
        assert P.has_permission(role, P.CRM_WRITE)
    for role in ("billing", "read_only"):
        assert not P.has_permission(role, P.CRM_WRITE)
    assert not {P.CRM_READ, P.CRM_WRITE} & P.KEY_FORBIDDEN


def test_org_archive_admin_only():
    assert P.ORG_ARCHIVE == "org:archive"
    for role in ROLES:
        assert P.has_permission(role, P.ORG_ARCHIVE) is (role == "admin"), role
    for role in ("admin", "manager", "tech"):  # techs still edit clients, sites and contacts
        assert P.has_permission(role, P.ORG_WRITE)
    assert P.ORG_ARCHIVE not in P.KEY_FORBIDDEN


def test_risk_accept_is_for_admins_and_managers_in_person():
    for role in ROLES:
        assert P.has_permission(role, P.RISK_ACCEPT) is (role in ("admin", "manager")), role
    assert P.RISK_ACCEPT in P.KEY_FORBIDDEN


def test_procurement_permissions():
    assert P.PROCUREMENT_READ == "procurement:read"
    assert P.PROCUREMENT_WRITE == "procurement:write"
    # procurement is admin and billing only (Phase 16)
    for role in ROLES:
        allowed = role in ("admin", "billing")
        assert P.has_permission(role, P.PROCUREMENT_READ) is allowed, role
        assert P.has_permission(role, P.PROCUREMENT_WRITE) is allowed, role
    assert not {P.PROCUREMENT_READ, P.PROCUREMENT_WRITE} & P.KEY_FORBIDDEN


def test_rmm_permissions():
    assert (P.RMM_VIEW, P.RMM_ACT, P.RMM_ADMIN) == ("rmm:view", "rmm:act", "rmm:admin")
    assert P.RMM_SHELL_SYSTEM == "rmm:shell_system"
    rmm = (P.RMM_VIEW, P.RMM_ACT, P.RMM_ADMIN, P.RMM_SHELL_SYSTEM)
    expected = {
        "admin": set(rmm),
        "manager": {P.RMM_VIEW, P.RMM_ACT},
        "tech": {P.RMM_VIEW, P.RMM_ACT, P.RMM_SHELL_SYSTEM},
        "billing": set(),
        "read_only": set(),
    }
    for role in P.ROLES:
        granted = {p for p in rmm if P.has_permission(role, p)}
        assert granted == expected[role], role
    assert P.KEY_FORBIDDEN == {
        P.USER_MANAGE,
        P.APIKEY_MANAGE,
        P.PORTAL_MANAGE,
        P.CONFIG_MANAGE,
        P.AUDIT_READ,
        P.RISK_ACCEPT,
        P.RMM_VIEW,
        P.RMM_ACT,
        P.RMM_ADMIN,
        P.RMM_SHELL_SYSTEM,
    }


@pytest.fixture
def seeded(admin, make_org):
    org = make_org()
    site = admin.post(f"/api/v1/organizations/{org['id']}/sites", json={"name": "HQ"}).json()
    contact = admin.post(f"/api/v1/organizations/{org['id']}/contacts", json={"name": "Pat"}).json()
    ticket = admin.post(
        "/api/v1/tickets", json={"organization_id": org["id"], "subject": "T"}
    ).json()
    wt = admin.get("/api/v1/work-types").json()[0]["id"]
    entry = admin.post(
        f"/api/v1/tickets/{ticket['id']}/time", json={"work_type_id": wt, "minutes": 5}
    ).json()
    extras = {
        path: admin.post(f"/api/v1/{path}", json=body).json()["id"]
        for path, body in (
            ("queues", {"name": "Extra"}),
            ("categories", {"name": "Extra"}),
            ("work-types", {"name": "Extra"}),
            ("priorities", {"name": "Extra", "rank": 8}),
        )
    }
    return {
        "org": org["id"],
        "site": site["id"],
        "contact": contact["id"],
        "ticket": ticket["id"],
        "entry": entry["id"],
        "extras": extras,
    }


def calls(ids):
    o, s, c = ids["org"], ids["site"], ids["contact"]
    t, e, x = ids["ticket"], ids["entry"], ids["extras"]
    # (method, path, json, permission needed)
    return [
        ("GET", "/api/v1/organizations", None, "read"),
        ("GET", f"/api/v1/organizations/{o}", None, "read"),
        ("GET", f"/api/v1/organizations/{o}/sites", None, "read"),
        ("GET", f"/api/v1/organizations/{o}/contacts", None, "read"),
        ("GET", "/api/v1/users", None, "read"),
        ("GET", "/api/v1/auth/me", None, "any"),
        ("POST", "/api/v1/organizations", {"name": "New"}, "write"),
        ("PATCH", f"/api/v1/organizations/{o}", {"notes": "n"}, "write"),
        ("POST", f"/api/v1/organizations/{o}/archive", None, "admin"),
        ("POST", f"/api/v1/organizations/{o}/unarchive", None, "admin"),
        ("POST", f"/api/v1/organizations/{o}/sites", {"name": "S2"}, "write"),
        ("PATCH", f"/api/v1/sites/{s}", {"city": "x"}, "write"),
        ("POST", f"/api/v1/sites/{s}/archive", None, "write"),
        ("POST", f"/api/v1/sites/{s}/unarchive", None, "write"),
        ("POST", f"/api/v1/organizations/{o}/contacts", {"name": "C2"}, "write"),
        ("PATCH", f"/api/v1/contacts/{c}", {"title": "x"}, "write"),
        ("POST", f"/api/v1/contacts/{c}/archive", None, "write"),
        ("POST", f"/api/v1/contacts/{c}/unarchive", None, "write"),
        (
            "POST",
            "/api/v1/users",
            {"email": "n@example.com", "display_name": "N", "role": "tech"},
            "admin",
        ),
        ("PATCH", "/api/v1/users/1", {"display_name": "Z"}, "admin"),
        ("GET", "/api/v1/audit", None, "audit"),
        # Phase 2
        ("GET", "/api/v1/tickets", None, "read"),
        ("GET", f"/api/v1/tickets/{t}", None, "read"),
        ("GET", f"/api/v1/tickets/{t}/notes", None, "read"),
        ("GET", f"/api/v1/tickets/{t}/time", None, "read"),
        ("GET", f"/api/v1/tickets/{t}/attachments", None, "read"),
        ("GET", "/api/v1/attachments/1/download", None, "file"),
        ("GET", "/api/v1/dashboard", None, "read"),
        ("GET", "/api/v1/settings", None, "read"),
        ("GET", "/api/v1/queues", None, "read"),
        ("GET", "/api/v1/categories", None, "read"),
        ("GET", "/api/v1/priorities", None, "read"),
        ("GET", "/api/v1/work-types", None, "read"),
        ("POST", "/api/v1/tickets", {"organization_id": o, "subject": "N"}, "write"),
        ("PATCH", f"/api/v1/tickets/{t}", {"subject": "S2"}, "write"),
        ("POST", f"/api/v1/tickets/{t}/notes", {"body": "n"}, "write"),
        (
            "POST",
            f"/api/v1/tickets/{t}/time",
            {"work_type_id": x["work-types"], "minutes": 5},
            "write",
        ),
        ("PATCH", f"/api/v1/time-entries/{e}", {"minutes": 6}, "write"),
        ("POST", f"/api/v1/time-entries/{e}/void", None, "write"),
        ("PATCH", "/api/v1/settings", {"sla_at_risk_percent": 30}, "admin"),
        ("GET", "/api/v1/mail/status", None, "admin"),
        ("POST", "/api/v1/queues", {"name": "Q2"}, "service"),
        ("PATCH", f"/api/v1/queues/{x['queues']}", {"name": "Q3"}, "service"),
        ("POST", f"/api/v1/queues/{x['queues']}/archive", None, "service"),
        ("POST", f"/api/v1/queues/{x['queues']}/unarchive", None, "service"),
        ("POST", "/api/v1/categories", {"name": "C2"}, "service"),
        ("PATCH", f"/api/v1/categories/{x['categories']}", {"name": "C3"}, "service"),
        ("POST", f"/api/v1/categories/{x['categories']}/archive", None, "service"),
        ("POST", f"/api/v1/categories/{x['categories']}/unarchive", None, "service"),
        ("POST", "/api/v1/work-types", {"name": "W2"}, "service"),
        ("PATCH", f"/api/v1/work-types/{x['work-types']}", {"name": "W3"}, "service"),
        ("POST", f"/api/v1/work-types/{x['work-types']}/archive", None, "service"),
        ("POST", f"/api/v1/work-types/{x['work-types']}/unarchive", None, "service"),
        ("POST", "/api/v1/priorities", {"name": "P2", "rank": 7}, "service"),
        ("PATCH", f"/api/v1/priorities/{x['priorities']}", {"rank": 6}, "service"),
        ("POST", f"/api/v1/priorities/{x['priorities']}/archive", None, "service"),
        ("POST", f"/api/v1/priorities/{x['priorities']}/unarchive", None, "service"),
    ]


ALLOWED = {
    "any": set(ROLES),
    "read": set(ROLES),
    "write": {"admin", "manager", "tech"},
    "admin": {"admin"},
    "audit": {"admin", "manager"},
    "service": {"admin", "manager"},  # service:configure (Phase 16)
    "file": set(ROLES),
}


@pytest.mark.parametrize("role", ROLES)
def test_role_matrix(role, login, seeded):
    client = login(role)
    if role in (
        "admin",
        "manager",
        "tech",
    ):  # editing time is limited to your own entries (or admin)
        wt = seeded["extras"]["work-types"]
        seeded["entry"] = client.post(
            f"/api/v1/tickets/{seeded['ticket']}/time", json={"work_type_id": wt, "minutes": 5}
        ).json()["id"]
    for method, path, body, need in calls(seeded):
        r = client.request(method, path, json=body)
        if need == "file":  # everyone may try; the file itself does not exist in this test
            assert r.status_code == 404, (role, path, r.status_code)
        elif role in ALLOWED[need]:
            assert r.status_code < 400, (role, method, path, r.status_code, r.text)
        else:
            assert r.status_code == 403, (role, method, path, r.status_code)


def test_unauthenticated_gets_401_everywhere(anon, seeded):
    for method, path, body, _ in calls(seeded):
        assert anon.request(method, path, json=body).status_code == 401, (method, path)


def test_denied_attempts_are_logged(admin, login):
    ro = login("read_only")
    assert ro.post("/api/v1/organizations", json={"name": "x"}).status_code == 403
    items = admin.get("/api/v1/audit", params={"action": "auth.denied"}).json()["items"]
    assert len(items) == 1
    assert items[0]["actor_id"] == ro.user["id"]
    assert items[0]["detail"]["permission"] == "org:write"


def test_missing_csrf_header_is_rejected(admin):
    admin.headers.pop("X-Requested-With")
    assert admin.post("/api/v1/organizations", json={"name": "x"}).status_code == 403
    assert admin.get("/api/v1/organizations").status_code == 200  # safe methods unaffected


def test_live_event_stream_access(anon, admin, login, monkeypatch):
    # No stream may open, so an allowed caller gets 429 instead of an endless response.
    monkeypatch.setattr(live, "MAX_STREAMS_PER_USER", 0)
    url = "/api/v1/rmm/events"
    assert anon.get(url).status_code == 401
    for role in ROLES:
        expected = 429 if role in ("admin", "manager", "tech") else 403
        assert login(role).get(url).status_code == expected, role
    key = admin.post("/api/v1/api-keys", json={"name": "k", "permissions": ["ticket:read"]})
    assert bearer(key.json()["token"]).get(url).status_code == 403
