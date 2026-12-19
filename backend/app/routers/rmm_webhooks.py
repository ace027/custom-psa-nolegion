"""Public receiver for signed webhooks from the custom RMM. No session or API key: the Standard
Webhooks signature is the authentication (see app/rmm_webhooks.py)."""

from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

from app import db as dbmod
from app import rmm_webhooks
from app.integrations.base import VendorError
from app.schemas import ErrorOut

router = APIRouter(tags=["rmm webhooks"])
MAX_BODY = 64 * 1024


class WebhookOut(BaseModel):
    status: Literal["ok", "duplicate", "ignored"]


def _process(integration_id: int, headers: dict[str, str], body: bytes) -> dict:
    with dbmod.new_session() as db:
        try:
            result = rmm_webhooks.receive(db, integration_id, headers, body, datetime.now(UTC))
        except rmm_webhooks.BadSignature:
            raise HTTPException(401, "invalid signature") from None
        except rmm_webhooks.BadPayload:
            raise HTTPException(400, "invalid event") from None
        except VendorError:
            db.rollback()  # drop the event row so the RMM's retry is processed again
            raise HTTPException(503, "The RMM could not be reached; retry later") from None
        db.commit()
        return result


@router.post(
    "/rmm/webhooks/{integration_id}",
    response_model=WebhookOut,
    responses={
        400: {"model": ErrorOut},
        401: {"model": ErrorOut},
        413: {"model": ErrorOut},
        503: {"model": ErrorOut},
    },
    summary="Receive a signed event from the custom RMM (public; Standard Webhooks signature)",
)
async def receive(integration_id: int, request: Request):
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_BODY:
        raise HTTPException(413, "Body too large")
    body = bytearray()
    async for chunk in request.stream():  # chunked bodies may omit Content-Length
        body += chunk
        if len(body) > MAX_BODY:
            raise HTTPException(413, "Body too large")
    return await run_in_threadpool(_process, integration_id, dict(request.headers), bytes(body))
