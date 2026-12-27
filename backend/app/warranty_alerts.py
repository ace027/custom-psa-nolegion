"""Warranty-expiry emails to staff. Off until settings.warranty_alert_email is set; never sent to
clients.

Each device is listed once per lead time (settings.warranty_alert_days) and warranty end date, so
an extended warranty is announced again before its new end. Everything that came due since the
last run goes into one email. Nothing is recorded while no mailbox is configured, so a device is
never marked as announced without an email."""

from datetime import date

from sqlalchemy import select

from app import assets
from app import repositories as repo
from app.config import get_settings
from app.deps import Ctx
from app.models import EmailMessage, WarrantyAlert

LISTED = 50  # devices named in one email; the rest are counted, with a link to the report


def _line(value: str | None) -> str:
    return " ".join((value or "").split())[:200]


def _compose(rows: list[dict], on: date) -> tuple[str, str]:
    n = len(rows)
    many = n > 1
    lines = [f"{'These warranties end' if many else 'This warranty ends'} soon:", ""]
    for r in rows[:LISTED]:
        left = (r["warranty_end"] - on).days
        when = {0: "today", 1: "in 1 day"}.get(left, f"in {left} days")
        model = _line(" ".join(filter(None, (r["manufacturer"], r["model"]))))
        lines.append(
            f"- {_line(r['organization_name'])}: {_line(r['name'])}"
            + (f" ({model})" if model else "")
            + f", ends {r['warranty_end'].isoformat()} ({when})"
        )
    if n > LISTED:
        lines.append(f"- and {n - LISTED} more")
    url = f"{get_settings().public_url.rstrip('/')}/reports/warranty"
    lines += ["", f"Open the warranty report: {url}"]
    lines += ["", "This was sent to the address set under Settings, Mail and calendar."]
    return f"PSA: {n} {'warranties' if many else 'warranty'} ending soon", "\n".join(lines)


def scan(ctx: Ctx, on: date) -> int:
    """Queue one email for the devices that newly reached a lead time. -> devices announced."""
    settings = repo.get_settings_row(ctx.db)
    leads = sorted(set(settings.warranty_alert_days or []))
    if not settings.warranty_alert_email or not leads:
        return 0
    if repo.get_mailbox_status(ctx.db).mailbox is None:
        return 0
    done = {
        tuple(r)
        for r in ctx.db.execute(
            select(WarrantyAlert.asset_id, WarrantyAlert.warranty_end, WarrantyAlert.lead_days)
        )
    }
    due = []
    for r in assets.warranty_report(ctx, within_days=leads[-1])["rows"]:
        left = (r["warranty_end"] - on).days
        if left < 0:
            continue
        # Only the closest lead time reached counts, so a device first seen (or a longer lead time
        # added) late is announced once, not once per lead time.
        lead = next((n for n in leads if left <= n), None)
        if lead is not None and (r["id"], r["warranty_end"], lead) not in done:
            due.append((r, lead))
    if not due:
        return 0
    subject, body = _compose([r for r, _ in due], on)
    email = EmailMessage(  # no organization_id: one email can name several clients' devices
        direction="out",
        to_emails=[settings.warranty_alert_email],
        subject=subject,
        body_text=body,
        send_status="pending",
        auto_generated=True,
    )
    ctx.db.add(email)
    ctx.db.flush()
    ctx.db.add_all(
        WarrantyAlert(
            organization_id=r["organization_id"],
            asset_id=r["id"],
            warranty_end=r["warranty_end"],
            lead_days=lead,
            email_message_id=email.id,
        )
        for r, lead in due
    )
    ctx.db.flush()
    return len(due)
