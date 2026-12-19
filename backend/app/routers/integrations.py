"""Vendor integrations (NinjaOne, Hudu): connect, test, sync, map clients. Admin only."""

from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app import integration_services as svc
from app import permissions as P
from app.asset_schemas import (
    ClientMapIn,
    ClientMapOut,
    IntegrationIn,
    IntegrationOut,
    IntegrationPatch,
    RmmAlertOut,
    SyncRunOut,
    TestOut,
)
from app.deps import Ctx, require
from app.schemas import ErrorOut

router = APIRouter(prefix="/integrations", tags=["integrations"])


class RmmPushOut(BaseModel):
    pending: int
    failed: int
    last_error: str | None


class IntegrationView(IntegrationOut):
    rmm_push: RmmPushOut | None = None  # kind rmm only
    webhook_secret_set: bool | None = None  # kind rmm only; the secret itself is never returned
    webhook_path: str | None = None  # kind rmm only


class WebhookSecretIn(BaseModel):
    secret: str = Field(max_length=200)


class RetryOut(BaseModel):
    requeued: int


ERR = {404: {"model": ErrorOut}, 409: {"model": ErrorOut}}
M = P.INTEGRATION_MANAGE


@router.get("", response_model=list[IntegrationView], summary="List connected vendors")
def list_integrations(ctx: Ctx = require(M)):
    return svc.list_integrations(ctx)


@router.post(
    "",
    response_model=IntegrationView,
    status_code=201,
    responses=ERR,
    summary="Connect a vendor (credentials are stored encrypted and never returned)",
)
def create(body: IntegrationIn, ctx: Ctx = require(M)):
    return svc.create(ctx, body.model_dump())


@router.patch(
    "/{integration_id}",
    response_model=IntegrationView,
    responses=ERR,
    summary="Edit a vendor connection or replace its credentials",
)
def update(integration_id: int, body: IntegrationPatch, ctx: Ctx = require(M)):
    return svc.update(ctx, integration_id, body.model_dump(exclude_unset=True))


@router.post(
    "/{integration_id}/test",
    response_model=TestOut,
    responses=ERR,
    summary="Test the connection (read-only call to the vendor)",
)
def test(integration_id: int, ctx: Ctx = require(M)):
    return svc.test(ctx, integration_id)


@router.post(
    "/{integration_id}/sync",
    response_model=IntegrationView,
    responses=ERR,
    summary="Ask the worker to sync now",
)
def sync_now(integration_id: int, ctx: Ctx = require(M)):
    return svc.request_sync(ctx, integration_id)


@router.get(
    "/{integration_id}/runs",
    response_model=list[SyncRunOut],
    responses=ERR,
    summary="Recent sync runs",
)
def runs(integration_id: int, ctx: Ctx = require(M)):
    return svc.runs(ctx, integration_id)


@router.get(
    "/{integration_id}/clients",
    response_model=list[ClientMapOut],
    responses=ERR,
    summary="Vendor clients and how they map to PSA clients",
)
def clients(integration_id: int, ctx: Ctx = require(M)):
    return svc.clients(ctx, integration_id)


@router.post(
    "/{integration_id}/clients/refresh",
    response_model=list[ClientMapOut],
    responses=ERR,
    summary="Fetch the vendor's client list now",
)
def refresh_clients(integration_id: int, ctx: Ctx = require(M)):
    return svc.refresh_clients(ctx, integration_id)


@router.put(
    "/{integration_id}/clients/{map_id}",
    response_model=ClientMapOut,
    responses=ERR,
    summary="Map a vendor client to a PSA client, or ignore it",
)
def map_client(integration_id: int, map_id: int, body: ClientMapIn, ctx: Ctx = require(M)):
    return svc.map_client(ctx, integration_id, map_id, body.organization_id, body.ignored)


@router.get(
    "/{integration_id}/alerts",
    response_model=list[RmmAlertOut],
    responses=ERR,
    summary="Alerts reported by the vendor and the tickets they created",
)
def alerts(
    integration_id: int,
    state: Literal["open", "cleared", "all"] = "open",
    limit: int = Query(200, ge=1, le=500),
    ctx: Ctx = require(M),
):
    return svc.list_alerts(ctx, integration_id, state, limit)


@router.post(
    "/{integration_id}/alerts/poll",
    response_model=IntegrationView,
    status_code=202,
    responses=ERR,
    summary="Ask the worker to poll for alerts now",
)
def poll_alerts(integration_id: int, ctx: Ctx = require(M)):
    return svc.request_alert_poll(ctx, integration_id)


@router.post(
    "/{integration_id}/rmm-push/retry",
    response_model=RetryOut,
    responses=ERR,
    summary="Requeue failed pushes to the custom RMM",
)
def retry_rmm_push(integration_id: int, ctx: Ctx = require(M)):
    return {"requeued": svc.retry_rmm_push(ctx, integration_id)}


@router.post(
    "/{integration_id}/rmm-webhook-secret",
    status_code=204,
    responses={**ERR, 422: {"model": ErrorOut}},
    summary="Set or rotate the custom RMM's webhook secret (the old one works 24 more hours)",
)
def set_rmm_webhook_secret(integration_id: int, body: WebhookSecretIn, ctx: Ctx = require(M)):
    try:
        svc.set_rmm_webhook_secret(ctx, integration_id, body.secret)
    except ValueError:
        raise HTTPException(
            422, "The secret must be whsec_ followed by base64 of 24 to 64 bytes"
        ) from None
