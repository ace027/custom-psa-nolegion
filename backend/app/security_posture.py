"""Security posture across clients, derived on read from data the PSA already holds. No outside
service is called. Accepted risks and the daily history are kept by security_records.

A check that could not be measured is reported as None, never as zero problems: no RMM, an RMM that
has never finished a sync, alerts turned off, or a client with no device the check applies to.

An accepted risk is not a pass: its problem leaves the count but is reported beside it."""

from datetime import date, datetime, timedelta

from sqlalchemy import select

from app import assets as asvc
from app import known_weaknesses, os_support, rmm_alerts, security_score, software_rules
from app import security_settings as settings
from app.billing import today
from app.deps import Ctx
from app.errors import Conflict, NotFound
from app.integrations import registry
from app.models import (
    Asset,
    AssetSource,
    Integration,
    KnownWeakness,
    Organization,
    RiskAcceptance,
    RmmAlert,
    SecurityTicket,
    Ticket,
)

SILENT_AFTER_DAYS = 14
STALE_AFTER_HOURS = 24
CHECKS = ("alerts", "os", "os_ending", "silent", "unmanaged", "warranty", *settings.SETTINGS)
# Alerts are left out: they come and go, and are closed in the RMM or on their ticket. Programs too:
# accepting one weakness would also hide every weakness found on that device later.
ACCEPTABLE = tuple(c for c in CHECKS if c not in ("alerts", "software"))
# The counts that come from the RMM, and everything _counts returns.
RMM_KEYS = (
    "managed",
    "alerts",
    "os",
    "os_ending",
    "os_unknown",
    "silent",
    "silent_unknown",
    "unmanaged",
    *settings.SETTINGS,
    "settings_unknown",
    "score",
    "coverage",
)
COUNT_KEYS = ("devices", *RMM_KEYS, "warranty", "warranty_unknown", "accepted")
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


def _settings(sources: list[AssetSource]) -> dict[str, settings.Result]:
    """How each security setting looks in the newest RMM record; empty without our agent."""
    if not sources:
        return {}
    newest = max(sources, key=lambda s: s.last_seen_at)
    return settings.judge(newest.data, newest.last_seen_at)


def _os_status(ends: date | None, on: date) -> str:
    if ends is None:
        return "unknown"
    if ends < on:
        return "ended"
    return "ending" if (ends - on).days <= os_support.ENDING_SOON_DAYS else "supported"


def _problems(d: dict, rmm: bool) -> list[str]:
    """The checks this device fails, except alerts, which are counted one by one."""
    failed = {
        "os": rmm and d["os"] == "ended",
        "os_ending": rmm and d["os"] == "ending",
        "silent": rmm and d["silent_since"] is not None,
        "unmanaged": d["unmanaged"],
        "warranty": d["warranty"] == "expired",
    }
    failed |= {k: status == settings.BAD for k, (status, _) in d["settings"].items()}
    return [k for k, v in failed.items() if v]


def acceptance_out(r: RiskAcceptance) -> dict:
    return {
        "id": r.id,
        "reason": r.reason,
        "expires_on": r.expires_on,
        "accepted_by": r.author.display_name,
        "accepted_at": r.created_at,
    }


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

    accepted: dict[int, dict[str, RiskAcceptance]] = {}
    accepted_q = select(RiskAcceptance).where(
        RiskAcceptance.ended_at.is_(None),
        RiskAcceptance.expires_on >= on,
        RiskAcceptance.organization_id.in_(org_ids),
    )
    for r in ctx.db.scalars(ctx.scope.apply(accepted_q, RiskAcceptance.organization_id)):
        accepted.setdefault(r.asset_id, {})[r.check_key] = r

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
                "settings": _settings(sources) if status["rmm_measured"] else {},
                "warranty_end": end,
                "warranty": asvc.warranty_status(end, on),
                "accepted": accepted.get(a.id, {}),
            }
        )
        devices[-1]["problems"] = _problems(devices[-1], status["rmm_measured"])
    return orgs, devices, {**status, "stale_before": _stale_before(rmm)}


def _scored(d: dict) -> dict[str, str]:
    """What the score reads of one device. Without our agent nothing is known, which costs
    coverage."""
    out = {k: status for k, (status, _) in d["settings"].items()}
    if d["os"] != "unknown":
        out["os"] = settings.BAD if d["os"] == "ended" else settings.OK
    return out


def _counts(devices: list[dict], status: dict) -> dict:
    managed = [d for d in devices if d["managed"]]
    checked_in = sum(d["checked_in"] for d in managed)
    dated = sum(d["warranty"] != "unknown" for d in devices)

    def of(n: int, looked_at: int) -> int | None:
        """n problems, or None when there are devices but the check could look at none of them."""
        return n if looked_at or not devices else None

    def failing(check: str, accepted: bool = False) -> int:
        return sum(check in d["problems"] and (check in d["accepted"]) is accepted for d in devices)

    os_known = sum(d["os"] != "unknown" for d in managed)
    rmm = status["rmm_measured"]
    unread = {
        k: sum(d["settings"][k][0] == settings.UNKNOWN for d in managed) if rmm else 0
        for k in settings.SETTINGS
    }
    return {
        "devices": len(devices),
        "managed": len(managed) if rmm else None,
        "alerts": of(sum(len(d["alerts"]) for d in managed), len(managed))
        if rmm and status["alerts_on"]
        else None,
        "os": of(failing("os"), os_known) if rmm else None,
        "os_ending": of(failing("os_ending"), os_known) if rmm else None,
        "os_unknown": len(managed) - os_known if rmm else None,
        "silent": of(failing("silent"), checked_in) if rmm else None,
        "silent_unknown": len(managed) - checked_in if rmm else None,
        "unmanaged": failing("unmanaged") if rmm else None,
        **{k: of(failing(k), len(managed) - unread[k]) if rmm else None for k in settings.SETTINGS},
        "settings_unknown": {k: n for k, n in unread.items() if n} if rmm else None,
        **(
            security_score.score(
                [_scored(d) for d in devices if d["managed"] or d["asset"].kind in AGENT_KINDS]
            )
            if rmm
            else {"score": None, "coverage": None}
        ),
        "warranty": of(failing("warranty"), dated),
        "warranty_unknown": len(devices) - dated,
        "accepted": {k: n for k in ACCEPTABLE if (n := failing(k, accepted=True))},
    }


def _old_data(devices: list[dict], status: dict) -> bool:
    """This client's own RMM data is old although the RMM syncs (its part of the sync fails)."""
    synced = [d["synced_at"] for d in devices if d["synced_at"]]
    return status["rmm_measured"] and bool(synced) and max(synced) < status["stale_before"]


def _rule_status(ctx: Ctx) -> dict:
    """How much of the public list our rules have dealt with. None as the date: never downloaded."""
    k = KnownWeakness
    listed = ctx.db.execute(select(k.cve_id, k.vendor, k.product)).all()
    used, done = software_rules.active()
    waiting = [r for r in listed if r.cve_id not in done and not software_rules.is_no_program(*r)]
    copied = known_weaknesses.fetched_at(ctx.db)
    return {
        "rules": len(used),
        "listed": len(listed),
        "not_looked_at": len(waiting),
        "list_copied_at": copied,
        "list_stale": copied is not None and _now() - copied > known_weaknesses.STALE_AFTER,
    }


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
        "score_weights": security_score.WEIGHTS,
        "score_min_coverage": security_score.MIN_COVERAGE,
        "software_rules": _rule_status(ctx),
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


def unmeasured(ctx: Ctx, check: str, organization_id: int | None = None) -> list[dict]:
    """The devices with our agent whose setting is not known, each with the reason."""
    if check not in settings.SETTINGS:
        raise Conflict(f"check must be one of {', '.join(settings.SETTINGS)}")
    _, devices, _ = _load(ctx, organization_id)
    rows = [
        {
            "organization_id": d["asset"].organization_id,
            "organization_name": d["asset"].organization.name,
            "asset_id": d["asset"].id,
            "asset_name": d["asset"].name,
            "rmm_device_id": d["rmm_device_id"],
            "reason": d["settings"][check][1],
        }
        for d in devices
        if d["settings"] and d["settings"][check][0] == settings.UNKNOWN
    ]
    return sorted(rows, key=lambda r: (r["organization_name"], r["asset_name"]))


def _open_tickets(ctx: Ctx, organization_id: int | None) -> dict[tuple[int, str], int]:
    """The ticket staff made for a device's problem and that is still open, by device and check."""
    q = (
        select(SecurityTicket)
        .join(Ticket, Ticket.id == SecurityTicket.ticket_id)
        .where(Ticket.status.not_in(rmm_alerts.DONE))
    )
    if organization_id is not None:
        q = q.where(SecurityTicket.organization_id == organization_id)
    rows = ctx.db.scalars(ctx.scope.apply(q, SecurityTicket.organization_id))
    return {(r.asset_id, r.check_key): r.ticket_id for r in rows}


def findings(ctx: Ctx, organization_id: int | None = None, check: str | None = None) -> list[dict]:
    """The devices behind the counts: one row per problem, grouped by check, oldest
    first. Accepted risks are listed last."""
    if check is not None and check not in CHECKS:
        raise Conflict(f"check must be one of {', '.join(CHECKS)}")
    _, devices, status = _load(ctx, organization_id)
    tickets = _open_tickets(ctx, organization_id)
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
                    "ticket_id": tickets.get((a.id, kind)),
                    "since": None,
                    "warranty_end": None,
                    "os_version": None,
                    "os_ends": None,
                    "accepted": acceptance_out(d["accepted"][kind])
                    if kind in d["accepted"]
                    else None,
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
        for kind in d["problems"]:
            if kind in ("os", "os_ending"):
                add(kind, os_version=d["os_version"], os_ends=d["os_ends"])
            elif kind == "silent":
                add(kind, since=d["silent_since"])
            elif kind == "unmanaged":
                add(kind, since=a.first_seen_at)
            elif kind in settings.SETTINGS:
                add(kind, message=d["settings"][kind][1])
            else:
                add(kind, warranty_end=d["warranty_end"])
    if check:
        rows = [r for r in rows if r["check"] == check]

    def age(r: dict) -> float:
        if r["since"]:
            return r["since"].timestamp()
        ends = r["warranty_end"] or r["os_ends"]
        return ends.toordinal() if ends else 0

    rows.sort(
        key=lambda r: (
            r["accepted"] is not None,
            CHECKS.index(r["check"]),
            age(r),
            r["organization_name"],
            r["asset_name"],
        )
    )
    return rows
