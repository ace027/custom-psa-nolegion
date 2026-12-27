"""One client's security summary in the client's words, for the portal and the report.

It holds counts and never a device's name: a list of weak devices is the most damaging thing to
leak. It always says what was not measured, so "no problems" never reads as "all is well"."""

import logging
from datetime import UTC, date, datetime

from sqlalchemy import select

from app import audit, os_support, security_score
from app import repositories as repo
from app import security_posture as posture
from app import security_settings as settings
from app.billing import today
from app.deps import Ctx
from app.errors import NotFound
from app.models import Organization, SecurityReport
from app.security_report_pdf import render_security_report

log = logging.getLogger("psa.security")

LABELS = {
    "os": "Windows version that Microsoft no longer supports",
    "os_ending": f"Windows support ends within {os_support.ENDING_SOON_DAYS} days",
    "updates": "Missing Windows security updates",
    "software": "Program with a known weakness",
    "antivirus": "Antivirus off or out of date",
    "encryption": "Drive not protected by BitLocker",
    "firewall": "Firewall off",
    "administrators": f"More than {settings.MANY_ADMINS} administrator accounts",
    "remote_desktop": "Remote Desktop open before sign-in",
    "smb1": "Outdated file sharing on (SMB 1)",
    "uac": "User Account Control off",
    "secure_boot": "Secure Boot off",
    "tpm": "No working security chip (TPM)",
    "silent": f"No contact for over {posture.SILENT_AFTER_DAYS} days",
    "unmanaged": "Not monitored by us",
    "warranty": "Warranty ended",
}
NOT_MEASURED = (
    "Weaknesses in most programs: we check a limited list of known ones",
    "Network equipment and firewalls",
    "Services that can be reached from the internet",
    "Microsoft 365 settings",
    "Leaked passwords",
    "Security settings of Mac and Linux devices",
    "Backups",
    "Open monitoring alerts",
)


def _row(check: str, c: dict) -> dict:
    """How many devices have the problem, and how many could not be checked for it."""
    accepted = c["accepted"].get(check, 0)
    row = {"check": check, "label": LABELS[check], "accepted": accepted, "not_measured": None}
    row["problems"] = c[check]
    if not c["devices"]:  # zero of nothing would read as "all clear"
        row["problems"] = None
    if row["problems"] is None:
        return row
    # The agent answers these, so computers and servers without it were not checked.
    without_agent = (c["unmanaged"] or 0) + c["accepted"].get("unmanaged", 0)
    if check == "warranty":
        row["not_measured"] = c["warranty_unknown"]
    elif check == "unmanaged":
        row["not_measured"] = 0
    elif check == "silent":
        row["not_measured"] = c["silent_unknown"] + without_agent
    elif check in ("os", "os_ending"):
        row["not_measured"] = c["os_unknown"] + without_agent
    else:
        row["not_measured"] = c["settings_unknown"].get(check, 0) + without_agent
    return row


def summary(ctx: Ctx, organization_id: int) -> dict:
    data = posture.overview(ctx, organization_id)
    if not data["clients"]:  # an inactive client
        raise NotFound("Organization not found")
    c = data["clients"][0]
    return {
        "as_of": data["rmm_synced_at"],
        "out_of_date": data["rmm_stale"] or c["rmm_stale"],
        "devices": c["devices"],
        "score": c["score"],
        "coverage": c["coverage"],
        "min_coverage": security_score.MIN_COVERAGE,
        "checks": [_row(k, c) for k in LABELS],
        "not_measured": list(NOT_MEASURED),
    }


def make(ctx: Ctx, organization_id: int, quarter: date | None = None) -> SecurityReport:
    """Keep today's summary as a PDF. What a client was told does not change when a check or the
    layout does, so the file itself is stored."""
    snap = summary(ctx, organization_id)
    return _keep(ctx, ctx.db.get(Organization, organization_id), snap, quarter)


def _keep(ctx: Ctx, org: Organization, snap: dict, quarter: date | None) -> SecurityReport:
    before = ctx.db.scalar(
        select(SecurityReport)
        .where(SecurityReport.organization_id == org.id)
        .order_by(SecurityReport.id.desc())
        .limit(1)
    )
    old = {c["check"]: c["problems"] for c in before.snapshot["checks"]} if before else {}
    made_at = datetime.now(UTC)
    snap = {
        **snap,
        "as_of": snap["as_of"].isoformat() if snap["as_of"] else None,
        "client_name": org.name,
        "made_at": made_at.isoformat(),
        "before_made_at": before.snapshot["made_at"] if before else None,
        "checks": [{**c, "problems_before": old.get(c["check"])} for c in snap["checks"]],
    }
    row = SecurityReport(
        organization_id=org.id,
        quarter=quarter,
        snapshot=snap,
        document=render_security_report(snap, repo.get_settings_row(ctx.db)),
        created_by=ctx.user.id if ctx.user else None,
        created_at=made_at,
    )
    ctx.db.add(row)
    ctx.db.flush()
    audit.record(
        ctx.db,
        ctx.user,
        "security_report.created",
        row,
        organization_id=org.id,
        detail={"quarter": quarter.isoformat() if quarter else None},
    )
    return row


def make_quarterly(ctx: Ctx) -> int:
    """One report per quarter for every client whose security page is published. While the RMM data
    is old or was never measured nothing is made, and the next run tries again."""
    on = today(ctx)
    quarter = date(on.year, on.month - (on.month - 1) % 3, 1)
    done = select(SecurityReport.organization_id).where(SecurityReport.quarter == quarter)
    waiting = ctx.db.scalars(
        select(Organization)
        .where(
            Organization.security_published.is_(True),
            Organization.status == "active",
            Organization.archived_at.is_(None),
            Organization.id.not_in(done),
        )
        .order_by(Organization.id)
    )
    made = 0
    for org in list(waiting):
        try:
            with ctx.db.begin_nested():
                snap = summary(ctx, org.id)
                if snap["as_of"] is None or snap["out_of_date"] or not snap["devices"]:
                    continue
                _keep(ctx, org, snap, quarter)
                made += 1
        except Exception:  # noqa: BLE001 - one client's report must not stop the others
            log.exception("the quarterly security report of client %s failed", org.id)
    return made


def reports(ctx: Ctx, organization_id: int) -> list[SecurityReport]:
    if not ctx.scope.allows(organization_id) or ctx.db.get(Organization, organization_id) is None:
        raise NotFound("Organization not found")
    return list(
        ctx.db.scalars(
            select(SecurityReport)
            .where(SecurityReport.organization_id == organization_id)
            .order_by(SecurityReport.id.desc())
        )
    )


def report(ctx: Ctx, report_id: int) -> SecurityReport:
    row = ctx.db.get(SecurityReport, report_id)
    if row is None or not ctx.scope.allows(row.organization_id):
        raise NotFound("Report not found")
    return row


def filename(row: SecurityReport) -> str:
    return f"Security-report-{row.created_at:%Y-%m-%d}.pdf"
