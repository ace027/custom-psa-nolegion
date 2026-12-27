"""RMM action runs started from a ticket (Phase 30).

start() runs a catalog action on the ticket's RMM device with the technician's own delegated
token and links the run to the ticket. finalize() records the outcome once, with one
non-billable automation time entry for the technician and an internal note; it is reached from
the action_run.finished webhook, from refresh_ticket() (the ticket's run list) and from the
worker's refresh_due(), all reading the run with the app token.
"""

import json
import math
from datetime import UTC, date, datetime, timedelta

import httpx
from fastapi import HTTPException
from sqlalchemy import func, select

from app import audit, rmm_tokens, timesheets
from app import db as dbmod
from app import repositories as repo
from app import ticket_services as ts
from app.deps import Ctx
from app.errors import Conflict, NotFound
from app.integrations import registry
from app.integrations.base import VendorError
from app.integrations.custom_rmm import RmmHttpError
from app.models import AssetSource, Integration, Ticket, TicketRmmRun, TimeEntry, WorkType
from app.permissions import RMM_SHELL_SYSTEM, has_permission
from app.routers.auth import _enabled_rmm
from app.scope import Scope

FINAL = frozenset({"succeeded", "failed", "rolled_back", "rejected", "expired"})
REFRESH_AFTER = timedelta(seconds=30)
SWEEP_AFTER = timedelta(minutes=2)  # the webhook normally finishes a run well before this
SWEEP_WITHIN = timedelta(days=7)
SWEEP_BATCH = 50
OUTCOME = {
    "succeeded": "succeeded",
    "failed": "failed",
    "rolled_back": "failed and was rolled back",
    "rejected": "was rejected by the agent",
    "expired": "expired before the agent ran it",
}


class RmmNotConfigured(Exception):
    """No enabled custom RMM integration."""


def _token(ctx: Ctx, integration: Integration, force: bool) -> str:
    try:
        return rmm_tokens.access_token(
            ctx.db, ctx.user, integration, datetime.now(UTC), force_refresh=force
        )
    finally:
        # keep a rotated token (or the deleted stale row) whatever happens next, as the proxy
        # does; the commit ends the transaction, so the RLS scope is set again
        ctx.db.commit()
        dbmod.set_org_scope(ctx.db, ctx.scope.rls_value())


def lock_device_runs(db, device_id: str) -> None:
    """Held to the end of the transaction by whoever starts a ticket's run on the device and by the
    webhook for a failed one, so the webhook never looks for a run that is not saved yet."""
    key = func.hashtextextended(f"rmm-run:{device_id}", 0)
    db.execute(select(func.pg_advisory_xact_lock(key)))


def _as_user(
    ctx: Ctx, integration: Integration, client, method: str, path: str, body=None, lock_device=None
):
    """One RMM call as the signed-in user: one forced token refresh on 401, the JSON answer on
    2xx. RMM 401/403/5xx raise RmmHttpError, network failures VendorError, and any other 4xx
    passes through with the RMM's message. `lock_device` takes that device's run lock just before
    the call; getting the token commits, which would release an earlier one."""
    raw = json.dumps(body).encode() if body is not None else None
    r = None
    for force in (False, True):
        token = _token(ctx, integration, force)
        if lock_device is not None:
            lock_device_runs(ctx.db, lock_device)
        try:
            r = client.request_as_user(token, method, f"/api/v1/{path}", [], raw)
        except httpx.HTTPError as exc:
            raise VendorError(f"RMM request failed: {type(exc).__name__}") from exc
        if r.status_code != 401:
            break
    if r.status_code in (401, 403) or not (
        200 <= r.status_code < 300 or 400 <= r.status_code < 500
    ):
        raise RmmHttpError(r.status_code, f"RMM returned HTTP {r.status_code} for {method} {path}")
    try:
        data = r.json() if r.content else None
    except ValueError as exc:
        raise VendorError("RMM returned an unreadable answer") from exc
    if r.status_code >= 300:
        message = data.get("error") if isinstance(data, dict) else None
        raise HTTPException(r.status_code, message if isinstance(message, str) else data)
    return data


def allowed_item(ctx: Ctx, catalog, content_id) -> dict:
    """The catalog item to run. A script action does whatever its text says with the agent's full
    rights, so running one takes the same permission as a full-access shell. A run names only the
    content id, so this must see the RMM's catalog: an unknown id is refused."""
    items = catalog.get("items") if isinstance(catalog, dict) else catalog
    item = next(
        (
            i
            for i in (items if isinstance(items, list) else [])
            if isinstance(i, dict) and i.get("content_id") == content_id
        ),
        None,
    )
    if item is None:
        raise HTTPException(422, "Unknown catalog item")
    # an item that does not say what it is counts as a script
    if item.get("capability", "script") == "script" and not has_permission(
        ctx.user.role, RMM_SHELL_SYSTEM
    ):
        audit.record_auth_event(
            "auth.denied",
            user_id=ctx.user.id,
            detail={"permission": RMM_SHELL_SYSTEM, "definition": content_id},
        )
        raise HTTPException(403, "Not permitted")
    return item


def start(
    ctx: Ctx, ticket_id: int, definition_content_id: str, params: dict, now: datetime
) -> TicketRmmRun:
    db = ctx.db
    ticket = repo.get_ticket(db, ctx.scope, ticket_id)
    if ticket is None:
        raise NotFound("Ticket not found")
    integration = _enabled_rmm(db)
    if integration is None:
        raise RmmNotConfigured
    source = None
    asset = ticket.asset if ticket.organization_id is not None else None
    if asset is not None and asset.source == "rmm":
        source = db.scalar(
            select(AssetSource)
            .where(
                AssetSource.asset_id == ticket.asset_id,
                AssetSource.integration_id == integration.id,
            )
            .order_by(AssetSource.id)
            .limit(1)
        )
    if source is None:
        raise Conflict("This ticket has no RMM device")
    device_id = source.external_id
    hostname = asset.name
    client = registry.build_adapter(integration)

    device = _as_user(ctx, integration, client, "GET", f"devices/{device_id}")
    agent = device.get("agent") if isinstance(device, dict) else None
    agent_id = agent.get("id") if isinstance(agent, dict) else None
    if not isinstance(agent_id, str) or not agent_id:
        raise Conflict("This RMM device has no agent")
    if isinstance(device.get("hostname"), str) and device["hostname"]:
        hostname = device["hostname"]

    catalog = _as_user(ctx, integration, client, "GET", "catalog")
    item = allowed_item(ctx, catalog, definition_content_id)
    title = str(item.get("title") or definition_content_id)

    answer = _as_user(
        ctx,
        integration,
        client,
        "POST",
        f"agents/{agent_id}/actions",
        {"definition_content_id": definition_content_id, "params": params},
        lock_device=device_id,
    )
    cmd_id = answer.get("cmd_id") if isinstance(answer, dict) else None
    if not isinstance(cmd_id, str) or not cmd_id:
        raise VendorError("RMM accepted the action but returned no cmd_id")

    row = TicketRmmRun(
        organization_id=ticket.organization_id,
        ticket_id=ticket.id,
        cmd_id=cmd_id,
        device_id=device_id,
        agent_id=agent_id,
        definition_content_id=definition_content_id,
        title=title,
        status="queued",
        started_by=ctx.user.id,
        created_at=now,
    )
    db.add(row)
    db.flush()
    audit.record(
        db,
        ctx.user,
        "rmm.ticket_run",
        row,
        after={"ticket_id": ticket.id, "cmd_id": cmd_id, "definition": definition_content_id},
        organization_id=ticket.organization_id,
    )
    ts.add_note(ctx, ticket.id, f"Started {title} on {hostname}", "internal")
    return row


def _when(value) -> datetime | None:
    try:
        when = datetime.fromisoformat(value) if isinstance(value, str) else None
    except ValueError:
        return None
    return when.replace(tzinfo=UTC) if when and when.tzinfo is None else when


def _log_time(ctx: Ctx, row: TicketRmmRun, ticket: Ticket, minutes: int, on: date) -> int | None:
    """One automation entry for the technician who started the run, built the way
    ticket_services.add_time builds one. None when there is no active work type or the week's
    timesheet is locked (submitted time is never changed behind the technician's back)."""
    work_type_id = ctx.db.scalar(
        select(WorkType.id).where(WorkType.archived_at.is_(None)).order_by(WorkType.id).limit(1)
    )
    if work_type_id is None:
        return None
    try:
        timesheets.assert_open(ctx, row.started_by, on)
    except Conflict:
        return None
    entry = TimeEntry(
        ticket_id=ticket.id,
        organization_id=ticket.organization_id,
        user_id=row.started_by,
        work_type_id=work_type_id,
        work_date=on,
        minutes_actual=minutes,
        minutes_billable=0,
        billable=False,
        entry_type="automation",
        note=f"RMM: {row.title}"[:2000],
        agreement_id=ts._agreement_on(ctx, ticket.organization_id, ticket.agreement_id, on),
    )
    ctx.db.add(entry)
    ctx.db.flush()
    audit.record(
        ctx.db,
        None,
        "time_entry.create",
        entry,
        after=audit.snapshot(entry),
        organization_id=entry.organization_id,
    )
    return entry.id


def finalize(db, row: TicketRmmRun, run: dict, now: datetime) -> bool:
    """Record a finished run once: status, reason, finished_at, automation time and a note.
    False (nothing changed) while the run is queued or when the row is already final."""
    status = run.get("status") if isinstance(run, dict) else None
    if row.status != "queued" or row.time_entry_id is not None or status not in FINAL:
        return False
    finished = _when(run.get("finished_at")) or now
    finished = max(finished, row.created_at)
    reason = run.get("reason")
    row.status = status
    row.reason = str(reason)[:2000] if reason else None
    row.finished_at = finished
    ctx = Ctx(db=db, user=None, scope=Scope.all())
    ticket = db.get(Ticket, row.ticket_id)
    # Rejected and expired runs never ran, so no time; time_entries caps at 1440.
    minutes = min(1440, max(1, math.ceil((finished - row.created_at).total_seconds() / 60)))
    if status not in ("rejected", "expired"):
        on = finished.astimezone(ts.calendar(ctx).tz).date()
        row.time_entry_id = _log_time(ctx, row, ticket, minutes, on)
    body = f"RMM action {row.title} {OUTCOME[status]}."
    if row.reason:
        body += f" Reason: {row.reason}"
    if row.time_entry_id is not None:
        body += f" Logged {minutes} min of automation time."
    ts.system_note(ctx, ticket, body)
    db.flush()
    return True


def refresh_ticket(db, ticket_id: int, now: datetime) -> None:
    """Finalize the ticket's runs still queued after 30 s from the RMM (app token)."""
    _refresh(
        db,
        now,
        select(TicketRmmRun)
        .where(TicketRmmRun.ticket_id == ticket_id, TicketRmmRun.created_at < now - REFRESH_AFTER)
        .order_by(TicketRmmRun.id),
    )


def refresh_due(db, now: datetime) -> int:
    """Worker: finalize runs whose webhook never came. The RMM sends none for a run that expired
    because the agent was offline, and a delivery can be lost. Returns how many were finalized."""
    return _refresh(
        db,
        now,
        select(TicketRmmRun)
        .where(
            TicketRmmRun.created_at < now - SWEEP_AFTER,
            TicketRmmRun.created_at > now - SWEEP_WITHIN,
        )
        .order_by(TicketRmmRun.id.desc())
        .limit(SWEEP_BATCH),
    )


def _refresh(db, now: datetime, stmt) -> int:
    """Finalize the queued runs `stmt` selects. A row another transaction holds (the webhook) is
    skipped; an RMM failure leaves the rest for next time."""
    rows = db.scalars(
        stmt.where(TicketRmmRun.status == "queued").with_for_update(skip_locked=True)
    ).all()
    if not rows:
        return 0
    integration = _enabled_rmm(db)
    if integration is None:
        return 0
    done = 0
    try:
        client = registry.build_adapter(integration)
        for row in rows:
            run = client.get_action_run(row.cmd_id)
            if run is not None:
                done += finalize(db, row, run, now)
    except VendorError:
        pass
    return done
