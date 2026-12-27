"""Permission-gated proxy to the custom RMM (Phase 28). Every call carries the signed-in
technician's own delegated token (app/rmm_tokens.py), never the app token. Only the fixed ROUTES
table is reachable; API keys are refused by KEY_FORBIDDEN on the base rmm:view dependency.

Also two PSA-side reads for the RMM pages (Phase 29): the linked clients and sites (filters,
enrollment) and the PSA records behind one RMM device."""

import json
import logging
import re
import uuid
from datetime import UTC, datetime

import httpx
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from app import audit, rmm_runs, rmm_tokens
from app import permissions as P
from app import repositories as repo
from app.deps import Ctx, require
from app.errors import NotFound
from app.integrations import registry
from app.integrations.base import VendorError
from app.integrations.custom_rmm import RmmHttpError, RmmResponseTooLarge
from app.models import (
    Asset,
    AssetSource,
    Integration,
    Organization,
    Site,
    Ticket,
    TicketRmmRun,
    User,
)
from app.permissions import has_permission
from app.routers.auth import RMM_CONNECT_URL, _enabled_rmm

# no prefix: the ticket run endpoints live under /tickets (Phase 30)
router = APIRouter(tags=["rmm"])
logger = logging.getLogger(__name__)

MAX_BODY = 1024 * 1024
SEGMENT = re.compile(r"[A-Za-z0-9_-]{1,64}")
# WebAuthn credential id: at most 1023 bytes, unpadded base64url
CRED_ID = re.compile(r"[A-Za-z0-9_-]{22,1364}")
SHELL_GRANT = re.compile(r"agents/[^/]+/shell")
ACTION_RUN = re.compile(r"agents/[^/]+/actions|bulk-actions(/preview)?")
# changes which devices are live, so the PSA assets are synced soon after
DEVICE_CHANGE = re.compile(r"devices/[^/]+/(merge|archive|reject)|agents/[^/]+/revoke")


def _route(method: str, spec: str, permission: str) -> tuple[str, re.Pattern, str]:
    ids = {"{id}": SEGMENT.pattern, "{cred}": CRED_ID.pattern}
    pattern = "/".join(ids.get(p) or re.escape(p) for p in spec.split("/"))
    return method, re.compile(pattern), permission


ROUTES: list[tuple[str, re.Pattern, str]] = [
    *(
        _route("GET", spec, P.RMM_VIEW)
        for spec in (
            "devices",
            "devices/{id}",
            "devices/{id}/events",
            "devices/{id}/metrics",
            # missing updates, approvals, schedules and installations
            "devices/{id}/updates",
            "clients/{id}/updates",
            "clients/{id}/patch-policies",
            "clients/{id}/patch-runs",
            "patch-runs/{id}",
            "patch-status",
            "action-runs",
            "action-runs/{id}",
            "audit",
            "enrollment-tokens",
        )
    ),
    *(
        _route("POST", spec, P.RMM_ACT)
        for spec in (
            "agents/{id}/actions",
            "bulk-actions/preview",
            "bulk-actions",
            "devices/{id}/inventory-scan",
            "devices/{id}/update-scan",
            "devices/{id}/approve",
            "devices/{id}/reject",
            "enrollment-tokens",
            "enrollment-tokens/{id}/revoke",
            # remote shell and hardware keys (Phase 31); "me" is literal, no other technician
            "agents/{id}/shell",
            "shell-sessions/{id}/open",
            "technicians/me/credentials/register/begin",
            "technicians/me/credentials/register/finish",
        )
    ),
    _route("PUT", "clients/{id}/update-decisions", P.RMM_ACT),
    _route("PUT", "clients/{id}/patch-policies", P.RMM_ADMIN),
    _route("DELETE", "clients/{id}/patch-policies", P.RMM_ADMIN),
    _route("GET", "shell-sessions/{id}/recording", P.RMM_ACT),  # asciicast, audited
    _route("GET", "technicians/me/credentials", P.RMM_ACT),
    _route("DELETE", "technicians/me/credentials/{cred}", P.RMM_ACT),
    _route("POST", "agents/{id}/revoke", P.RMM_ADMIN),
    _route("POST", "devices/{id}/merge", P.RMM_ADMIN),
    _route("POST", "devices/{id}/archive", P.RMM_ADMIN),
    _route("GET", "webhooks", P.RMM_ADMIN),
    _route("POST", "webhooks", P.RMM_ADMIN),
    _route("DELETE", "webhooks/{id}", P.RMM_ADMIN),
    _route("GET", "webhooks/{id}/dead-letters", P.RMM_ADMIN),
    _route("POST", "webhooks/{id}/rotate", P.RMM_ADMIN),
    _route("POST", "webhooks/deliveries/{id}/replay", P.RMM_ADMIN),
    _route("GET", "catalog", P.RMM_ACT),  # technicians pick actions from it (Phase 30)
    _route("PUT", "catalog", P.RMM_ADMIN),
    # writing an action (unsigned); it runs nowhere until signed offline and uploaded above
    _route("GET", "catalog/blocks", P.RMM_ADMIN),
    _route("GET", "catalog/drafts", P.RMM_ADMIN),
    _route("POST", "catalog/drafts", P.RMM_ADMIN),
    _route("GET", "catalog/drafts/{id}", P.RMM_ADMIN),
    _route("PUT", "catalog/drafts/{id}", P.RMM_ADMIN),
    _route("DELETE", "catalog/drafts/{id}", P.RMM_ADMIN),
    _route("POST", "catalog/drafts/{id}/validate", P.RMM_ADMIN),
    _route("POST", "catalog/drafts/{id}/submit", P.RMM_ADMIN),
    _route("POST", "catalog/drafts/{id}/withdraw", P.RMM_ADMIN),
    _route("POST", "catalog/drafts/{id}/reject", P.RMM_ADMIN),
    _route("GET", "catalog/drafts/{id}/signing-request", P.RMM_ADMIN),
    # one signed definition with its steps, for whoever may run scripts: they read the text first
    _route("GET", "catalog/{id}", P.RMM_SHELL_SYSTEM),
    _route("GET", "admin/agents", P.RMM_ADMIN),
    _route("GET", "admin/rollout", P.RMM_ADMIN),
]


class ContextSiteOut(BaseModel):
    site_id: int
    name: str
    rmm_site_id: str | None


class ContextClientOut(BaseModel):
    organization_id: int
    name: str
    rmm_client_id: str
    sites: list[ContextSiteOut]


class ContextOut(BaseModel):
    clients: list[ContextClientOut]


class TechnicianOut(BaseModel):
    id: str  # the Entra object id, which the RMM uses as the actor
    name: str


class RefOut(BaseModel):
    id: int
    name: str


class OpenTicketOut(BaseModel):
    id: int
    subject: str
    status: str


class DevicePsaOut(BaseModel):
    organization: RefOut | None
    asset: RefOut | None
    open_tickets: list[OpenTicketOut]


@router.get("/rmm/context", response_model=ContextOut, summary="RMM-linked clients and their sites")
def context(ctx: Ctx = require(P.RMM_VIEW)):
    db = ctx.db
    orgs = db.scalars(
        select(Organization)
        .where(Organization.archived_at.is_(None), Organization.rmm_client_id.is_not(None))
        .order_by(Organization.name, Organization.id)
    ).all()
    sites: dict[int, list[dict]] = {o.id: [] for o in orgs}
    for s in db.scalars(
        select(Site)
        .where(Site.archived_at.is_(None), Site.organization_id.in_(list(sites)))
        .order_by(Site.name, Site.id)
    ).all():
        sites[s.organization_id].append(
            {"site_id": s.id, "name": s.name, "rmm_site_id": s.rmm_site_id}
        )
    return {
        "clients": [
            {
                "organization_id": o.id,
                "name": o.name,
                "rmm_client_id": o.rmm_client_id,
                "sites": sites[o.id],
            }
            for o in orgs
        ]
    }


@router.get(
    "/rmm/technicians",
    response_model=list[TechnicianOut],
    summary="Names behind the technician ids the RMM records",
)
def technicians(ctx: Ctx = require(P.RMM_ADMIN)):
    rows = ctx.db.execute(
        select(User.entra_oid, User.display_name)
        .where(User.entra_oid.is_not(None))
        .order_by(User.id)
    )
    return [{"id": oid, "name": name} for oid, name in rows]


@router.get(
    "/rmm/devices/{device_id}/psa",
    response_model=DevicePsaOut,
    responses={404: {"description": "device_id is not a UUID"}},
    summary="PSA organization, asset and open tickets for an RMM device",
    # explicit: the generated id ends in "_psa_get", which the spec's "no psa_ token" check flags
    operation_id="rmm_device_links",
)
def device_psa(device_id: str, ctx: Ctx = require(P.RMM_VIEW)):
    try:
        external_id = str(uuid.UUID(device_id))
    except ValueError:
        raise HTTPException(404, "Not found") from None
    db = ctx.db
    asset = db.scalar(
        select(Asset)
        .join(AssetSource, AssetSource.asset_id == Asset.id)
        .join(Integration, Integration.id == AssetSource.integration_id)
        .where(Integration.kind == "rmm", AssetSource.external_id == external_id)
        .order_by(Asset.id)
        .limit(1)
    )
    if asset is None:
        return {"organization": None, "asset": None, "open_tickets": []}
    tickets = db.scalars(
        select(Ticket)
        .where(Ticket.asset_id == asset.id, Ticket.status.notin_(("resolved", "closed")))
        .order_by(Ticket.created_at.desc(), Ticket.id.desc())
        .limit(20)
    ).all()
    return {
        "organization": {"id": asset.organization.id, "name": asset.organization.name},
        "asset": {"id": asset.id, "name": asset.name},
        "open_tickets": [{"id": t.id, "subject": t.subject, "status": t.status} for t in tickets],
    }


def _find_permission(request: Request, method: str, path: str) -> str:
    raw = request.scope.get("raw_path") or b""
    if b"%" in raw:  # encoded dots, slashes or anything else: never decoded, never forwarded
        raise HTTPException(404, "Not found")
    segments = path.split("/")
    if not all(SEGMENT.fullmatch(s) or CRED_ID.fullmatch(s) for s in segments):
        raise HTTPException(404, "Not found")
    for m, pattern, permission in ROUTES:
        if m == method and pattern.fullmatch(path):
            return permission
    raise HTTPException(404, "Not found")


def _err(status: int, code: str, **extra) -> HTTPException:
    return HTTPException(status, {"code": code, **extra})


def _consent_required() -> HTTPException:
    return _err(409, "rmm_consent_required", connect_url=RMM_CONNECT_URL)


def _forbidden(data: object) -> HTTPException:
    return _err(
        403, "rmm_forbidden", detail="The RMM refused this action for your RMM role", rmm=data
    )


def rmm_error(exc: Exception) -> HTTPException:
    """The proxy's error codes for an RMM failure; shared by the proxy and the ticket runs."""
    if isinstance(exc, rmm_runs.RmmNotConfigured):
        return _err(409, "rmm_not_configured")
    if isinstance(exc, rmm_tokens.RmmConsentRequired) or (
        isinstance(exc, RmmHttpError) and exc.status == 401
    ):
        return _consent_required()
    if isinstance(exc, RmmHttpError) and exc.status == 403:
        return _forbidden(None)
    return _err(502, "rmm_unavailable")  # any other VendorError: 5xx, network, Entra down


async def _read_body(request: Request, method: str, path: str) -> tuple[bytes | None, str]:
    """The body and its content type; only PUT catalog (a signed envelope) is binary."""
    binary = method == "PUT" and path == "catalog"
    allowed = "application/octet-stream" if binary else "application/json"
    if method not in ("POST", "PUT"):
        return None, allowed
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_BODY:
        raise HTTPException(413, "Body too large")
    body = bytearray()
    async for chunk in request.stream():  # chunked bodies may omit Content-Length
        body += chunk
        if len(body) > MAX_BODY:
            raise HTTPException(413, "Body too large")
    if not body:  # body-less actions (approve, reject, revoke): no content-type to check
        return None, allowed
    ctype = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if ctype != allowed:
        raise HTTPException(
            415,
            "Upload the signed catalog file as application/octet-stream"
            if binary
            else "The RMM proxy accepts application/json only",
        )
    return bytes(body), allowed


def _forward(
    ctx: Ctx,
    request: Request,
    method: str,
    path: str,
    permission: str,
    body: bytes | None,
    content_type: str,
    check_action: object = None,
) -> Response:
    """Send the request as the user. `check_action` is the content id of an action whose kind must
    be looked up first, because the user may not run scripts."""
    db = ctx.db
    integration = _enabled_rmm(db)
    if integration is None:
        raise rmm_error(rmm_runs.RmmNotConfigured())
    try:
        client = registry.build_adapter(integration)
    except VendorError as exc:
        raise rmm_error(exc) from None
    params = list(request.query_params.multi_items())
    rmm_path = f"/api/v1/{path}"

    def token(force: bool) -> str:
        try:
            return rmm_tokens.access_token(
                db, ctx.user, integration, datetime.now(UTC), force_refresh=force
            )
        except (rmm_tokens.RmmConsentRequired, VendorError) as exc:
            raise rmm_error(exc) from None
        finally:
            # commit even on RmmConsentRequired (keeps the deleted stale row) and after a rotation
            db.commit()

    def send(method: str, path: str, params: list, body: bytes | None) -> httpx.Response | None:
        try:
            r = client.request_as_user(
                token(False), method, path, params, body, content_type=content_type
            )
            if r.status_code == 401:  # expired or revoked: one forced refresh, one retry
                r = client.request_as_user(
                    token(True), method, path, params, body, content_type=content_type
                )
            return r
        except (httpx.HTTPError, RmmResponseTooLarge) as exc:
            # no query string or token in the log line
            logger.warning(
                "rmm proxy failed method=%s path=%s err=%s", method, path, type(exc).__name__
            )
            return None

    if check_action is not None:
        found = send("GET", "/api/v1/catalog", [], None)
        if found is None:
            raise _err(502, "rmm_unavailable")
        answer = _map(found)
        if answer.status_code != 200:
            return answer
        rmm_runs.allowed_item(ctx, json.loads(answer.body or b"null"), check_action)

    r = send(method, rmm_path, params, body)
    if permission != P.RMM_VIEW:
        status = r.status_code if r is not None else None
        audit.record(
            db, ctx.user, "rmm.proxy", detail={"method": method, "path": rmm_path, "status": status}
        )
        # 503: the RMM did the change but could not notify the old agent
        done = status is not None and (200 <= status < 300 or status == 503)
        if done and method == "POST" and DEVICE_CHANGE.fullmatch(path):
            integration.sync_requested_at = datetime.now(UTC)
        db.commit()
    if r is None:
        raise _err(502, "rmm_unavailable")
    return _map(r)


def _map(r: httpx.Response) -> Response:
    if r.status_code == 401:
        raise _consent_required()
    if r.status_code >= 500 or r.status_code < 200 or 300 <= r.status_code < 400:
        raise _err(502, "rmm_unavailable")
    if r.status_code == 403:  # always a role refusal, whatever the body (empty, text or JSON)
        try:
            data = json.loads(r.content) if r.content else None
        except ValueError:
            data = r.text[:500]
        raise _forbidden(data)
    if not r.content:
        return Response(status_code=r.status_code)
    ctype = r.headers.get("content-type", "")
    main = ctype.split(";")[0].strip().lower()
    if main and main != "application/json" and not main.endswith("+json"):
        # non-JSON (shell recordings): passed through as a download, never rendered on our origin
        return Response(
            r.content,
            status_code=r.status_code,
            media_type=ctype,
            headers={"Content-Disposition": "attachment", "X-Content-Type-Options": "nosniff"},
        )
    try:
        json.loads(r.content)
    except ValueError:
        raise _err(502, "rmm_unavailable") from None
    return Response(r.content, status_code=r.status_code, media_type="application/json")


def _user_shell_body(body: bytes | None) -> bytes | None:
    """The grant body if it asks for a shell as the signed-in user, else None (the RMM's default
    is SYSTEM, and the live tools always run as SYSTEM). Rebuilt from what was checked, so a
    repeated key cannot say something else."""
    try:
        grant = json.loads(body or b"null")
    except ValueError:
        return None
    if not isinstance(grant, dict) or grant.get("run_as") != "user":
        return None
    if grant.get("shell") == "tools":
        return None
    return json.dumps(grant).encode()


def _action_body(body: bytes | None) -> tuple[bytes, str]:
    """The body of an action run and the content id it names. Rebuilt from what was read, so a
    repeated key cannot name another action."""
    try:
        run = json.loads(body or b"null")
    except ValueError:
        run = None
    content_id = run.get("definition_content_id") if isinstance(run, dict) else None
    if not isinstance(content_id, str):
        raise HTTPException(422, "Unknown catalog item")
    return json.dumps(run).encode(), content_id


async def _proxy(request: Request, path: str, ctx: Ctx) -> Response:
    method = request.method

    def check(permission: str) -> None:
        if has_permission(ctx.user.role, permission):
            return
        audit.record_auth_event(
            "auth.denied",
            user_id=ctx.user.id,
            detail={"permission": permission, "path": request.url.path, "method": method},
        )
        raise HTTPException(403, "Not permitted")

    permission = _find_permission(request, method, path)
    check(permission)
    body, content_type = await _read_body(request, method, path)
    if method == "POST" and SHELL_GRANT.fullmatch(path):
        if not has_permission(ctx.user.role, P.RMM_SHELL_SYSTEM):
            body = _user_shell_body(body)
            if body is None:
                check(P.RMM_SHELL_SYSTEM)
    check_action = None
    if method == "POST" and ACTION_RUN.fullmatch(path):
        if not has_permission(ctx.user.role, P.RMM_SHELL_SYSTEM):
            body, check_action = _action_body(body)
    return await run_in_threadpool(
        _forward, ctx, request, method, path, permission, body, content_type, check_action
    )


_RESPONSES = {
    403: {"description": "Not permitted, or the RMM refused (code rmm_forbidden)"},
    404: {"description": "Not an allowlisted RMM route"},
    409: {"description": "rmm_not_configured or rmm_consent_required"},
    413: {"description": "Body over 1 MiB"},
    415: {"description": "Body is not application/json (application/octet-stream for PUT catalog)"},
    502: {"description": "rmm_unavailable (also an RMM answer over 50 MiB)"},
}


@router.get(
    "/rmm/proxy/{path:path}", summary="Proxy a read to the RMM as you", responses=_RESPONSES
)
async def proxy_get(request: Request, path: str, ctx: Ctx = require(P.RMM_VIEW)):
    return await _proxy(request, path, ctx)


@router.post(
    "/rmm/proxy/{path:path}", summary="Proxy an action to the RMM as you", responses=_RESPONSES
)
async def proxy_post(request: Request, path: str, ctx: Ctx = require(P.RMM_VIEW)):
    return await _proxy(request, path, ctx)


@router.put(
    "/rmm/proxy/{path:path}", summary="Proxy an update to the RMM as you", responses=_RESPONSES
)
async def proxy_put(request: Request, path: str, ctx: Ctx = require(P.RMM_VIEW)):
    return await _proxy(request, path, ctx)


@router.delete(
    "/rmm/proxy/{path:path}", summary="Proxy a delete to the RMM as you", responses=_RESPONSES
)
async def proxy_delete(request: Request, path: str, ctx: Ctx = require(P.RMM_VIEW)):
    return await _proxy(request, path, ctx)


# ---- RMM action runs started from a ticket (Phase 30) ----------------------------------------
class TicketRmmRunIn(BaseModel):
    definition_content_id: str = Field(min_length=1, max_length=200)
    params: dict = Field(default_factory=dict)


class TicketRmmRunOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    ticket_id: int
    cmd_id: str
    device_id: str
    agent_id: str
    definition_content_id: str
    title: str
    status: str
    reason: str | None
    started_by: int
    created_at: datetime
    finished_at: datetime | None
    time_entry_id: int | None


_RUN_RESPONSES = {
    403: {"description": "Not permitted, or the RMM refused (code rmm_forbidden)"},
    404: {"description": "Ticket not found"},
    409: {
        "description": "No RMM device or agent on the ticket, rmm_not_configured or "
        "rmm_consent_required"
    },
    413: {"description": "params over 1 MiB"},
    422: {"description": "Unknown catalog item"},
    502: {"description": "rmm_unavailable"},
}


def _also_require(ctx: Ctx, permission: str) -> None:
    """The second permission of a two-permission route, refused and logged like require()."""
    if not has_permission(ctx.user.role, permission):
        audit.record_auth_event(
            "auth.denied", user_id=ctx.user.id, detail={"permission": permission}
        )
        raise HTTPException(403, "Not permitted")


@router.post(
    "/tickets/{ticket_id}/rmm-runs",
    status_code=201,
    response_model=TicketRmmRunOut,
    responses=_RUN_RESPONSES,
    summary="Run an RMM catalog action on the ticket's device as you",
)
def start_ticket_run(ticket_id: int, body: TicketRmmRunIn, ctx: Ctx = require(P.RMM_ACT)):
    _also_require(ctx, P.TICKET_WRITE)
    if len(json.dumps(body.params)) > MAX_BODY:
        raise HTTPException(413, "Body too large")
    try:
        return rmm_runs.start(
            ctx, ticket_id, body.definition_content_id, body.params, datetime.now(UTC)
        )
    except (rmm_runs.RmmNotConfigured, rmm_tokens.RmmConsentRequired, VendorError) as exc:
        raise rmm_error(exc) from None


@router.get(
    "/tickets/{ticket_id}/rmm-runs",
    response_model=list[TicketRmmRunOut],
    responses={404: {"description": "Ticket not found"}},
    summary="RMM action runs started from a ticket, newest first",
)
def list_ticket_runs(ticket_id: int, ctx: Ctx = require(P.RMM_VIEW)):
    _also_require(ctx, P.TICKET_READ)
    if repo.get_ticket(ctx.db, ctx.scope, ticket_id) is None:
        raise NotFound("Ticket not found")
    rmm_runs.refresh_ticket(ctx.db, ticket_id, datetime.now(UTC))
    return ctx.db.scalars(
        select(TicketRmmRun)
        .where(TicketRmmRun.ticket_id == ticket_id)
        .order_by(TicketRmmRun.created_at.desc(), TicketRmmRun.id.desc())
    ).all()
