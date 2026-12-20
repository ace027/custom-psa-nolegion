"""Each technician's delegated RMM token (Phase 28).

The one-time 'connect to RMM' consent yields an Entra refresh token for the staff client; it is
redeemed at the tenant token endpoint for RMM-audience access tokens. Both live encrypted in
user_rmm_tokens.token_enc (app/crypto.py) as {refresh_token, access_token, expires_at}. Refresh is
serialized per user with SELECT ... FOR UPDATE on the user's row.

Callers own the transaction: a delete made before RmmConsentRequired, or a rotated refresh token,
only persists once the caller commits.
"""

from datetime import datetime, timedelta

import httpx
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app import crypto
from app.config import get_settings
from app.integrations.base import VendorError
from app.models import Integration, User, UserRmmToken

LOGIN_URL = "https://login.microsoftonline.com"
# profile: Entra puts oid in the ID token only with it, and the connect callback checks oid.
SCOPE_TEMPLATE = "openid profile offline_access {app_id_uri}/access_as_user"
REFRESH_SCOPE_TEMPLATE = "offline_access {app_id_uri}/access_as_user"
EARLY_REFRESH = timedelta(seconds=120)
CONSENT_ERRORS = frozenset({"invalid_grant", "interaction_required"})


class RmmConsentRequired(Exception):
    """The user has no usable delegated RMM token and must connect to the RMM again."""


def _client() -> httpx.Client:
    # Entra always verifies with the default trust store, as RmmClient's login client does
    return httpx.Client(timeout=15)


def app_id_uri(integration: Integration) -> str:
    uri = (integration.config or {}).get("app_id_uri")
    if not uri:
        raise VendorError("RMM integration is missing app_id_uri")
    return uri.rstrip("/")


def store(db: Session, user: User, integration: Integration, token_response: dict, now) -> None:
    """Encrypt and upsert the user's tokens from an Entra token response."""
    try:
        values = {
            "refresh_token": str(token_response["refresh_token"]),
            "access_token": str(token_response["access_token"]),
            "expires_at": (now + timedelta(seconds=int(token_response["expires_in"]))).isoformat(),
        }
    except (KeyError, TypeError, ValueError) as exc:
        raise VendorError("Entra returned an incomplete token response") from exc
    enc = crypto.encrypt_credentials(values)
    db.execute(
        insert(UserRmmToken)
        .values(user_id=user.id, integration_id=integration.id, token_enc=enc)
        .on_conflict_do_update(
            index_elements=[UserRmmToken.user_id],
            set_={"integration_id": integration.id, "token_enc": enc, "updated_at": func.now()},
        )
    )


def clear(db: Session, user_id: int) -> None:
    db.execute(delete(UserRmmToken).where(UserRmmToken.user_id == user_id))


def has_token(db: Session, user_id) -> bool:
    found = db.scalar(select(UserRmmToken.user_id).where(UserRmmToken.user_id == user_id))
    return found is not None


def _consent_required(db: Session, user_id: int) -> RmmConsentRequired:
    clear(db, user_id)
    return RmmConsentRequired()


def access_token(
    db: Session, user: User, integration: Integration, now, force_refresh: bool = False
) -> str:
    """A valid RMM access token for `user`, refreshed through Entra when needed.

    Raises RmmConsentRequired (row deleted) when there is no usable token or Entra refuses the
    refresh token, and VendorError (row kept) when Entra is unreachable or failing."""
    row = db.scalars(
        select(UserRmmToken).where(UserRmmToken.user_id == user.id).with_for_update()
    ).one_or_none()
    if row is None:
        raise RmmConsentRequired()
    if row.integration_id != integration.id:
        raise _consent_required(db, user.id)
    try:
        data = crypto.decrypt_credentials(row.token_enc)
        refresh, access = data["refresh_token"], data["access_token"]
        expires_at = datetime.fromisoformat(data["expires_at"])
    except (crypto.CredentialsKeyError, KeyError, TypeError, ValueError):
        # undecryptable (key rotated without rekey) or malformed: fail closed, reconnect
        raise _consent_required(db, user.id) from None
    if not force_refresh and expires_at - EARLY_REFRESH > now:
        return access

    s = get_settings()
    try:
        with _client() as http:
            r = http.post(
                f"{LOGIN_URL}/{s.entra_tenant_id}/oauth2/v2.0/token",
                data={
                    "client_id": s.entra_client_id,
                    "client_secret": s.entra_client_secret,
                    "grant_type": "refresh_token",
                    "refresh_token": refresh,
                    "scope": REFRESH_SCOPE_TEMPLATE.format(app_id_uri=app_id_uri(integration)),
                },
            )
    except httpx.HTTPError as exc:
        raise VendorError(f"Entra token refresh failed: {type(exc).__name__}") from exc
    if r.status_code == 400:
        try:
            error = r.json().get("error")
        except (ValueError, AttributeError):
            error = None
        if error in CONSENT_ERRORS:
            raise _consent_required(db, user.id)
    if not 200 <= r.status_code < 300:
        raise VendorError(f"Entra token refresh failed (HTTP {r.status_code})")
    try:
        body = r.json()
        new = {
            "access_token": body["access_token"],
            "refresh_token": body.get("refresh_token") or refresh,  # Entra may not rotate it
            "expires_in": body["expires_in"],
        }
    except (ValueError, KeyError, TypeError, AttributeError) as exc:
        raise VendorError("Entra token refresh returned no token") from exc
    store(db, user, integration, new, now)
    return str(new["access_token"])
