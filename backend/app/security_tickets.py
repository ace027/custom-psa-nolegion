"""Tickets made from security findings, at most one open ticket per finding.

Staff choose which findings get a ticket, so a first sync of a new client does not make hundreds.
When a new measurement shows that the problem is gone, the ticket gets a note, and it is resolved
if nobody has worked on it. "Not measured" is never taken as gone.
"""

import logging

from sqlalchemy import select

from app import audit, rmm_alerts, ticket_links
from app import security_posture as posture
from app import security_settings as settings
from app import ticket_services as tsvc
from app.deps import Ctx
from app.errors import Conflict, NotFound
from app.models import Asset, SecurityTicket, Ticket
from app.security_report import LABELS

log = logging.getLogger("psa.security")

CHECKS = tuple(c for c in posture.CHECKS if c != "alerts")  # alerts make their own tickets


def _detail(f: dict) -> str | None:
    """What the finding says about the device, in words."""
    if f["os_version"]:
        ends = f"{f['os_ends']:%Y-%m-%d}"
        return f"{f['os_version']}, support ends or ended on {ends}"
    if f["warranty_end"]:
        return f"Warranty ended on {f['warranty_end']:%Y-%m-%d}"
    if f["since"]:
        return f"Since {f['since']:%Y-%m-%d}"
    return f["message"]


def make(ctx: Ctx, asset_id: int, check: str) -> dict:
    """Make a ticket for one problem a device has now."""
    asset = ctx.db.get(Asset, asset_id)
    if asset is None or not ctx.scope.allows(asset.organization_id):
        raise NotFound("Device not found")
    if check not in CHECKS:
        raise Conflict(f"check must be one of {', '.join(CHECKS)}")
    # Two people who click at the same time take turns
    ctx.db.execute(select(Asset.id).where(Asset.id == asset.id).with_for_update())
    rows = posture.findings(ctx, asset.organization_id, check)
    found = next((r for r in rows if r["asset_id"] == asset.id), None)
    if found is None:
        raise Conflict("This device does not have that problem now")
    if found["accepted"]:
        raise Conflict("This problem is an accepted risk. Stop accepting it first.")
    if found["ticket_id"]:
        raise Conflict("This problem already has an open ticket. Reload the page.")
    lines = [f"Problem: {LABELS[check]}", f"Device: {asset.name}"]
    if detail := _detail(found):
        lines.append(f"Detail: {detail}")
    ticket = tsvc.create_ticket(
        ctx,
        {
            "organization_id": asset.organization_id,
            "subject": f"[Security] {asset.name}: {LABELS[check]}"[:200],
            "description": "\n".join(lines),
        },
        source="security",
    )
    ticket.asset_id = asset.id
    before = ctx.db.scalar(
        select(Ticket)
        .join(SecurityTicket, SecurityTicket.ticket_id == Ticket.id)
        .where(SecurityTicket.asset_id == asset.id, SecurityTicket.check_key == check)
        .order_by(SecurityTicket.id.desc())
        .limit(1)
    )
    row = SecurityTicket(
        organization_id=asset.organization_id,
        asset_id=asset.id,
        check_key=check,
        ticket_id=ticket.id,
    )
    ctx.db.add(row)
    ctx.db.flush()
    if before is not None:
        ticket_links.link_related(ctx, asset.organization_id, ticket, before)
    audit.record(
        ctx.db,
        ctx.user,
        "security.ticket_created",
        row,
        organization_id=row.organization_id,
        after=audit.snapshot(row),
    )
    return {"ticket_id": ticket.id, "ticket_number": ticket.number}


def _gone(d: dict, check: str, status: dict) -> bool:
    """A measurement shows that the device no longer has the problem."""
    if check == "warranty":
        return d["warranty"] not in ("expired", "unknown")
    # The RMM's data must be there and new
    if not status["rmm_measured"] or status["rmm_stale"]:
        return False
    if not d["managed"] or d["synced_at"] < status["stale_before"]:
        return False
    if check == "unmanaged":
        return True
    if check == "silent":
        return d["checked_in"] and d["silent_since"] is None
    if check == "os":
        return d["os"] in ("supported", "ending")
    if check == "os_ending":
        return d["os"] == "supported"
    return d["settings"].get(check, (settings.UNKNOWN,))[0] == settings.OK


def _clear(ctx: Ctx, row: SecurityTicket, ticket: Ticket) -> None:
    row.cleared_at = posture._now()
    resolve = rmm_alerts.untouched(ctx, ticket)
    tsvc.system_note(
        ctx,
        ticket,
        "The latest measurement no longer shows this problem; "
        + (
            "resolved automatically."
            if resolve
            else "someone has worked on this ticket, so it was left open."
        ),
    )
    if resolve:
        tsvc.resolve_by_system(ctx, ticket)
    audit.record(
        ctx.db,
        None,
        "security.ticket_cleared",
        row,
        organization_id=row.organization_id,
        detail={"ticket_id": ticket.id, "resolved": resolve},
    )


def follow_up(ctx: Ctx) -> int:
    """Close the loop on tickets whose problem is gone, once per ticket."""
    waiting = ctx.db.execute(
        select(SecurityTicket, Ticket)
        .join(Ticket, Ticket.id == SecurityTicket.ticket_id)
        .where(SecurityTicket.cleared_at.is_(None), Ticket.status.not_in(rmm_alerts.DONE))
        .order_by(SecurityTicket.id)
    ).all()
    if not waiting:
        return 0
    _, devices, status = posture._load(ctx, None)
    by_asset = {d["asset"].id: d for d in devices}
    done = 0
    for row, ticket in waiting:
        d = by_asset.get(row.asset_id)
        if d is None or not _gone(d, row.check_key, status):
            continue
        try:
            with ctx.db.begin_nested():
                _clear(ctx, row, ticket)
            done += 1
        except Exception:  # noqa: BLE001 - one ticket must not stop the others
            log.exception("security ticket %s could not be updated", row.ticket_id)
    return done
