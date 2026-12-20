"""Connect-to-RMM consent flow (Phase 28): authlib's redirect and token exchange are mocked the
way tests/test_auth.py mocks the staff login."""

import pytest
from authlib.integrations.base_client import OAuthError
from sqlalchemy import text
from starlette.responses import RedirectResponse

from app import crypto
from app.auth import oidc
from app.routers.auth import _safe_return_to, _ws_base

TENANT, OID = "tenant-1", "oid-tech"
CLAIMS = {"tid": TENANT, "oid": OID}


class FakeConsent:
    def __init__(self, claims=CLAIMS, error=None):
        self.claims, self.error, self.redirects = claims, error, []

    async def authorize_redirect(self, request, redirect_uri, **kwargs):
        self.redirects.append((redirect_uri, kwargs))
        return RedirectResponse("https://login.microsoftonline.com/authorize", status_code=302)

    async def authorize_access_token(self, request):
        if self.error:
            raise OAuthError(error=self.error)
        return {
            "access_token": "at-1",
            "refresh_token": "rt-1",
            "expires_in": 3600,
            "id_token": "x.y.z",
            "userinfo": self.claims,
        }


class FakeOAuth:
    def __init__(self, consent):
        self.rmmconsent = consent


@pytest.fixture
def fake(monkeypatch):
    def _install(**kw) -> FakeConsent:
        consent = FakeConsent(**kw)
        monkeypatch.setattr(oidc, "get_oauth", lambda: FakeOAuth(consent))
        return consent

    return _install


@pytest.fixture
def rmm(owner):
    return owner.execute(
        text(
            "INSERT INTO integrations (kind, name, base_url, config) VALUES ('rmm', 'RMM', "
            "'https://rmm.example', '{\"app_id_uri\": \"api://custom-rmm/\"}'::jsonb) RETURNING id"
        )
    ).scalar_one()


@pytest.fixture
def tech(login, owner):
    client = login("tech")
    owner.execute(
        text("UPDATE users SET entra_oid = :o WHERE id = :u"), {"o": OID, "u": client.user["id"]}
    )
    return client


def _connect(client, return_to="/tickets/7"):
    return client.get(
        "/api/v1/auth/rmm/connect", params={"return_to": return_to}, follow_redirects=False
    )


def _callback(client):
    return client.get(
        "/api/v1/auth/rmm/callback", params={"code": "c", "state": "s"}, follow_redirects=False
    )


def _stored(owner) -> list:
    return list(
        owner.execute(text("SELECT user_id, integration_id, token_enc FROM user_rmm_tokens"))
    )


def _rmm_events(admin) -> list:
    return admin.get("/api/v1/audit", params={"action": "rmm.", "limit": 200}).json()["items"]


def _status(client) -> dict:
    r = client.get("/api/v1/auth/rmm/status")
    assert r.status_code == 200, r.text
    return r.json()


def test_connect_redirects_to_entra_with_the_rmm_scope(tech, rmm, fake):
    consent = fake()
    r = _connect(tech)
    assert r.status_code == 302 and "login.microsoftonline.com" in r.headers["location"]
    redirect_uri, kwargs = consent.redirects[0]
    assert redirect_uri.endswith("/api/v1/auth/rmm/callback")
    assert kwargs["scope"] == "openid profile offline_access api://custom-rmm/access_as_user"
    assert kwargs["login_hint"] == "tech@example.com" and "prompt" not in kwargs


def test_connect_409_when_rmm_not_configured(tech, fake):
    fake()
    r = _connect(tech)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "rmm_not_configured"
    assert _status(tech) == {
        "connected": False,
        "configured": False,
        "connect_url": "/api/v1/auth/rmm/connect",
        "ws_base": None,
    }


def test_connect_409_without_a_bound_entra_identity(login, rmm, fake):
    fake()
    assert _connect(login("tech")).status_code == 409


def test_billing_role_is_refused(login, rmm, fake):
    fake()
    billing = login("billing")
    assert _connect(billing).status_code == 403
    assert billing.get("/api/v1/auth/rmm/status").status_code == 403
    assert _callback(billing).status_code == 403


def test_callback_with_matching_identity_stores_token_and_redirects(tech, admin, owner, rmm, fake):
    fake()
    _connect(tech)
    r = _callback(tech)
    assert r.status_code == 302 and r.headers["location"].endswith("/tickets/7")
    [(user_id, integration_id, enc)] = _stored(owner)
    assert (user_id, integration_id) == (tech.user["id"], rmm)
    assert crypto.decrypt_credentials(enc)["refresh_token"] == "rt-1"
    [event] = _rmm_events(admin)
    assert (
        event["action"] == "rmm.connected" and "rt-1" not in str(event) and "at-1" not in str(event)
    )


@pytest.mark.parametrize(
    "claims", [{**CLAIMS, "oid": "someone-else"}, {**CLAIMS, "tid": "other"}, {}]
)
def test_identity_mismatch_stores_nothing_and_is_audited(tech, admin, owner, rmm, fake, claims):
    fake(claims=claims)
    _connect(tech)
    r = _callback(tech)
    assert r.status_code == 302 and r.headers["location"].endswith("/?rmm_connect=failed")
    assert _stored(owner) == []
    assert [e["action"] for e in _rmm_events(admin)] == ["rmm.connect_rejected"]


@pytest.mark.parametrize("error", ["consent_required", "access_denied"])
def test_entra_error_redirects_failed(tech, owner, rmm, fake, error):
    fake(error=error)
    _connect(tech)
    r = _callback(tech)
    assert r.status_code == 302 and r.headers["location"].endswith("/?rmm_connect=failed")
    assert _stored(owner) == []


def test_callback_without_a_connect_in_this_session_stores_nothing(tech, owner, rmm, fake):
    fake()
    r = _callback(tech)
    assert r.headers["location"].endswith("/?rmm_connect=failed") and _stored(owner) == []


@pytest.mark.parametrize(
    "return_to", ["//evil.example", "https://x", "/\\evil.example", "evil", "/a\r\nLocation: x"]
)
def test_open_redirect_inputs_fall_back_to_root(tech, rmm, fake, return_to):
    fake()
    _connect(tech, return_to)
    location = _callback(tech).headers["location"]
    assert location.endswith("/") and "evil" not in location and location.count("//") == 1


def test_safe_return_to_keeps_local_paths():
    assert _safe_return_to("/rmm/devices?page=2") == "/rmm/devices?page=2"
    assert _safe_return_to(None) == "/"


def test_status_connected_after_callback_and_not_after_logout(tech, login, rmm, fake):
    fake()
    assert _status(tech)["connected"] is False and _status(tech)["configured"] is True
    _connect(tech)
    _callback(tech)
    assert _status(tech)["connected"] is True
    assert tech.post("/api/v1/auth/logout").status_code == 204
    assert _status(login("tech"))["connected"] is False


def test_status_gives_the_rmm_websocket_base(tech, owner, rmm):
    assert _status(tech)["ws_base"] == "wss://rmm.example"
    owner.execute(text("UPDATE integrations SET base_url = 'http://10.0.0.5:8080/api/'"))
    assert _status(tech)["ws_base"] == "ws://10.0.0.5:8080"


@pytest.mark.parametrize(
    "base_url, ws",
    [
        ("https://h:8443", "wss://h:8443"),
        ("https://h:8443/rmm/path?q=1", "wss://h:8443"),
        ("HTTP://h", "ws://h"),
        ("https://user:pw@h:8443", "wss://h:8443"),
        ("ftp://h", None),
        ("h:8443", None),
        ("", None),
    ],
)
def test_ws_base_keeps_host_and_port_only(base_url, ws):
    from app.models import Integration

    assert _ws_base(Integration(kind="rmm", name="R", base_url=base_url)) == ws
    assert _ws_base(None) is None
