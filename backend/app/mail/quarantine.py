"""Inbound mail the worker cannot process.

A message that keeps failing is set aside: it is marked read so the poll stops picking it up, and
it is listed under Settings > Mail and calendar, where an admin can have it tried again or dismiss
it. The email itself always stays in the mailbox.
"""

import logging
from datetime import UTC, datetime, timedelta

import httpx
from sqlalchemy import func, select
from sqlalchemy.exc import InterfaceError, OperationalError
from sqlalchemy.exc import TimeoutError as PoolTimeout
from sqlalchemy.orm import Session

from app import audit
from app import db as dbmod
from app.deps import Ctx
from app.errors import Conflict, NotFound
from app.mail.graph import GraphError, InboundMessage, UnreadableMessage, clean_text
from app.models import InboundMailFailure

log = logging.getLogger("psa.mail")

MAX_INGEST_ATTEMPTS = 5
# A failure caused by an outage says nothing about the message, so it does not use up attempts.
# It is still set aside eventually, in case Graph fails for this one message forever.
OUTAGE_GRACE = timedelta(hours=24)
SET_ASIDE = ("quarantined", "retry_requested")
SETTLED = (*SET_ASIDE, "dismissed")  # the normal poll leaves these alone


def is_outage(exc: Exception) -> bool:
    """Graph, the network, the database or the disk is in trouble, not this message."""
    if isinstance(exc, GraphError):
        return exc.transient or exc.access_denied or exc.status in (None, 401)
    return isinstance(
        exc, (httpx.TransportError, OperationalError, InterfaceError, PoolTimeout, OSError)
    )


def _public_error(exc: Exception) -> str:
    if isinstance(exc, GraphError):
        return exc.public[:1000]
    if isinstance(exc, UnreadableMessage):
        return str(exc)[:1000]
    return f"Unexpected error ({type(exc).__name__}); see the worker log"


def _get(db: Session, message_id: str) -> InboundMailFailure | None:
    return db.execute(
        select(InboundMailFailure).where(InboundMailFailure.graph_message_id == message_id)
    ).scalar_one_or_none()


def settled_ids(message_ids: list[str]) -> set[str]:
    """Which of these messages the poll must not try again by itself."""
    with dbmod.new_session() as db:
        return set(
            db.execute(
                select(InboundMailFailure.graph_message_id).where(
                    InboundMailFailure.graph_message_id.in_(message_ids),
                    InboundMailFailure.status.in_(SETTLED),
                )
            ).scalars()
        )


def due_ids(seen: set[str], limit: int = 25) -> list[str]:
    """Messages to fetch by id because this poll did not see them as unread: the ones an admin
    asked to try again, and failed ones that somebody opened in the mailbox before the next try."""
    with dbmod.new_session() as db:
        return list(
            db.execute(
                select(InboundMailFailure.graph_message_id)
                .where(
                    InboundMailFailure.status.in_(("retry_requested", "retrying")),
                    InboundMailFailure.graph_message_id.not_in(seen),
                )
                .order_by(InboundMailFailure.last_failed_at, InboundMailFailure.id)
                .limit(limit)
            ).scalars()
        )


def record_failure(message_id: str, exc: Exception, msg: InboundMessage | None = None) -> str:
    """Note a failed attempt in its own transaction. Returns 'failed' (it will be tried again) or
    'quarantined' (set aside: the caller marks it read)."""
    now = datetime.now(UTC)
    outage = is_outage(exc)
    with dbmod.new_session() as db:
        row = _get(db, message_id)
        if row is None:
            row = InboundMailFailure(
                graph_message_id=message_id, status="retrying", attempts=0, first_failed_at=now
            )
            db.add(row)
        if msg is not None:
            row.from_email = clean_text(msg.from_email)[:320] or None
            row.subject = clean_text(msg.subject)[:998] or None
            row.received_at = msg.received_at
        row.error, row.last_failed_at = _public_error(exc), now
        if not outage:
            row.attempts += 1
        if row.status == "retry_requested":
            give_up = not outage  # a person asked for one more try: report back straight away
        else:
            give_up = (
                row.attempts >= MAX_INGEST_ATTEMPTS or now - row.first_failed_at >= OUTAGE_GRACE
            )
        if give_up:
            row.status = "quarantined"
            db.flush()
            audit.record(db, None, "email.set_aside", row, detail={"error": row.error})
        db.commit()
    if give_up:
        log.warning("set aside message %s after repeated failures", message_id)
    return "quarantined" if give_up else "failed"


def mark_ingested(db: Session, message_id: str) -> None:
    """Part of the ingest transaction: an earlier failure of this message is over."""
    row = _get(db, message_id)
    if row is not None:
        row.status = "ingested"


# ---- admin actions ----
def list_set_aside(ctx: Ctx, limit: int = 200) -> list[InboundMailFailure]:
    return list(
        ctx.db.execute(
            select(InboundMailFailure)
            .where(InboundMailFailure.status.in_(SET_ASIDE))
            .order_by(InboundMailFailure.id.desc())
            .limit(limit)
        ).scalars()
    )


def count_set_aside(db: Session) -> int:
    return db.execute(
        select(func.count()).where(InboundMailFailure.status.in_(SET_ASIDE))
    ).scalar_one()


def _settle(
    ctx: Ctx, failure_id: int, status: str, action: str, allowed: tuple[str, ...]
) -> InboundMailFailure:
    row = ctx.db.get(InboundMailFailure, failure_id, with_for_update=True)
    if row is None:
        raise NotFound("Email not found")
    if row.status not in allowed:
        raise Conflict("This email is not waiting for a decision")
    row.status = status
    ctx.db.flush()
    audit.record(ctx.db, ctx.user, action, row)
    return row


def request_retry(ctx: Ctx, failure_id: int) -> InboundMailFailure:
    return _settle(ctx, failure_id, "retry_requested", "email.set_aside_retry", ("quarantined",))


def dismiss(ctx: Ctx, failure_id: int) -> InboundMailFailure:
    return _settle(ctx, failure_id, "dismissed", "email.set_aside_dismiss", SET_ASIDE)
