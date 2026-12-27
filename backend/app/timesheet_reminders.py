"""Weekly email to staff who have not submitted last week's timesheet. Off until
settings.timesheet_reminders_enabled is on; goes to staff only, never to clients.

One email per person per week, from the start of business hours on Monday. A week that was returned
and not submitted again counts as not submitted. Nothing is recorded while no mailbox is
configured, so nobody is marked as reminded without an email."""

from datetime import date, datetime, timedelta

from sqlalchemy import select

from app import repositories as repo
from app import timesheets
from app.config import get_settings
from app.deps import Ctx
from app.models import EmailMessage, Timesheet, TimesheetReminder, User
from app.permissions import MATRIX, TIME_WRITE
from app.ticket_services import calendar


def _compose(week_start: date, returned: bool, minutes: int) -> tuple[str, str]:
    week = f"{week_start.isoformat()} to {(week_start + timedelta(days=6)).isoformat()}"
    state = (
        "was returned to you and has not been submitted again"
        if returned
        else "has not been submitted yet"
    )
    url = f"{get_settings().public_url.rstrip('/')}/timesheet?week={week_start.isoformat()}"
    lines = [
        f"Your timesheet for {week} {state}.",
        "",
        f"Logged so far: {minutes // 60}h {minutes % 60:02d}m",
        "",
        f"Check it and submit it: {url}",
        "",
        "You can turn these emails off under your profile.",
    ]
    return f"PSA: submit your timesheet for the week of {week_start.isoformat()}", "\n".join(lines)


def scan(ctx: Ctx, at: datetime) -> int:
    """Queue the reminders that are due for the last full week. -> people reminded."""
    settings = repo.get_settings_row(ctx.db)
    if not settings.timesheet_reminders_enabled:
        return 0
    if repo.get_mailbox_status(ctx.db).mailbox is None:
        return 0
    tz = calendar(ctx).tz
    local = at.astimezone(tz)
    if local.weekday() == 0 and local.hour * 60 + local.minute < settings.business_start_minute:
        return 0
    week_start = timesheets.week_of(local.date()) - timedelta(days=7)
    this_week = week_start + timedelta(days=7)
    done = select(TimesheetReminder.user_id).where(TimesheetReminder.week_start == week_start)
    handed_in = select(Timesheet.user_id).where(
        Timesheet.week_start == week_start, Timesheet.status.in_(timesheets.LOCKED)
    )
    people = ctx.db.execute(
        select(User)
        .where(
            User.is_active,
            User.notify_timesheet,
            User.role.in_([role for role, perms in MATRIX.items() if TIME_WRITE in perms]),
            User.id.notin_(done),
            User.id.notin_(handed_in),
        )
        .order_by(User.id)
    ).scalars()
    sent = 0
    for user in list(people):
        if user.created_at.astimezone(tz).date() >= this_week:
            continue  # joined after that week
        sheet = timesheets.get(ctx, user.id, week_start)
        subject, body = _compose(
            week_start, sheet is not None, timesheets.logged_minutes(ctx, user.id, week_start)
        )
        email = EmailMessage(
            direction="out",
            to_emails=[user.email],
            subject=subject,
            body_text=body,
            send_status="pending",
            auto_generated=True,
        )
        ctx.db.add(email)
        ctx.db.flush()
        ctx.db.add(
            TimesheetReminder(user_id=user.id, week_start=week_start, email_message_id=email.id)
        )
        sent += 1
    ctx.db.flush()
    return sent
