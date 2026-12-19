"""Permission-gated RMM proxy (Phase 28): the RMM call and the token service are monkeypatched."""

import httpx
import pytest
from sqlalchemy import text

from app import crypto, rmm_tokens
from app.integrations.custom_rmm import RmmClient
from tests.test_api_keys import bearer

BASE = "/api/v1/rmm/proxy"


class Rmm:
    def __init__(self):
        self.calls, self.answers, self.tokens = [], [], []
        self.refreshes = []

    def answer(self, *responses):
        self.answers = list(responses)

    def request(self, _client, token, method, path, params, body):
        self.calls.append((token, method, path, params, body))
        r = self.answers.pop(0) if len(self.answers) > 1 else self.answers[0]
        if isinstance(r, Exception):
            raise r
        return r

    def access_token(self, db, user, integration, now, force_refresh=False):
        self.refreshes.append(force_refresh)
        if isinstance(self.tokens, Exception):
            raise self.tokens
        return "user-token-2" if force_refresh else "user-token"


def resp(status=200, body=b'{"ok": true}'):
    return httpx.Response(status, content=body)


@pytest.fixture
def rmm(monkeypatch, owner):
    owner.execute(
        text(
            "INSERT INTO integrations (kind, name, base_url, config, credentials) VALUES "
            "('rmm', 'RMM', 'https://rmm.example', '{\"app_id_uri\": \"api://custom-rmm/\"}'::jsonb, "
            ":c)"
        ),
        {
            "c": crypto.encrypt_credentials(
                {"tenant_id": "t", "client_id": "c", "client_secret": "s"}
            )
        },
    )
    fake = Rmm()
    fake.answer(resp())
    monkeypatch.setattr(RmmClient, "request_as_user", lambda *a: fake.request(*a))
    monkeypatch.setattr(rmm_tokens, "access_token", fake.access_token)
    return fake


def _audit(owner):
    return (
        owner.execute(
            text("SELECT detail::text FROM audit_log WHERE action = 'rmm.proxy' ORDER BY id")
        )
        .scalars()
        .all()
    )


def test_tech_reads_devices_with_the_users_token(login, rmm, owner):
    r = login("tech").get(f"{BASE}/devices", params=[("limit", "5"), ("q", "a b")])
    assert r.status_code == 200 and r.json() == {"ok": True}
    [(token, method, path, params, body)] = rmm.calls
    assert (token, method, path, body) == ("user-token", "GET", "/api/v1/devices", None)
    assert params == [("limit", "5"), ("q", "a b")]
    assert _audit(owner) == []  # a view call writes no audit row


def test_tech_posts_inventory_scan_and_is_audited_without_the_body(login, rmm, owner):
    rmm.answer(resp(202, b'{"queued": true}'))
    r = login("tech").post(f"{BASE}/devices/dev-1/inventory-scan", json={"secret": "xyz"})
    assert r.status_code == 202
    assert rmm.calls[0][1:3] == ("POST", "/api/v1/devices/dev-1/inventory-scan")
    assert rmm.calls[0][4] == b'{"secret":"xyz"}' or b"xyz" in rmm.calls[0][4]
    [row] = _audit(owner)
    assert '"status": 202' in row and "/api/v1/devices/dev-1/inventory-scan" in row
    assert "xyz" not in row and "user-token" not in row


def test_tech_cannot_use_admin_routes(login, rmm):
    tech = login("tech")
    assert tech.get(f"{BASE}/webhooks").status_code == 403
    assert tech.post(f"{BASE}/agents/a1/revoke", json={}).status_code == 403
    assert rmm.calls == []


def test_tech_reads_the_catalog_but_cannot_replace_it(login, rmm):
    tech = login("tech")
    assert tech.get(f"{BASE}/catalog").status_code == 200
    assert tech.put(f"{BASE}/catalog", json=[]).status_code == 403
    assert [c[1:3] for c in rmm.calls] == [("GET", "/api/v1/catalog")]


def test_admin_reaches_admin_routes(login, rmm, owner):
    assert login("admin").get(f"{BASE}/admin/rollout").status_code == 200
    assert len(_audit(owner)) == 1


@pytest.mark.parametrize("role", ["billing", "read_only"])
def test_roles_without_rmm_permission_are_refused(login, rmm, role):
    assert login(role).get(f"{BASE}/devices").status_code == 403
    assert rmm.calls == []


def test_api_key_is_refused(admin, rmm):
    made = admin.post("/api/v1/api-keys", json={"name": "k", "permissions": ["ticket:read"]})
    assert bearer(made.json()["token"]).get(f"{BASE}/devices").status_code == 403
    assert rmm.calls == []


@pytest.mark.parametrize(
    "path",
    [
        "nope",
        "devices/a/b/c",
        "devices//events",
        "devices/%2e%2e/audit",
        "devices/a%2Fevents",
        "devices/a b",
        "devices/" + "x" * 65,
        "integration/clients/1",
        "shell-sessions/1",
        "webhooks/a/unknown",
    ],
)
def test_unknown_and_traversal_paths_are_404(admin, rmm, path):
    assert admin.get(f"{BASE}/{path}").status_code == 404
    assert rmm.calls == []


@pytest.mark.parametrize("path", ["devices/../audit", "./devices", "devices/.", "devices/", ""])
def test_dot_and_empty_segments_are_404(path):
    # the test client normalises dots away, so call the validator directly
    from fastapi import HTTPException

    from app.routers import rmm as proxy

    class Req:
        scope = {"raw_path": b"/api/v1/rmm/proxy/x"}

    with pytest.raises(HTTPException) as exc:
        proxy._find_permission(Req(), "GET", path)
    assert exc.value.status_code == 404


def test_wrong_method_for_a_route_is_404(login, rmm):
    assert login("tech").delete(f"{BASE}/devices/d1").status_code == 404
    assert rmm.calls == []


def test_rmm_403_becomes_rmm_forbidden_with_the_rmm_body(login, rmm):
    rmm.answer(resp(403, b'{"error": "role"}'))
    r = login("tech").get(f"{BASE}/devices")
    assert r.status_code == 403
    d = r.json()["detail"]
    assert d["code"] == "rmm_forbidden" and d["rmm"] == {"error": "role"}


@pytest.mark.parametrize("body, rmm_body", [(b"", None), (b"forbidden", "forbidden")])
def test_rmm_403_with_empty_or_text_body_is_still_rmm_forbidden(login, rmm, body, rmm_body):
    rmm.answer(resp(403, body))
    r = login("tech").get(f"{BASE}/devices")
    assert r.status_code == 403
    d = r.json()["detail"]
    assert d["code"] == "rmm_forbidden" and d["rmm"] == rmm_body


def test_rmm_401_then_200_after_forced_refresh(login, rmm):
    rmm.answer(resp(401, b"{}"), resp())
    assert login("tech").get(f"{BASE}/devices").status_code == 200
    assert rmm.refreshes == [False, True]
    assert [c[0] for c in rmm.calls] == ["user-token", "user-token-2"]


def test_rmm_401_twice_is_consent_required(login, rmm):
    rmm.answer(resp(401, b"{}"))
    r = login("tech").get(f"{BASE}/devices")
    assert r.status_code == 409 and len(rmm.calls) == 2
    assert r.json()["detail"] == {
        "code": "rmm_consent_required",
        "connect_url": "/api/v1/auth/rmm/connect",
    }


def test_missing_token_is_consent_required_and_no_rmm_call(login, rmm):
    rmm.tokens = rmm_tokens.RmmConsentRequired()
    r = login("tech").get(f"{BASE}/devices")
    assert r.status_code == 409 and r.json()["detail"]["code"] == "rmm_consent_required"
    assert rmm.calls == []


def test_entra_failure_is_502(login, rmm):
    from app.integrations.base import VendorError

    rmm.tokens = VendorError("Entra down")
    r = login("tech").get(f"{BASE}/devices")
    assert r.status_code == 502 and r.json()["detail"]["code"] == "rmm_unavailable"


@pytest.mark.parametrize("answer", [resp(500, b"{}"), resp(503, b""), httpx.ConnectError("boom")])
def test_rmm_5xx_and_network_errors_are_502(login, rmm, answer):
    rmm.answer(answer)
    r = login("tech").get(f"{BASE}/devices")
    assert r.status_code == 502 and r.json()["detail"]["code"] == "rmm_unavailable"


@pytest.mark.parametrize("status", [404, 409, 422])
def test_other_4xx_pass_through(login, rmm, status):
    rmm.answer(resp(status, b'{"error": "x"}'))
    r = login("tech").get(f"{BASE}/devices/d1")
    assert r.status_code == status and r.json() == {"error": "x"}


def test_empty_body_passes_as_no_content(login, rmm):
    rmm.answer(resp(204, b""))
    r = login("tech").post(f"{BASE}/devices/d1/approve", json={})
    assert r.status_code == 204 and r.content == b""


@pytest.mark.parametrize("headers", [{}, {"Content-Type": "text/plain;charset=UTF-8"}])
def test_body_less_post_is_forwarded_without_a_body(login, rmm, headers):
    rmm.answer(resp(204, b""))
    r = login("tech").post(f"{BASE}/devices/d1/approve", headers=headers)
    assert r.status_code == 204
    [(_, method, path, _, body)] = rmm.calls
    assert (method, path, body) == ("POST", "/api/v1/devices/d1/approve", None)


def test_oversize_body_is_413(login, rmm):
    r = login("tech").post(
        f"{BASE}/bulk-actions",
        content=b"{" + b" " * (1024 * 1024) + b"}",
        headers={"Content-Type": "application/json"},
    )
    assert r.status_code == 413 and rmm.calls == []


def test_non_json_body_is_415(login, rmm):
    r = login("tech").post(
        f"{BASE}/bulk-actions", content=b"x=1", headers={"Content-Type": "text/plain"}
    )
    assert r.status_code == 415 and rmm.calls == []


def test_not_configured_is_409(login, rmm, owner):
    owner.execute(text("DELETE FROM integrations"))
    r = login("tech").get(f"{BASE}/devices")
    assert r.status_code == 409 and r.json()["detail"] == {"code": "rmm_not_configured"}
    assert rmm.calls == []


def test_request_as_user_sends_the_bearer_and_never_retries():
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(401)

    client = RmmClient(
        "https://rmm.example/", "t", "c", "s", "api://x", transport=httpx.MockTransport(handler)
    )
    r = client.request_as_user("tok", "POST", "/api/v1/bulk-actions", [("a", "1")], b"{}")
    assert r.status_code == 401 and len(seen) == 1
    assert seen[0].headers["authorization"] == "Bearer tok"
    assert str(seen[0].url) == "https://rmm.example/api/v1/bulk-actions?a=1"
