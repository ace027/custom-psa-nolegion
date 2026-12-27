"""Permission-gated RMM proxy (Phase 28): the RMM call and the token service are monkeypatched."""

import json

import httpx
import pytest
from sqlalchemy import text

from app import crypto, rmm_tokens
from app.integrations import custom_rmm
from app.integrations.custom_rmm import RmmClient, RmmResponseTooLarge
from tests.test_api_keys import bearer

BASE = "/api/v1/rmm/proxy"


class Rmm:
    def __init__(self):
        self.calls, self.answers, self.tokens = [], [], []
        self.refreshes = []
        self.content_types = []

    def answer(self, *responses):
        self.answers = list(responses)

    def request(self, _client, token, method, path, params, body, content_type="application/json"):
        self.calls.append((token, method, path, params, body))
        self.content_types.append(content_type)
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
    monkeypatch.setattr(RmmClient, "request_as_user", lambda *a, **kw: fake.request(*a, **kw))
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


WEBHOOK_ROUTES = [
    ("POST", "webhooks"),
    ("DELETE", "webhooks/w1"),
    ("GET", "webhooks/w1/dead-letters"),
    ("POST", "webhooks/w1/rotate"),
    ("POST", "webhooks/deliveries/d1/replay"),
]


@pytest.mark.parametrize("method, path", WEBHOOK_ROUTES)
def test_webhook_routes_are_admin_only_and_forwarded(login, rmm, owner, method, path):
    rmm.answer(resp(200, b'{"secret": "whsec-leak"}'))
    kwargs = {"json": {"url": "https://x"}} if (method, path) == ("POST", "webhooks") else {}
    assert login("tech").request(method, f"{BASE}/{path}", **kwargs).status_code == 403
    assert rmm.calls == []
    r = login("admin").request(method, f"{BASE}/{path}", **kwargs)
    assert 200 <= r.status_code < 300
    assert rmm.calls[0][1:3] == (method, f"/api/v1/{path}")
    [row] = _audit(owner)
    assert set(json.loads(row)) == {"method", "path", "status"}
    assert "whsec-leak" not in row and "user-token" not in row


def test_tech_reads_the_catalog_but_cannot_replace_it(login, rmm):
    tech = login("tech")
    assert tech.get(f"{BASE}/catalog").status_code == 200
    assert tech.put(f"{BASE}/catalog", json=[]).status_code == 403
    assert [c[1:3] for c in rmm.calls] == [("GET", "/api/v1/catalog")]


def test_admin_uploads_the_signed_catalog_as_octet_stream(login, rmm):
    rmm.answer(resp(201, b'{"content_id": "c", "new": true}'))
    r = login("admin").put(
        f"{BASE}/catalog",
        content=b"\x00\x01sig",
        headers={"content-type": "application/octet-stream; charset=x"},
    )
    assert r.status_code == 201 and r.json() == {"content_id": "c", "new": True}
    assert rmm.calls[0][1:3] == ("PUT", "/api/v1/catalog")
    assert rmm.calls[0][4] == b"\x00\x01sig"
    assert rmm.content_types == ["application/octet-stream"]


def test_catalog_upload_refuses_json(login, rmm):
    r = login("admin").put(f"{BASE}/catalog", json=[])
    assert r.status_code == 415 and "octet-stream" in r.json()["detail"]
    assert rmm.calls == []


def test_who_may_read_decide_on_and_schedule_updates(login, rmm):
    reads = ["devices/d1/updates", "clients/c1/updates", "clients/c1/patch-policies"]
    reads += ["clients/c1/patch-runs", "patch-runs/r1"]
    tech, admin = login("tech"), login("admin")
    for path in [*reads, "patch-status"]:
        assert tech.get(f"{BASE}/{path}").status_code == 200
    assert tech.post(f"{BASE}/devices/d1/update-scan").status_code == 200
    assert tech.put(f"{BASE}/clients/c1/update-decisions", json={}).status_code == 200
    rmm.calls.clear()
    policies = f"{BASE}/clients/c1/patch-policies"
    assert tech.put(policies, json={}).status_code == 403
    assert tech.delete(policies).status_code == 403
    assert rmm.calls == []
    assert admin.put(policies, json={"enabled": False}).status_code == 200
    assert admin.delete(policies, params={"site_id": "s1"}).status_code == 200
    assert [c[1] for c in rmm.calls] == ["PUT", "DELETE"]
    assert rmm.calls[1][3] == [("site_id", "s1")]


CONTENT = "ab" * 32  # a hex SHA-256, the longest id a path may carry
DRAFT = "catalog/drafts/11111111-1111-1111-1111-111111111111"
DRAFT_ROUTES = [
    ("GET", "catalog/blocks"),
    ("GET", "catalog/drafts"),
    ("POST", "catalog/drafts"),
    ("GET", DRAFT),
    ("PUT", DRAFT),
    ("DELETE", DRAFT),
    ("POST", f"{DRAFT}/validate"),
    ("POST", f"{DRAFT}/submit"),
    ("POST", f"{DRAFT}/withdraw"),
    ("POST", f"{DRAFT}/reject"),
    ("GET", f"{DRAFT}/signing-request"),
]


@pytest.mark.parametrize("method, path", DRAFT_ROUTES)
def test_action_draft_routes_are_admin_only_and_audited(login, rmm, owner, method, path):
    body = {"json": {"revision": 3}} if method in ("POST", "PUT") else {}
    for role in ("tech", "manager"):
        assert login(role).request(method, f"{BASE}/{path}", **body).status_code == 403
    assert rmm.calls == []
    assert login("admin").request(method, f"{BASE}/{path}", **body).status_code == 200
    [(token, sent, sent_path, _, raw)] = rmm.calls
    assert (token, sent, sent_path) == ("user-token", method, f"/api/v1/{path}")
    assert (json.loads(raw) if raw else None) == body.get("json")
    assert rmm.content_types == ["application/json"]
    [row] = _audit(owner)
    assert f"/api/v1/{path}" in row and "revision" not in row


def test_whoever_may_run_scripts_can_read_a_signed_action(login, rmm):
    path = f"{BASE}/catalog/{CONTENT}"
    assert login("manager").get(path).status_code == 403
    assert rmm.calls == []
    for role in ("tech", "admin"):
        assert login(role).get(path).status_code == 200
    assert [c[1:3] for c in rmm.calls] == [("GET", f"/api/v1/catalog/{CONTENT}")] * 2


@pytest.mark.parametrize(
    "method, path",
    [("DELETE", "catalog"), ("DELETE", f"catalog/{CONTENT}"), ("POST", f"{DRAFT}/publish")],
)
def test_other_catalog_calls_are_404(login, rmm, method, path):
    assert login("admin").request(method, f"{BASE}/{path}").status_code == 404
    assert rmm.calls == []


def test_technician_names_are_for_rmm_admins(login, owner):
    admin = login("admin")
    owner.execute(
        text("UPDATE users SET entra_oid = 'oid-1', display_name = 'Pat' WHERE id = :u"),
        {"u": admin.user["id"]},
    )
    assert admin.get("/api/v1/rmm/technicians").json() == [{"id": "oid-1", "name": "Pat"}]
    assert login("tech").get("/api/v1/rmm/technicians").status_code == 403


def test_a_draft_is_saved_as_json_only(login, rmm):
    r = login("admin").put(
        f"{BASE}/{DRAFT}", content=b"x", headers={"content-type": "application/octet-stream"}
    )
    assert r.status_code == 415 and rmm.calls == []


def test_other_routes_refuse_octet_stream(login, rmm):
    r = login("admin").post(
        f"{BASE}/webhooks", content=b"abc", headers={"content-type": "application/octet-stream"}
    )
    assert r.status_code == 415 and "application/json only" in r.json()["detail"]
    assert rmm.calls == []


def test_non_admin_cannot_put_catalog_binary(login, rmm):
    r = login("tech").put(
        f"{BASE}/catalog", content=b"sig", headers={"content-type": "application/octet-stream"}
    )
    assert r.status_code == 403
    assert rmm.calls == []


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


def test_network_error_is_logged_without_the_query(login, rmm, caplog):
    rmm.answer(httpx.ConnectError("boom"))
    with caplog.at_level("WARNING", logger="app.routers.rmm"):
        login("tech").get(f"{BASE}/devices", params=[("q", "secretq")])
    [rec] = [r for r in caplog.records if r.name == "app.routers.rmm"]
    msg = rec.getMessage()
    assert "path=/api/v1/devices" in msg and "err=ConnectError" in msg and "secretq" not in msg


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


# ---- remote shell and hardware keys (Phase 31) -----------------------------------------------
SHELL_ROUTES = [
    ("POST", "agents/a1/shell"),
    ("POST", "shell-sessions/g1/open"),
    ("GET", "shell-sessions/s1/recording"),
    ("POST", "technicians/me/credentials/register/begin"),
    ("POST", "technicians/me/credentials/register/finish"),
    ("GET", "technicians/me/credentials"),
    ("DELETE", "technicians/me/credentials/-Zm9vYmFyYmF6cXV4MTIzNA"),
    ("DELETE", "technicians/me/credentials/_" + "a" * 1363),
]


@pytest.mark.parametrize("method, path", SHELL_ROUTES)
def test_shell_and_key_routes_are_rmm_act_and_audited(login, rmm, owner, method, path):
    assert login("billing").request(method, f"{BASE}/{path}").status_code == 403
    assert rmm.calls == []
    r = login("tech").request(method, f"{BASE}/{path}")
    assert r.status_code == 200
    assert rmm.calls[0][1:3] == (method, f"/api/v1/{path}")
    [row] = _audit(owner)
    assert f"/api/v1/{path}" in row and "user-token" not in row


@pytest.mark.parametrize(
    "path",
    [
        "technicians/t1/credentials/register/begin",
        "technicians/me/credentials",
        "technicians/me/credentials/register",
        "technicians/me/credentials/" + "a" * 22,
        "technicians/me/credentials/register/begin/x",
    ],
)
def test_only_the_exact_technicians_me_paths_are_proxied(login, rmm, path):
    assert login("tech").post(f"{BASE}/{path}", json={}).status_code == 404
    assert rmm.calls == []


@pytest.mark.parametrize(
    "method, path",
    [
        ("GET", "technicians/t1/credentials"),
        ("DELETE", "technicians/t1/credentials/" + "a" * 22),
        ("DELETE", "technicians/me/credentials/" + "a" * 21),
        ("DELETE", "technicians/me/credentials/" + "a" * 1365),
        ("DELETE", "technicians/me/credentials/" + "a" * 22 + ".b"),
        ("DELETE", "technicians/me/credentials/" + "a" * 22 + "%2F"),
    ],
)
def test_bad_credential_paths_are_404(login, rmm, method, path):
    assert login("tech").request(method, f"{BASE}/{path}").status_code == 404
    assert rmm.calls == []


def test_key_list_and_removal_use_the_users_token(login, rmm, owner):
    rmm.answer(resp(200, b'{"items": []}'), resp(204, b""))
    tech = login("tech")
    assert tech.get(f"{BASE}/technicians/me/credentials").json() == {"items": []}
    assert tech.delete(f"{BASE}/technicians/me/credentials/{'a' * 43}").status_code == 204
    assert [c[0] for c in rmm.calls] == ["user-token", "user-token"]
    assert json.loads(_audit(owner)[-1])["status"] == 204


@pytest.mark.parametrize("role", ["admin", "tech"])
@pytest.mark.parametrize("run_as", [{"run_as": "system"}, {"run_as": "user"}, {}])
def test_admins_and_techs_may_open_any_shell(login, rmm, role, run_as):
    r = login(role).post(f"{BASE}/agents/a1/shell", json={"shell": "cmd", **run_as})
    assert r.status_code == 200 and len(rmm.calls) == 1


@pytest.mark.parametrize(
    "body",
    [
        b'{"shell": "cmd", "run_as": "system"}',
        b'{"shell": "cmd"}',  # the RMM's default is SYSTEM
        b'{"shell": "cmd", "run_as": null}',
        b'{"shell": "cmd", "run_as": "User"}',
        b'{"shell": "cmd", "run_as": "user", "run_as": "system"}',
        b'{"shell": "tools", "run_as": "user"}',  # the live tools have full access regardless
        b'{"shell": "cmd", "run_as": "user", "shell": "tools"}',
        b'["user"]',
        b"not json",
        b"",
    ],
)
def test_a_manager_cannot_open_a_system_shell(login, rmm, body):
    r = login("manager").post(
        f"{BASE}/agents/a1/shell", content=body, headers={"content-type": "application/json"}
    )
    assert r.status_code == 403 and rmm.calls == []


def test_a_manager_may_open_a_shell_as_the_signed_in_user(login, rmm):
    # a repeated key reaches the RMM only as the value that was checked
    r = login("manager").post(
        f"{BASE}/agents/a1/shell",
        content=b'{"shell": "cmd", "run_as": "system", "run_as": "user"}',
        headers={"content-type": "application/json"},
    )
    assert r.status_code == 200
    [call] = rmm.calls
    assert call[4] == b'{"shell": "cmd", "run_as": "user"}'


RUNS = ["agents/a1/actions", "bulk-actions/preview", "bulk-actions"]
CATALOG = json.dumps(
    [
        {"content_id": "plain", "capability": "service"},
        {"content_id": "script", "capability": "script"},
        {"content_id": "unclear"},
    ]
).encode()


def run_body(content_id):
    return {"definition_content_id": content_id, "params": {"name": "Spooler"}}


@pytest.mark.parametrize("path", RUNS)
@pytest.mark.parametrize("content_id, status", [("script", 403), ("unclear", 403), ("new", 422)])
def test_a_manager_cannot_run_a_script_or_an_unknown_action(
    login, rmm, owner, path, content_id, status
):
    rmm.answer(resp(200, CATALOG))
    r = login("manager").post(f"{BASE}/{path}", json=run_body(content_id))
    assert r.status_code == status
    assert [c[1:3] for c in rmm.calls] == [("GET", "/api/v1/catalog")]
    denied = owner.execute(text("SELECT detail::text FROM audit_log WHERE action = 'auth.denied'"))
    assert [("rmm:shell_system" in d) for d in denied.scalars()] == [True] * (status == 403)


@pytest.mark.parametrize("path", RUNS)
def test_a_manager_may_run_other_actions(login, rmm, path):
    rmm.answer(resp(200, CATALOG), resp(202))
    r = login("manager").post(f"{BASE}/{path}", json=run_body("plain"))
    assert r.status_code == 202
    assert [c[1:3] for c in rmm.calls] == [("GET", "/api/v1/catalog"), ("POST", f"/api/v1/{path}")]
    assert json.loads(rmm.calls[1][4]) == run_body("plain")


@pytest.mark.parametrize("role", ["admin", "tech"])
@pytest.mark.parametrize("path", RUNS)
def test_admins_and_techs_run_scripts_without_a_lookup(login, rmm, role, path):
    assert login(role).post(f"{BASE}/{path}", json=run_body("script")).status_code == 200
    assert [c[1:3] for c in rmm.calls] == [("POST", f"/api/v1/{path}")]


def test_a_manager_cannot_hide_a_script_behind_a_repeated_key(login, rmm):
    rmm.answer(resp(200, CATALOG), resp(202))
    body = b'{"definition_content_id": "script", "definition_content_id": "plain"}'
    r = login("manager").post(
        f"{BASE}/agents/a1/actions", content=body, headers={"content-type": "application/json"}
    )
    assert r.status_code == 202
    assert rmm.calls[1][4] == b'{"definition_content_id": "plain"}'


@pytest.mark.parametrize("body", [b"", b"[]", b"{}", b"{", b'{"definition_content_id": ["plain"]}'])
def test_a_manager_must_name_the_action(login, rmm, body):
    r = login("manager").post(
        f"{BASE}/bulk-actions", content=body, headers={"content-type": "application/json"}
    )
    assert r.status_code == 422 and rmm.calls == []


@pytest.mark.parametrize(
    "answer, status",
    [
        (httpx.ConnectError("down"), 502),
        (resp(500), 502),
        (resp(403), 403),
        (resp(404, b"{}"), 404),
        (resp(204, b""), 204),
        (resp(200, b"null"), 422),
    ],
)
def test_nothing_runs_for_a_manager_when_the_catalog_cannot_be_read(login, rmm, answer, status):
    rmm.answer(answer)
    r = login("manager").post(f"{BASE}/agents/a1/actions", json=run_body("plain"))
    assert r.status_code == status
    assert {c[1] for c in rmm.calls} == {"GET"}


def test_shell_open_audit_detail_has_no_ticket(login, rmm, owner):
    rmm.answer(resp(200, b'{"session_id": "s1", "ws_ticket": "t-secret"}'))
    login("tech").post(f"{BASE}/shell-sessions/g1/open", json={"signature_b64url": "c2ln"})
    [row] = _audit(owner)
    assert set(json.loads(row)) == {"method", "path", "status"}
    assert "t-secret" not in row


def test_shell_grant_and_open_bodies_and_answers_pass_unchanged(login, rmm):
    grant = {"shell": "powershell", "max_duration_secs": 600, "credential_id_b64url": "Y3Jl"}
    opened = b'{"session_id": "s1", "ws_ticket": "t", "ws_url": "/api/v1/shell/ws?ticket=t"}'
    rmm.answer(resp(201, b'{"grant_id_b64url": "g1"}'), resp(200, opened))
    tech = login("tech")
    r = tech.post(f"{BASE}/agents/a1/shell", json=grant)
    assert r.status_code == 201 and r.json() == {"grant_id_b64url": "g1"}
    signed = {
        "credential_id_b64url": "Y3Jl",
        "authenticator_data_b64url": "YXV0aA",
        "client_data_json_b64url": "Y2Q",
        "signature_b64url": "c2ln",
    }
    r = tech.post(f"{BASE}/shell-sessions/g1/open", json=signed)
    assert r.status_code == 200 and r.content == opened
    assert [json.loads(c[4]) for c in rmm.calls] == [grant, signed]


def test_key_registration_begin_and_finish_are_forwarded(login, rmm):
    finish = {
        "challenge_id": "c1",
        "attestation_object_b64url": "YQ",
        "client_data_json_b64url": "Yg",
    }
    rmm.answer(resp(200, b'{"challenge_id": "c1"}'), resp(201, b""))
    tech = login("tech")
    assert tech.post(f"{BASE}/technicians/me/credentials/register/begin").json() == {
        "challenge_id": "c1"
    }
    assert (
        tech.post(f"{BASE}/technicians/me/credentials/register/finish", json=finish).status_code
        == 201
    )
    assert rmm.calls[0][4] is None and json.loads(rmm.calls[1][4]) == finish


def test_recording_is_passed_through_as_a_download(login, rmm):
    cast = b'{"version": 2, "width": 80}\n[0.1, "o", "<script>x</script>"]\n'
    rmm.answer(
        httpx.Response(200, content=cast, headers={"Content-Type": "application/x-asciicast"})
    )
    r = login("tech").get(f"{BASE}/shell-sessions/s1/recording")
    assert r.status_code == 200 and r.content == cast
    assert r.headers["content-type"] == "application/x-asciicast"
    assert r.headers["content-disposition"] == "attachment"
    assert r.headers["x-content-type-options"] == "nosniff"


def test_recording_404_is_passed_through(login, rmm):
    rmm.answer(resp(404, b'{"error": "not found"}'))
    r = login("tech").get(f"{BASE}/shell-sessions/s1/recording")
    assert r.status_code == 404 and r.json() == {"error": "not found"}


def test_oversize_recording_is_502_and_audited(login, rmm, owner):
    rmm.answer(RmmResponseTooLarge("big"))
    r = login("tech").get(f"{BASE}/shell-sessions/s1/recording")
    assert r.status_code == 502 and r.json()["detail"]["code"] == "rmm_unavailable"
    [row] = _audit(owner)
    assert '"status": null' in row


def test_request_as_user_stops_reading_at_the_cap(monkeypatch):
    monkeypatch.setattr(custom_rmm, "MAX_RESPONSE", 10)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"x" * 11, headers={"Content-Type": "text/plain"})

    client = RmmClient(
        "https://r", "t", "c", "s", "api://x", transport=httpx.MockTransport(handler)
    )
    with pytest.raises(RmmResponseTooLarge):
        client.request_as_user("tok", "GET", "/api/v1/shell-sessions/s/recording", [], None)
    monkeypatch.setattr(custom_rmm, "MAX_RESPONSE", 11)
    r = client.request_as_user("tok", "GET", "/api/v1/shell-sessions/s/recording", [], None)
    assert r.content == b"x" * 11 and r.headers["content-type"] == "text/plain"


DEVICE_CHANGES = [
    "devices/dev-1/merge",
    "devices/dev-1/archive",
    "devices/dev-1/reject",
    "agents/a-1/revoke",
]
ADMIN_CHANGES = [p for p in DEVICE_CHANGES if not p.endswith("/reject")]


def _sync_requested(owner) -> bool:
    q = "SELECT sync_requested_at IS NOT NULL FROM integrations WHERE kind = 'rmm'"
    return owner.execute(text(q)).scalar_one()


@pytest.mark.parametrize("path", ADMIN_CHANGES)
def test_merge_archive_and_revoke_need_rmm_admin(login, rmm, owner, path):
    assert login("tech").post(f"{BASE}/{path}").status_code == 403
    assert rmm.calls == [] and not _sync_requested(owner)
    rmm.answer(resp(204, b""))
    assert login("admin").post(f"{BASE}/{path}").status_code == 204
    assert rmm.calls[0][1:3] == ("POST", f"/api/v1/{path}")


@pytest.mark.parametrize("path", DEVICE_CHANGES)
@pytest.mark.parametrize(
    "status, body, answer, requested",
    [
        (200, b'{"device_id": "d0"}', 200, True),
        (204, b"", 204, True),
        (503, b"", 502, True),  # done, but the old agent was not notified
        (409, b'{"error": "the original is archived"}', 409, False),
    ],
)
def test_a_done_device_change_requests_a_sync(
    login, rmm, owner, path, status, body, answer, requested
):
    rmm.answer(resp(status, body))
    r = login("admin").post(f"{BASE}/{path}")
    assert r.status_code == answer
    if status == 409:
        assert r.json() == {"error": "the original is archived"}
    assert _sync_requested(owner) is requested
    assert len(_audit(owner)) == 1


def test_other_device_actions_request_no_sync(login, rmm, owner):
    assert login("tech").post(f"{BASE}/devices/dev-1/approve").status_code == 200
    assert not _sync_requested(owner)
