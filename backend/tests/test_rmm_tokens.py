"""Delegated RMM tokens: encrypted storage, refresh through a mocked Entra, and clearing."""

from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import text

from app import db as dbmod
from app import rmm_tokens
from app.integrations.base import VendorError
from app.models import Integration, User

NOW = datetime(2026, 6, 1, 12, 0, tzinfo=UTC)
TOKEN_URL = "https://login.microsoftonline.com/tenant-1/oauth2/v2.0/token"


@pytest.fixture
def integration_id(owner):
    return owner.execute(
        text(
            "INSERT INTO integrations (kind, name, base_url, config) VALUES ('rmm', 'RMM', "
            "'https://rmm.example', '{\"app_id_uri\": \"api://custom-rmm/\"}'::jsonb) RETURNING id"
        )
    ).scalar_one()


@pytest.fixture
def entra(monkeypatch):
    """Replace the module's httpx client; `responses` is a list of Responses or exceptions."""
    state = {"calls": [], "responses": []}

    def handler(req: httpx.Request) -> httpx.Response:
        state["calls"].append(req)
        nxt = state["responses"].pop(0)
        if isinstance(nxt, Exception):
            raise nxt
        return nxt

    monkeypatch.setattr(
        rmm_tokens, "_client", lambda: httpx.Client(transport=httpx.MockTransport(handler))
    )
    return state


def _session():
    db = dbmod.new_session()
    dbmod.set_org_scope(db, "all")
    return db


def _stored(user_id: int, integration_id: int, expires_in: int = 3600) -> None:
    with _session() as db:
        user, integ = db.get(User, user_id), db.get(Integration, integration_id)
        rmm_tokens.store(
            db,
            user,
            integ,
            {"access_token": "at-old", "refresh_token": "rt-old", "expires_in": expires_in},
            NOW,
        )
        db.commit()


def _access(user_id, integration_id, now=NOW, **kw):
    with _session() as db:
        try:
            return rmm_tokens.access_token(
                db, db.get(User, user_id), db.get(Integration, integration_id), now, **kw
            )
        finally:
            db.commit()  # persist deletes made before the exception, as a request handler must


def _has(user_id) -> bool:
    with _session() as db:
        return rmm_tokens.has_token(db, user_id)


def _tokens(owner, user_id) -> dict:
    enc = owner.execute(
        text("SELECT token_enc FROM user_rmm_tokens WHERE user_id = :u"), {"u": user_id}
    ).scalar_one()
    from app import crypto

    return crypto.decrypt_credentials(enc)


def ok(access="at-new", refresh="rt-new", expires_in=3600):
    body = {"access_token": access, "expires_in": expires_in, "token_type": "Bearer"}
    if refresh:
        body["refresh_token"] = refresh
    return httpx.Response(200, json=body)


def test_scope_template():
    assert rmm_tokens.SCOPE_TEMPLATE == "openid profile offline_access {app_id_uri}/access_as_user"


def test_fresh_token_is_reused_without_calling_entra(make_user, integration_id, entra, owner):
    uid = make_user("tech")["id"]
    _stored(uid, integration_id)
    assert _access(uid, integration_id, NOW + timedelta(seconds=3600 - 121)) == "at-old"
    assert entra["calls"] == []
    enc = owner.execute(text("SELECT token_enc FROM user_rmm_tokens")).scalar_one()
    assert "at-old" not in enc and "rt-old" not in enc


def test_expiring_token_is_refreshed_and_rotated_refresh_token_stored(
    make_user, integration_id, entra, owner
):
    uid = make_user("tech")["id"]
    _stored(uid, integration_id)
    entra["responses"] = [ok()]
    later = NOW + timedelta(seconds=3600 - 119)
    assert _access(uid, integration_id, later) == "at-new"
    (req,) = entra["calls"]
    assert str(req.url) == TOKEN_URL and req.method == "POST"
    form = dict(httpx.QueryParams(req.content.decode()))
    assert form == {
        "client_id": "client-1",
        "client_secret": "secret-1",
        "grant_type": "refresh_token",
        "refresh_token": "rt-old",
        "scope": "offline_access api://custom-rmm/access_as_user",
    }
    stored = _tokens(owner, uid)
    assert stored["refresh_token"] == "rt-new" and stored["access_token"] == "at-new"
    assert stored["expires_at"] == (later + timedelta(seconds=3600)).isoformat()
    enc = owner.execute(text("SELECT token_enc FROM user_rmm_tokens")).scalar_one()
    assert "at-new" not in enc and "rt-new" not in enc


def test_missing_new_refresh_token_keeps_the_old(make_user, integration_id, entra, owner):
    uid = make_user("tech")["id"]
    _stored(uid, integration_id)
    entra["responses"] = [ok(refresh=None)]
    assert _access(uid, integration_id, force_refresh=True) == "at-new"
    assert _tokens(owner, uid)["refresh_token"] == "rt-old"


def test_force_refresh_calls_entra(make_user, integration_id, entra):
    uid = make_user("tech")["id"]
    _stored(uid, integration_id)
    entra["responses"] = [ok()]
    assert _access(uid, integration_id, force_refresh=True) == "at-new"
    assert len(entra["calls"]) == 1


@pytest.mark.parametrize("error", ["invalid_grant", "interaction_required"])
def test_entra_refusal_deletes_the_row(make_user, integration_id, entra, error):
    uid = make_user("tech")["id"]
    _stored(uid, integration_id)
    entra["responses"] = [httpx.Response(400, json={"error": error})]
    with pytest.raises(rmm_tokens.RmmConsentRequired):
        _access(uid, integration_id, force_refresh=True)
    assert not _has(uid)


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(500, text="rt-old secret-1 outage"),
        httpx.Response(400, json={"error": "invalid_client"}),
        httpx.ConnectError("boom"),
    ],
)
def test_entra_outage_is_vendor_error_and_keeps_the_row(make_user, integration_id, entra, response):
    uid = make_user("tech")["id"]
    _stored(uid, integration_id)
    entra["responses"] = [response]
    with pytest.raises(VendorError) as exc:
        _access(uid, integration_id, force_refresh=True)
    assert "rt-old" not in str(exc.value) and "secret-1" not in str(exc.value)
    assert [str(r.url) for r in entra["calls"]] == [TOKEN_URL]
    assert _has(uid)


def test_no_row_is_consent_required(make_user, integration_id, entra):
    uid = make_user("tech")["id"]
    with pytest.raises(rmm_tokens.RmmConsentRequired):
        _access(uid, integration_id)


def test_row_for_another_integration_is_deleted(make_user, integration_id, entra, owner):
    uid = make_user("tech")["id"]
    _stored(uid, integration_id)
    other = owner.execute(
        text(
            "INSERT INTO integrations (kind, name, base_url, config) VALUES ('rmm', 'RMM 2', "
            "'https://rmm2.example', '{\"app_id_uri\": \"api://rmm2\"}'::jsonb) RETURNING id"
        )
    ).scalar_one()
    with pytest.raises(rmm_tokens.RmmConsentRequired):
        _access(uid, other)
    assert not _has(uid) and entra["calls"] == []


def test_undecryptable_token_is_deleted(make_user, integration_id, entra, owner):
    from cryptography.fernet import Fernet

    uid = make_user("tech")["id"]
    _stored(uid, integration_id)
    foreign = Fernet(Fernet.generate_key()).encrypt(b"{}").decode()
    owner.execute(text("UPDATE user_rmm_tokens SET token_enc = :t"), {"t": foreign})
    with pytest.raises(rmm_tokens.RmmConsentRequired):
        _access(uid, integration_id)
    assert not _has(uid) and entra["calls"] == []


def test_rekey_keeps_tokens_usable_after_old_key_removed_and_skips_corrupt_rows(
    make_user, integration_id, owner, monkeypatch
):
    from cryptography.fernet import Fernet

    from app import rekey
    from app.config import get_settings

    good = make_user("tech")["id"]
    bad = make_user("tech", email="tech2@example.com")["id"]
    _stored(good, integration_id)
    _stored(bad, integration_id)
    foreign = Fernet(Fernet.generate_key()).encrypt(b"{}").decode()
    owner.execute(
        text("UPDATE user_rmm_tokens SET token_enc = :t WHERE user_id = :u"),
        {"t": foreign, "u": bad},
    )
    owner.commit()
    old = get_settings().credentials_key
    new = Fernet.generate_key().decode()
    monkeypatch.setenv("CREDENTIALS_KEY", f"{new},{old}")
    get_settings.cache_clear()
    try:
        assert rekey.main() == 0
        monkeypatch.setenv("CREDENTIALS_KEY", new)  # old key removed
        get_settings.cache_clear()
        assert _access(good, integration_id) == "at-old"
    finally:
        monkeypatch.undo()
        get_settings.cache_clear()


def test_logout_clears_the_token(login, integration_id):
    tech = login("tech")
    _stored(tech.user["id"], integration_id)
    assert tech.post("/api/v1/auth/logout").status_code == 204
    assert not _has(tech.user["id"])


def test_deactivation_and_billing_role_clear_but_manager_keeps(admin, make_user, integration_id):
    a = make_user("tech", "a@example.com")["id"]
    b = make_user("tech", "b@example.com")["id"]
    c = make_user("tech", "c@example.com")["id"]
    for uid in (a, b, c):
        _stored(uid, integration_id)
    assert admin.patch(f"/api/v1/users/{a}", json={"is_active": False}).status_code == 200
    assert admin.patch(f"/api/v1/users/{b}", json={"role": "billing"}).status_code == 200
    assert admin.patch(f"/api/v1/users/{c}", json={"role": "manager"}).status_code == 200
    assert not _has(a) and not _has(b) and _has(c)


def test_binding_entra_oid_clears_the_token(make_user, integration_id):
    from app.auth import oidc

    uid = make_user("tech", "t@example.com")["id"]
    _stored(uid, integration_id)
    with _session() as db:
        claims = {"tid": "tenant-1", "oid": "oid-1", "email": "t@example.com"}
        assert oidc.resolve_user_from_claims(db, claims).id == uid
        db.commit()
    assert not _has(uid)
