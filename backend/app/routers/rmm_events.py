"""Live RMM changes as Server-Sent Events (see app/live.py). Messages carry ids only; the page
refetches through the RMM proxy, which applies the technician's own RMM rights."""

import asyncio
import json
import logging
from collections.abc import AsyncIterator
from time import monotonic

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.exc import SQLAlchemyError
from starlette.concurrency import run_in_threadpool

from app import db as dbmod
from app import live
from app import permissions as P
from app.auth import sessions
from app.config import get_settings
from app.deps import Ctx, require
from app.permissions import has_permission
from app.schemas import ErrorOut
from app.scope import Scope

router = APIRouter(tags=["rmm"])
log = logging.getLogger("psa.rmm_events")

PING_SECONDS = 15.0
RECHECK_SECONDS = 30.0


def _still_allowed(token: str | None) -> bool:
    try:
        with dbmod.new_session() as db:
            user = sessions.get_user_for_token(db, token)
            return user is not None and has_permission(user.role, P.RMM_VIEW)
    except SQLAlchemyError as exc:  # cannot verify: end the stream, the page reconnects
        log.warning("live stream re-check failed (%s)", type(exc).__name__)
        return False


async def _messages(sub: live.Subscriber, token: str | None) -> AsyncIterator[str]:
    yield ": connected\n\n"
    ping_at = monotonic() + PING_SECONDS
    check_at = monotonic() + RECHECK_SECONDS
    while True:
        if monotonic() >= check_at:
            if not await run_in_threadpool(_still_allowed, token):
                return
            check_at = monotonic() + RECHECK_SECONDS
        try:
            message = await asyncio.wait_for(
                sub.queue.get(), timeout=min(ping_at, check_at) - monotonic()
            )
        except TimeoutError:
            if monotonic() < ping_at:
                continue
            yield ": ping\n\n"
        else:
            yield f"data: {json.dumps(message, separators=(',', ':'))}\n\n"
        ping_at = monotonic() + PING_SECONDS


class EventStream(StreamingResponse):
    """Subscribes only while the response is being sent, so no path can leak a subscription."""

    media_type = "text/event-stream"

    def __init__(self, user_id: int, org_scope: Scope, token: str | None) -> None:
        self.user_id, self.org_scope, self.token = user_id, org_scope, token
        super().__init__(
            (),  # the body needs the subscription, see __call__
            headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
        )

    async def __call__(self, scope, receive, send) -> None:
        try:
            sub = live.hub.subscribe(self.user_id, self.org_scope)
        except live.TooManyStreams:
            raise HTTPException(429, "Too many open event streams") from None
        try:
            self.body_iterator = _messages(sub, self.token)
            await super().__call__(scope, receive, send)
        finally:
            live.hub.unsubscribe(sub)


@router.get(
    "/rmm/events",
    summary="Live RMM device and action-run changes (Server-Sent Events)",
    status_code=200,
    response_class=EventStream,
    responses={
        401: {"model": ErrorOut},
        403: {"model": ErrorOut},
        429: {"model": ErrorOut},
    },
)
async def events(request: Request, ctx: Ctx = require(P.RMM_VIEW)):
    token = request.cookies.get(get_settings().session_cookie_name)
    return EventStream(ctx.user.id, ctx.scope, token)
