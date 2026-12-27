import logging
from datetime import UTC, datetime
from urllib.parse import urlsplit

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import audit, rmm_tokens, services
from app import db as dbmod
from app import permissions as P
from app import repositories as repo
from app.auth import oidc, sessions
from app.config import get_settings
from app.deps import Ctx, authenticated, require
from app.integrations.base import VendorError
from app.models import Integration
from app.schemas import (
    BookmarksIn,
    BookmarksOut,
    DevLoginIn,
    ErrorOut,
    MeOut,
    NotificationPrefsPatch,
)

logger = logging.getLogger(__name__)

auth_router = APIRouter(prefix="/auth", tags=["auth"])
me_router = APIRouter(prefix="/me", tags=["auth"])


def _set_cookie(response: Response, token: str) -> None:
    s = get_settings()
    response.set_cookie(
        s.session_cookie_name,
        token,
        max_age=s.session_max_age_hours * 3600,
        httponly=True,
        secure=s.is_production,
        samesite="lax",
        path="/",
    )


def _client(request: Request) -> tuple[str | None, str | None]:
    return (request.client.host if request.client else None), request.headers.get("user-agent")


@auth_router.get(
    "/login",
    summary="Start Entra ID sign-in (redirects to Microsoft)",
    responses={503: {"model": ErrorOut}},
)
async def login(request: Request):
    s = get_settings()
    if not s.entra_configured:
        raise HTTPException(503, "Entra ID sign-in is not configured")
    redirect_uri = f"{s.public_url}/api/v1/auth/callback"
    return await oidc.get_oauth().entra_staff.authorize_redirect(request, redirect_uri)


@auth_router.get(
    "/callback",
    summary="Entra ID redirect target; creates the session",
    responses={403: {"model": ErrorOut}, 503: {"model": ErrorOut}},
)
async def callback(request: Request):
    s = get_settings()
    if not s.entra_configured:
        raise HTTPException(503, "Entra ID sign-in is not configured")
    try:
        token = await oidc.get_oauth().entra_staff.authorize_access_token(request)
        claims = dict(token.get("userinfo") or {})
    except Exception as exc:
        # The audit row records only a generic reason; the log keeps the cause (state mismatch,
        # bad issuer, expired code, network error) without the token itself.
        logger.warning("staff sign-in token exchange failed: %s: %s", type(exc).__name__, exc)
        audit.record_auth_event("auth.login_failed", detail={"reason": "token_exchange"})
        raise HTTPException(403, "Sign-in failed") from None

    ip, ua = _client(request)
    with dbmod.new_session() as db:
        try:
            user = oidc.resolve_user_from_claims(db, claims)
        except oidc.LoginDenied as denied:
            db.rollback()
            audit.record_auth_event(
                "auth.login_failed",
                detail={
                    "reason": denied.reason,
                    "email": claims.get("email") or claims.get("preferred_username"),
                },
            )
            raise HTTPException(403, "Your account is not authorized") from None
        services.touch_login(db, user)
        cookie = sessions.create_session(db, user, ip, ua)
        db.commit()
        user_id = user.id
    audit.record_auth_event("auth.login", user_id=user_id)
    response = RedirectResponse(f"{s.public_url}/", status_code=303)
    _set_cookie(response, cookie)
    return response


@auth_router.post(
    "/dev-login",
    response_model=MeOut,
    summary="DEV ONLY: sign in as an existing user",
    responses={404: {"model": ErrorOut}, 403: {"model": ErrorOut}},
)
def dev_login(body: DevLoginIn, request: Request, response: Response):
    s = get_settings()
    if not s.dev_login_enabled or s.is_production:
        raise HTTPException(404, "Not found")  # indistinguishable from a missing route
    ip, ua = _client(request)
    with dbmod.new_session() as db:
        user = repo.get_user_by_email(db, body.email)
        if user is None or not user.is_active:
            db.rollback()
            audit.record_auth_event(
                "auth.login_failed", detail={"reason": "dev_login_unknown", "email": body.email}
            )
            raise HTTPException(403, "Unknown or inactive user")
        services.touch_login(db, user)
        cookie = sessions.create_session(db, user, ip, ua)
        db.commit()
        out = MeOut(
            **{
                **{
                    c: getattr(user, c)
                    for c in (
                        "id",
                        "email",
                        "display_name",
                        "role",
                        "is_active",
                        "last_login_at",
                        "notify_assigned",
                        "notify_sla",
                        "notify_reply",
                        "notify_timesheet",
                    )
                },
                "permissions": sorted(P.MATRIX[user.role]),
                "onboarding_enabled": s.onboarding_enabled,
                "staff_emails_enabled": repo.get_settings_row(db).notify_staff,
            }
        )
    audit.record_auth_event("auth.login", user_id=out.id, detail={"method": "dev"})
    _set_cookie(response, cookie)
    return out


@auth_router.post("/logout", status_code=204, summary="End the current session")
def logout(request: Request, response: Response, ctx: Ctx = authenticated()):
    rmm_tokens.clear(ctx.db, ctx.user.id)  # signing out also drops the delegated RMM token
    token = request.cookies.get(get_settings().session_cookie_name)
    if token:
        sessions.delete_session(ctx.db, token)
    audit.record(ctx.db, ctx.user, "auth.logout", ctx.user)
    response.delete_cookie(get_settings().session_cookie_name, path="/")
    response.status_code = 204
    return response


# ---- Connect to the RMM (Phase 28): one-time delegated consent, see docs/INTEGRATIONS.md ----
RMM_CONNECT_URL = "/api/v1/auth/rmm/connect"


class RmmStatusOut(BaseModel):
    connected: bool
    configured: bool
    connect_url: str
    ws_base: str | None


_RMM_SESSION_KEY = "rmm_connect"


def _enabled_rmm(db: Session) -> Integration | None:
    return db.scalars(
        select(Integration)
        .where(Integration.kind == "rmm", Integration.enabled.is_(True))
        .order_by(Integration.id)
        .limit(1)
    ).one_or_none()


_WS_SCHEMES = {"https": "wss", "http": "ws"}


def _ws_base(integration: Integration | None) -> str | None:
    """The RMM WebSocket origin ('wss://host[:port]') from the integration's base_url; the
    browser opens the shell socket at ws_base + ws_url. No path, no userinfo."""
    if integration is None or not integration.base_url:
        return None
    parts = urlsplit(integration.base_url)
    host = parts.netloc.rpartition("@")[2]
    scheme = _WS_SCHEMES.get(parts.scheme.lower())
    return f"{scheme}://{host}" if scheme and host else None


def _safe_return_to(value: str | None) -> str:
    """Only a same-site absolute path: '//host', '/\\host', schemes and control characters would
    let the redirect leave the PSA (open redirect), so they fall back to '/'."""
    if (
        not value
        or len(value) > 512
        or not value.startswith("/")
        or value.startswith("//")
        or "\\" in value
        or any(ord(c) < 0x21 or ord(c) == 0x7F for c in value)
    ):
        return "/"
    return value


def _rmm_failed() -> RedirectResponse:
    return RedirectResponse(f"{get_settings().public_url}/?rmm_connect=failed", status_code=302)


@auth_router.get(
    "/rmm/connect",
    summary="Connect your Microsoft account to the RMM (redirects to Microsoft for consent)",
    responses={409: {"model": ErrorOut}, 503: {"model": ErrorOut}},
)
async def rmm_connect(request: Request, return_to: str = "/", ctx: Ctx = require(P.RMM_VIEW)):
    s = get_settings()
    if not s.entra_configured:
        raise HTTPException(503, "Entra ID sign-in is not configured")
    integration = _enabled_rmm(ctx.db)
    try:
        scope = rmm_tokens.SCOPE_TEMPLATE.format(
            app_id_uri=rmm_tokens.app_id_uri(integration) if integration else ""
        )
    except VendorError:
        integration = None
    if integration is None:
        raise HTTPException(409, {"code": "rmm_not_configured"})
    if not ctx.user.entra_oid:
        raise HTTPException(409, "Sign in with Microsoft once before connecting to the RMM")
    request.session[_RMM_SESSION_KEY] = {
        "user_id": ctx.user.id,
        "integration_id": integration.id,
        "return_to": _safe_return_to(return_to),
    }
    return await oidc.get_oauth().rmmconsent.authorize_redirect(
        request,
        f"{s.public_url}/api/v1/auth/rmm/callback",
        scope=scope,
        login_hint=ctx.user.email,
    )


@auth_router.get(
    "/rmm/callback",
    summary="Microsoft redirect target for the RMM consent; stores your delegated RMM token",
)
async def rmm_callback(request: Request, ctx: Ctx = require(P.RMM_VIEW)):
    pending = request.session.pop(_RMM_SESSION_KEY, None) or {}
    user = ctx.user
    try:
        token = await oidc.get_oauth().rmmconsent.authorize_access_token(request)
    except Exception as exc:
        # Entra error (consent_required, access_denied), state mismatch or network failure
        logger.warning("RMM consent token exchange failed: %s: %s", type(exc).__name__, exc)
        return _rmm_failed()
    if pending.get("user_id") != user.id:  # consent started in another PSA session
        return _rmm_failed()
    claims = dict(token.get("userinfo") or {})
    tenant = get_settings().entra_tenant_id
    if (
        not user.entra_oid
        or claims.get("oid") != user.entra_oid
        or not tenant
        or claims.get("tid") != tenant
    ):
        # A different Microsoft account consented: its token must never act as this user.
        audit.record(
            ctx.db,
            user,
            "rmm.connect_rejected",
            user,
            detail={"reason": "identity_mismatch", "tid": claims.get("tid")},
        )
        return _rmm_failed()
    integration = ctx.db.get(Integration, pending.get("integration_id"))
    if integration is None or integration.kind != "rmm" or not integration.enabled:
        return _rmm_failed()
    try:
        rmm_tokens.store(ctx.db, user, integration, token, datetime.now(UTC))
    except VendorError as exc:  # e.g. no refresh token because offline_access was not granted
        logger.warning("RMM consent returned an unusable token response: %s", exc)
        return _rmm_failed()
    audit.record(ctx.db, user, "rmm.connected", user, detail={"integration_id": integration.id})
    return RedirectResponse(
        f"{get_settings().public_url}{_safe_return_to(pending.get('return_to'))}",
        status_code=302,
    )


@auth_router.get(
    "/rmm/status",
    response_model=RmmStatusOut,
    summary="Whether you have a usable RMM connection and whether the RMM is set up",
)
def rmm_status(ctx: Ctx = require(P.RMM_VIEW)):
    integration = _enabled_rmm(ctx.db)
    return RmmStatusOut(
        connected=rmm_tokens.has_token(ctx.db, ctx.user.id),
        configured=integration is not None,
        connect_url=RMM_CONNECT_URL,
        ws_base=_ws_base(integration),
    )


@auth_router.get("/me", response_model=MeOut, summary="The signed-in user and their permissions")
def me(ctx: Ctx = authenticated()):
    u = ctx.user
    return MeOut(
        id=u.id,
        email=u.email,
        display_name=u.display_name,
        role=u.role,
        is_active=u.is_active,
        last_login_at=u.last_login_at,
        permissions=sorted(P.MATRIX[u.role]),
        notify_assigned=u.notify_assigned,
        notify_sla=u.notify_sla,
        notify_reply=u.notify_reply,
        notify_timesheet=u.notify_timesheet,
        onboarding_enabled=get_settings().onboarding_enabled,
        staff_emails_enabled=repo.get_settings_row(ctx.db).notify_staff,
    )


@auth_router.patch(
    "/me/notifications",
    response_model=MeOut,
    summary="Choose which staff emails you receive (your own preferences only)",
)
def update_my_notifications(body: NotificationPrefsPatch, ctx: Ctx = authenticated()):
    u = ctx.user
    before = audit.snapshot(u)
    for key, value in body.model_dump(exclude_unset=True).items():
        if value is not None:
            setattr(u, key, value)
    ctx.db.flush()
    audit.record(ctx.db, u, "user.notification_prefs", u, before=before, after=audit.snapshot(u))
    return me(ctx)


# Bookmarks are a personal UI preference: authenticated() refuses API keys (403), and both
# handlers only touch ctx.user, the signed-in person's own row. No audit row: reordering the
# rail is not a business change and would flood the log.
@me_router.get(
    "/bookmarks",
    response_model=BookmarksOut,
    summary="Your rail bookmarks in order (null until you change them)",
)
def get_my_bookmarks(ctx: Ctx = authenticated()):
    return BookmarksOut(items=ctx.user.nav_bookmarks)


@me_router.put(
    "/bookmarks",
    response_model=BookmarksOut,
    summary="Replace your rail bookmarks (up to 8 unique page ids, in order)",
)
def put_my_bookmarks(body: BookmarksIn, ctx: Ctx = authenticated()):
    ctx.user.nav_bookmarks = list(body.items)
    ctx.db.flush()
    return BookmarksOut(items=ctx.user.nav_bookmarks)


# main.py mounts `router` under /api/v1: /auth/* plus /me/*.
router = APIRouter()
router.include_router(auth_router)
router.include_router(me_router)
