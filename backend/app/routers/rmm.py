"""Permission-gated proxy to the custom RMM (Phase 28). Every call carries the signed-in
technician's own delegated token (app/rmm_tokens.py), never the app token. Only the fixed ROUTES
table is reachable; API keys are refused by KEY_FORBIDDEN on the base rmm:view dependency.

Also two PSA-side reads for the RMM pages (Phase 29): the linked clients and sites (filters,
enrollment) and the PSA records behind one RMM device."""

import json
import re
import uuid
from datetime import UTC, datetime

import httpx
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from app import audit, rmm_tokens
from app import permissions as P
from app.deps import Ctx, require
from app.integrations import registry
from app.integrations.base import VendorError
from app.models import Asset, AssetSource, Integration, Organization, Site, Ticket
from app.permissions import has_permission
from app.routers.auth import RMM_CONNECT_URL, _enabled_rmm

router = APIRouter(prefix="/rmm", tags=["rmm"])

MAX_BODY = 1024 * 1024
SEGMENT = re.compile(r"[A-Za-z0-9_-]{1,64}")


def _route(method: str, spec: str, permission: str) -> tuple[str, re.Pattern, str]:
    pattern = "/".join(
        r"[A-Za-z0-9_-]{1,64}" if p == "{id}" else re.escape(p) for p in spec.split("/")
    )
    return method, re.compile(pattern), permission


ROUTES: list[tuple[str, re.Pattern, str]] = [
    *(
        _route("GET", spec, P.RMM_VIEW)
        for spec in (
            "devices",
            "devices/{id}",
            "devices/{id}/events",
            "devices/{id}/metrics",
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
            "devices/{id}/approve",
            "devices/{id}/reject",
            "enrollment-tokens",
            "enrollment-tokens/{id}/revoke",
        )
    ),
    _route("POST", "agents/{id}/revoke", P.RMM_ADMIN),
    _route("GET", "webhooks", P.RMM_ADMIN),
    _route("POST", "webhooks", P.RMM_ADMIN),
    _route("DELETE", "webhooks/{id}", P.RMM_ADMIN),
    _route("GET", "webhooks/{id}/dead-letters", P.RMM_ADMIN),
    _route("POST", "webhooks/{id}/rotate", P.RMM_ADMIN),
    _route("POST", "webhooks/deliveries/{id}/replay", P.RMM_ADMIN),
    _route("GET", "catalog", P.RMM_ADMIN),
    _route("PUT", "catalog", P.RMM_ADMIN),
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


@router.get("/context", response_model=ContextOut, summary="RMM-linked clients and their sites")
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
    "/devices/{device_id}/psa",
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
    if not all(SEGMENT.fullmatch(s) for s in segments):
        raise HTTPException(404, "Not found")
    for m, pattern, permission in ROUTES:
        if m == method and pattern.fullmatch(path):
            return permission
    raise HTTPException(404, "Not found")


def _err(status: int, code: str, **extra) -> HTTPException:
    return HTTPException(status, {"code": code, **extra})


def _consent_required() -> HTTPException:
    return _err(409, "rmm_consent_required", connect_url=RMM_CONNECT_URL)


async def _read_body(request: Request, method: str) -> bytes | None:
    if method not in ("POST", "PUT"):
        return None
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_BODY:
        raise HTTPException(413, "Body too large")
    body = bytearray()
    async for chunk in request.stream():  # chunked bodies may omit Content-Length
        body += chunk
        if len(body) > MAX_BODY:
            raise HTTPException(413, "Body too large")
    if not body:  # body-less actions (approve, reject, revoke): no content-type to check
        return None
    ctype = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if ctype != "application/json":
        raise HTTPException(415, "The RMM proxy accepts application/json only")
    return bytes(body)


def _forward(ctx: Ctx, request: Request, method: str, path: str, permission: str, body):
    db = ctx.db
    integration = _enabled_rmm(db)
    if integration is None:
        raise _err(409, "rmm_not_configured")
    try:
        client = registry.build_adapter(integration)
    except VendorError:
        raise _err(502, "rmm_unavailable") from None
    params = list(request.query_params.multi_items())
    rmm_path = f"/api/v1/{path}"

    def token(force: bool) -> str:
        try:
            return rmm_tokens.access_token(
                db, ctx.user, integration, datetime.now(UTC), force_refresh=force
            )
        except rmm_tokens.RmmConsentRequired:
            raise _consent_required() from None
        except VendorError:
            raise _err(502, "rmm_unavailable") from None
        finally:
            # commit even on RmmConsentRequired (keeps the deleted stale row) and after a rotation
            db.commit()

    try:
        r = client.request_as_user(token(False), method, rmm_path, params, body)
        if r.status_code == 401:  # expired or revoked: one forced refresh, one retry
            r = client.request_as_user(token(True), method, rmm_path, params, body)
    except httpx.HTTPError:
        r = None
    if permission != P.RMM_VIEW:
        status = r.status_code if r is not None else None
        audit.record(
            db, ctx.user, "rmm.proxy", detail={"method": method, "path": rmm_path, "status": status}
        )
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
        raise _err(
            403,
            "rmm_forbidden",
            detail="The RMM refused this action for your RMM role",
            rmm=data,
        )
    if not r.content:
        return Response(status_code=r.status_code)
    try:
        json.loads(r.content)
    except ValueError:
        raise _err(502, "rmm_unavailable") from None
    return Response(r.content, status_code=r.status_code, media_type="application/json")


async def _proxy(request: Request, path: str, ctx: Ctx) -> Response:
    method = request.method
    permission = _find_permission(request, method, path)
    if not has_permission(ctx.user.role, permission):
        audit.record_auth_event(
            "auth.denied",
            user_id=ctx.user.id,
            detail={"permission": permission, "path": request.url.path, "method": method},
        )
        raise HTTPException(403, "Not permitted")
    body = await _read_body(request, method)
    return await run_in_threadpool(_forward, ctx, request, method, path, permission, body)


_RESPONSES = {
    403: {"description": "Not permitted, or the RMM refused (code rmm_forbidden)"},
    404: {"description": "Not an allowlisted RMM route"},
    409: {"description": "rmm_not_configured or rmm_consent_required"},
    413: {"description": "Body over 1 MiB"},
    415: {"description": "Body is not application/json"},
    502: {"description": "rmm_unavailable"},
}


@router.get("/proxy/{path:path}", summary="Proxy a read to the RMM as you", responses=_RESPONSES)
async def proxy_get(request: Request, path: str, ctx: Ctx = require(P.RMM_VIEW)):
    return await _proxy(request, path, ctx)


@router.post(
    "/proxy/{path:path}", summary="Proxy an action to the RMM as you", responses=_RESPONSES
)
async def proxy_post(request: Request, path: str, ctx: Ctx = require(P.RMM_VIEW)):
    return await _proxy(request, path, ctx)


@router.put("/proxy/{path:path}", summary="Proxy an update to the RMM as you", responses=_RESPONSES)
async def proxy_put(request: Request, path: str, ctx: Ctx = require(P.RMM_VIEW)):
    return await _proxy(request, path, ctx)


@router.delete(
    "/proxy/{path:path}", summary="Proxy a delete to the RMM as you", responses=_RESPONSES
)
async def proxy_delete(request: Request, path: str, ctx: Ctx = require(P.RMM_VIEW)):
    return await _proxy(request, path, ctx)
