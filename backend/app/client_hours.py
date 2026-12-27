"""Business hours per client, for SLA clocks. A client without its own uses the company hours.

Rows are versioned, never edited: a ticket points at the row its clock started on, so a change
applies to new tickets only and never moves a running clock or a final result.
"""

from zoneinfo import ZoneInfoNotFoundError

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app import audit
from app import repositories as repo
from app.deps import Ctx
from app.errors import Conflict, NotFound
from app.models import ClientBusinessHours, Ticket
from app.sla import Calendar

FIELDS = (
    "timezone",
    "business_days",
    "business_start_minute",
    "business_end_minute",
    "observe_holidays",
)


class Calendars:
    """The SLA calendar of each ticket. Make one per request or scan: it reads everything once."""

    def __init__(self, ctx: Ctx) -> None:
        self._db = ctx.db
        self._holidays = repo.holiday_exceptions(ctx.db)
        self.company = Calendar.from_settings(repo.get_settings_row(ctx.db), self._holidays)
        self._own: dict[int, Calendar] | None = None

    def of(self, hours_id: int | None) -> Calendar:
        if hours_id is None:
            return self.company
        if self._own is None:
            self._own = {
                h.id: Calendar.from_settings(h, self._holidays if h.observe_holidays else None)
                for h in self._db.scalars(select(ClientBusinessHours))
            }
        return self._own[hours_id]

    def for_ticket(self, ticket: Ticket) -> Calendar:
        return self.of(ticket.business_hours_id)


def current(ctx: Ctx, org_id: int | None, *, lock: bool = False) -> ClientBusinessHours | None:
    if org_id is None:
        return None
    stmt = select(ClientBusinessHours).where(
        ClientBusinessHours.organization_id == org_id, ClientBusinessHours.ended_at.is_(None)
    )
    return ctx.db.scalar(stmt.with_for_update() if lock else stmt)


def current_id(ctx: Ctx, org_id: int | None) -> int | None:
    row = current(ctx, org_id)
    return row.id if row else None


def _check_org(ctx: Ctx, org_id: int) -> None:
    if repo.get_organization(ctx.db, ctx.scope, org_id) is None:
        raise NotFound("Organization not found")


def _end(ctx: Ctx, row: ClientBusinessHours) -> None:
    row.ended_at, row.ended_by = func.now(), ctx.user.id
    ctx.db.flush()
    ctx.db.refresh(row)


def set_hours(ctx: Ctx, org_id: int, data: dict) -> ClientBusinessHours:
    _check_org(ctx, org_id)
    data = {**data, "business_days": sorted(set(data["business_days"]))}
    new = ClientBusinessHours(organization_id=org_id, created_by=ctx.user.id, **data)
    try:
        Calendar.from_settings(new).validate()
    except (ZoneInfoNotFoundError, ValueError, OSError) as exc:
        raise Conflict(f"Invalid business hours: {exc}") from exc
    live = current(ctx, org_id, lock=True)
    if live and all(getattr(live, f) == data[f] for f in FIELDS):
        return live
    before = audit.snapshot(live) if live else None
    if live:
        _end(ctx, live)
    ctx.db.add(new)
    try:
        ctx.db.flush()
    except IntegrityError as exc:
        ctx.db.rollback()
        raise Conflict("Someone else just changed these hours. Reload the page.") from exc
    audit.record(
        ctx.db,
        ctx.user,
        "business_hours.set",
        new,
        organization_id=org_id,
        before=before,
        after=audit.snapshot(new),
    )
    return new


def clear_hours(ctx: Ctx, org_id: int) -> None:
    """Back to the company hours, for new tickets."""
    _check_org(ctx, org_id)
    live = current(ctx, org_id, lock=True)
    if live is None:
        return
    before = audit.snapshot(live)
    _end(ctx, live)
    audit.record(
        ctx.db,
        ctx.user,
        "business_hours.cleared",
        live,
        organization_id=org_id,
        before=before,
        after=audit.snapshot(live),
    )
