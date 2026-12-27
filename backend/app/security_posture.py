"""Security posture across clients, derived on read from data the PSA already holds. Nothing here
is stored, and no outside service is called.

A check that could not be measured is reported as None, never as zero problems: no RMM, an RMM that
has never finished a sync, alerts turned off, or a client with no device the check applies to."""

from datetime import date, datetime, timedelta

from sqlalchemy import select

from app import assets as asvc
from app import os_support, rmm_alerts
from app.billing import today
from app.deps import Ctx
from app.errors import Conflict, NotFound
from app.integrations import registry
from app.models import Asset, AssetSource, Integration, Organization, RmmAlert

SILENT_AFTER_DAYS = 14
STALE_AFTER_HOURS = 24
CHECKS = ("alerts", "os", "os_ending", "silent", "unmanaged", "warranty")
AGENT_KINDS = ("computer", "server")  # network gear is not expected to run our agent


def _now() -> datetime:
    return datetime.now().astimezone()


def _rmm(ctx: Ctx) -> list[Integration]:
    return list(
        ctx.db.scalars(
            select(Integration).where(
                Integration.kind.in_(registry.RMM_KINDS), Integration.enabled.is_(True)
            )
        )
    )


def _stale_before(rmm: list[Integration]) -> datetime:
    """RMM data last refreshed before this is too old: two missed syncs, and at least a day."""
    hours = [2 * float(i.config.get("sync_hours", 6)) for i in rmm]
    return _now() - timedelta(hours=max([STALE_AFTER_HOURS, *hours]))


def _rmm_status(rmm: list[Integration]) -> dict:
    """When the RMM data was last refreshed, and whether that is too long ago to trust."""
    synced = [i.last_sync_at for i in rmm if i.last_sync_at is not None]
    measured = bool(rmm) and len(synced) == len(rmm)
    alerting = [s for i in rmm if (s := rmm_alerts.settings(i))["alerts_enabled"] is True]
    return {
        "rmm_connected": bool(rmm),
        "rmm_measured": measured,
        "rmm_synced_at": min(synced) if measured else None,
        "rmm_stale": measured and min(synced) < _stale_before(rmm),
        "alerts_on": bool(alerting),
        "alert_min_severity": min(
            (s["alert_min_severity"] for s in alerting),
            key=rmm_alerts.SEVERITY_ORDER.__getitem__,
            default=None,
        ),
    }


def _last_checkin(source: AssetSource) -> datetime | None:
    value = source.data.get("last_seen")
    try:
        at = datetime.fromisoformat(value) if value else None
    except (TypeError, ValueError):
        return None
    return at if at is None or at.tzinfo else at.astimezone()


def _silent_since(sources: list[AssetSource]) -> datetime | None:
    """The last check-in of a device that had gone quiet when the RMM was last synced.

    Measured against the sync, not the clock, so an RMM sync that stops working does not make
    every device look silent; the page reports the stale sync instead."""
    seen = [(at, s.last_seen_at) for s in sources if (at := _last_checkin(s))]
    if not seen:
        return None
    last, synced = max(seen)
    return last if synced - last > timedelta(days=SILENT_AFTER_DAYS) else None


def _os(sources: list[AssetSource]) -> tuple[str | None, date | None]:
    """The OS the newest RMM record reports, and the last day Microsoft supports it."""
    if not sources:
        return None, None
    data = max(sources, key=lambda s: s.last_seen_at).data
    version = data.get("os_version")
    return version, os_support.support_ends(data.get("os_family"), version)


def _os_status(ends: date | None, on: date) -> str:
    if ends is None:
        return "unknown"
    if ends < on:
        return "ended"
    return "ending" if (ends - on).days <= os_support.ENDING_SOON_DAYS else "supported"


def _load(ctx: Ctx, organization_id: int | None) -> tuple[list[Organization], list[dict], dict]:
    orgs_q = (
        select(Organization)
        .where(Organization.status == "active", Organization.archived_at.is_(None))
        .order_by(Organization.name)
    )
    if organization_id is not None:
        if (
            not ctx.scope.allows(organization_id)
            or ctx.db.get(Organization, organization_id) is None
        ):
            raise NotFound("Organization not found")
        orgs_q = orgs_q.where(Organization.id == organization_id)
    orgs = list(ctx.db.scalars(ctx.scope.apply(orgs_q, Organization.id)))
    org_ids = [o.id for o in orgs]
    rmm = _rmm(ctx)
    rmm_ids = {i.id for i in rmm}
    alerting_ids = {i.id for i in rmm if rmm_alerts.settings(i)["alerts_enabled"] is True}
    status = _rmm_status(rmm)
    on = today(ctx)

    alerts: dict[int, list[RmmAlert]] = {}
    alerts_q = select(RmmAlert).where(
        RmmAlert.state == "open",
        RmmAlert.organization_id.in_(org_ids),
        RmmAlert.integration_id.in_(alerting_ids),
    )
    for a in ctx.db.scalars(ctx.scope.apply(alerts_q, RmmAlert.organization_id)):
        alerts.setdefault(a.asset_id, []).append(a)

    devices = []
    assets_q = select(Asset).where(Asset.retired_at.is_(None), Asset.organization_id.in_(org_ids))
    for a in ctx.db.scalars(ctx.scope.apply(assets_q, Asset.organization_id)):
        sources = [s for s in a.sources if s.integration_id in rmm_ids and not s.data.get("gone")]
        end, _ = asvc.effective(a, "warranty_end")
        os = _os(sources)
        devices.append(
            {
                "asset": a,
                "rmm_device_id": sources[0].external_id if sources else None,
                "managed": bool(sources),
                "unmanaged": status["rmm_measured"] and not sources and a.kind in AGENT_KINDS,
                "synced_at": max((s.last_seen_at for s in sources), default=None),
                "checked_in": any(_last_checkin(s) for s in sources),
                "silent_since": _silent_since(sources),
                "alerts": alerts.get(a.id, []),
                "os_version": os[0],
                "os_ends": os[1],
                "os": _os_status(os[1], on),
                "warranty_end": end,
                "warranty": asvc.warranty_status(end, on),
            }
        )
    return orgs, devices, {**status, "stale_before": _stale_before(rmm)}


def _counts(devices: list[dict], status: dict) -> dict:
    managed = [d for d in devices if d["managed"]]
    checked_in = sum(d["checked_in"] for d in managed)
    dated = sum(d["warranty"] != "unknown" for d in devices)

    def of(n: int, looked_at: int) -> int | None:
        """n problems, or None when there are devices but the check could look at none of them."""
        return n if looked_at or not devices else None

    os_known = sum(d["os"] != "unknown" for d in managed)
    rmm = status["rmm_measured"]
    return {
        "devices": len(devices),
        "managed": len(managed) if rmm else None,
        "alerts": of(sum(len(d["alerts"]) for d in managed), len(managed))
        if rmm and status["alerts_on"]
        else None,
        "os": of(sum(d["os"] == "ended" for d in managed), os_known) if rmm else None,
        "os_ending": of(sum(d["os"] == "ending" for d in managed), os_known) if rmm else None,
        "os_unknown": len(managed) - os_known if rmm else None,
        "silent": of(sum(d["silent_since"] is not None for d in managed), checked_in)
        if rmm
        else None,
        "silent_unknown": len(managed) - checked_in if rmm else None,
        "unmanaged": sum(d["unmanaged"] for d in devices) if rmm else None,
        "warranty": of(sum(d["warranty"] == "expired" for d in devices), dated),
        "warranty_unknown": len(devices) - dated,
    }


def _old_data(devices: list[dict], status: dict) -> bool:
    """This client's own RMM data is old although the RMM syncs (its part of the sync fails)."""
    synced = [d["synced_at"] for d in devices if d["synced_at"]]
    return status["rmm_measured"] and bool(synced) and max(synced) < status["stale_before"]


def overview(ctx: Ctx, organization_id: int | None = None) -> dict:
    """Problem counts for every active client, and in total."""
    orgs, devices, status = _load(ctx, organization_id)
    by_org: dict[int, list[dict]] = {o.id: [] for o in orgs}
    for d in devices:
        by_org[d["asset"].organization_id].append(d)
    return {
        **status,
        "silent_after_days": SILENT_AFTER_DAYS,
        "os_ending_days": os_support.ENDING_SOON_DAYS,
        "os_dates_reviewed_on": os_support.REVIEWED_ON,
        "os_dates_stale": os_support.table_is_stale(today(ctx)),
        "totals": _counts(devices, status),
        "clients": [
            {
                "organization_id": o.id,
                "organization_name": o.name,
                "rmm_stale": _old_data(by_org[o.id], status),
                **_counts(by_org[o.id], status),
            }
            for o in orgs
        ],
    }


def findings(ctx: Ctx, organization_id: int | None = None, check: str | None = None) -> list[dict]:
    """The devices behind the counts: one row per problem, grouped by check, oldest first."""
    if check is not None and check not in CHECKS:
        raise Conflict(f"check must be one of {', '.join(CHECKS)}")
    _, devices, status = _load(ctx, organization_id)
    rows = []
    for d in devices:
        a = d["asset"]

        def add(kind: str, a: Asset = a, d: dict = d, **kw) -> None:
            rows.append(
                {
                    "check": kind,
                    "organization_id": a.organization_id,
                    "organization_name": a.organization.name,
                    "asset_id": a.id,
                    "asset_name": a.name,
                    "asset_kind": a.kind,
                    "rmm_device_id": d["rmm_device_id"],
                    "severity": None,
                    "message": None,
                    "ticket_id": None,
                    "since": None,
                    "warranty_end": None,
                    "os_version": None,
                    "os_ends": None,
                    **kw,
                }
            )

        if status["rmm_measured"]:
            for al in d["alerts"] if d["managed"] else []:
                add(
                    "alerts",
                    severity=al.severity,
                    message=al.message,
                    ticket_id=al.ticket_id,
                    since=al.first_seen_at,
                )
            if d["os"] in ("ended", "ending"):
                add(
                    "os" if d["os"] == "ended" else "os_ending",
                    os_version=d["os_version"],
                    os_ends=d["os_ends"],
                )
            if d["silent_since"]:
                add("silent", since=d["silent_since"])
            if d["unmanaged"]:
                add("unmanaged", since=a.first_seen_at)
        if d["warranty"] == "expired":
            add("warranty", warranty_end=d["warranty_end"])
    if check:
        rows = [r for r in rows if r["check"] == check]

    def age(r: dict) -> float:
        if r["since"]:
            return r["since"].timestamp()
        return (r["warranty_end"] or r["os_ends"]).toordinal()

    rows.sort(
        key=lambda r: (CHECKS.index(r["check"]), age(r), r["organization_name"], r["asset_name"])
    )
    return rows
