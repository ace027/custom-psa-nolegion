"""What the security posture keeps: accepted risks, and one row of counts per client and day."""

from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError

from app import audit
from app import security_posture as posture
from app.billing import today
from app.deps import Ctx
from app.errors import Conflict, NotFound
from app.models import Asset, Organization, RiskAcceptance, SecuritySnapshot

MAX_ACCEPT_DAYS = 366  # every accepted risk is looked at again at least yearly


def accept(ctx: Ctx, asset_id: int, check: str, reason: str, expires_on: date) -> dict:
    """Accept one problem a device has now. Accepting it again replaces the reason and the date."""
    on = today(ctx)
    asset = ctx.db.get(Asset, asset_id)
    if asset is None or not ctx.scope.allows(asset.organization_id):
        raise NotFound("Device not found")
    if check not in posture.ACCEPTABLE:
        raise Conflict(f"check must be one of {', '.join(posture.ACCEPTABLE)}")
    if not on <= expires_on <= on + timedelta(days=MAX_ACCEPT_DAYS):
        raise Conflict("The end date must be between today and one year from now")
    rows = posture.findings(ctx, asset.organization_id, check)
    if not any(r["asset_id"] == asset.id for r in rows):
        raise Conflict("This device does not have that problem now")
    live = ctx.db.scalar(
        select(RiskAcceptance)
        .where(
            RiskAcceptance.asset_id == asset.id,
            RiskAcceptance.check_key == check,
            RiskAcceptance.ended_at.is_(None),
        )
        .with_for_update()
    )
    before = audit.snapshot(live) if live else None
    if live:
        _end(ctx, live)
    row = RiskAcceptance(
        organization_id=asset.organization_id,
        asset_id=asset.id,
        check_key=check,
        reason=reason,
        expires_on=expires_on,
        created_by=ctx.user.id,
    )
    ctx.db.add(row)
    try:
        ctx.db.flush()
    except IntegrityError as exc:
        ctx.db.rollback()
        raise Conflict("Someone else just accepted this risk. Reload the page.") from exc
    audit.record(
        ctx.db,
        ctx.user,
        "risk.accepted",
        row,
        organization_id=row.organization_id,
        before=before,
        after=audit.snapshot(row),
    )
    return posture.acceptance_out(row)


def _end(ctx: Ctx, row: RiskAcceptance) -> None:
    row.ended_at = posture._now()
    row.ended_by = ctx.user.id
    ctx.db.flush()


def withdraw(ctx: Ctx, acceptance_id: int) -> None:
    """Count the problem again. The record stays, with who ended it and when."""
    row = ctx.db.get(RiskAcceptance, acceptance_id, with_for_update=True)
    if row is None or not ctx.scope.allows(row.organization_id):
        raise NotFound("Accepted risk not found")
    if row.ended_at is not None:
        raise Conflict("This accepted risk has already ended")
    before = audit.snapshot(row)
    _end(ctx, row)
    audit.record(
        ctx.db,
        ctx.user,
        "risk.withdrawn",
        row,
        organization_id=row.organization_id,
        before=before,
        after=audit.snapshot(row),
    )


def record_day(ctx: Ctx) -> int:
    """Save today's counts for every active client; a later run on the same day replaces them.

    Counts from an RMM sync that is out of date are saved as not measured, so old data never shows
    up as a new day."""
    data = posture.overview(ctx)
    on = today(ctx)
    for c in data["clients"]:
        counts = {k: c[k] for k in posture.COUNT_KEYS}
        if data["rmm_stale"] or c["rmm_stale"]:
            counts |= dict.fromkeys(posture.RMM_KEYS)
            counts["accepted"] = {
                k: n for k, n in c["accepted"].items() if k not in posture.RMM_KEYS
            }
        stmt = insert(SecuritySnapshot).values(
            organization_id=c["organization_id"], day=on, counts=counts
        )
        ctx.db.execute(
            stmt.on_conflict_do_update(
                constraint="uq_security_snapshots_org_day",
                set_={"counts": stmt.excluded.counts, "updated_at": posture._now()},
            )
        )
    return len(data["clients"])


def history(ctx: Ctx, organization_id: int, days: int) -> list[dict]:
    """One client's saved counts, oldest first. Days nothing was saved for are left out, and a
    check that did not exist yet on a day reads as not measured."""
    if not ctx.scope.allows(organization_id) or ctx.db.get(Organization, organization_id) is None:
        raise NotFound("Organization not found")
    rows = ctx.db.scalars(
        select(SecuritySnapshot)
        .where(
            SecuritySnapshot.organization_id == organization_id,
            SecuritySnapshot.day >= today(ctx) - timedelta(days=days),
        )
        .order_by(SecuritySnapshot.day)
    )
    return [{"day": r.day, **{k: r.counts.get(k) for k in posture.COUNT_KEYS}} for r in rows]
