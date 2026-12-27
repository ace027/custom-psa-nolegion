"""Customer satisfaction (CSAT): one survey per ticket, sent when it is first resolved.

- off by default (settings.csat_enabled); only for tickets that belong to a known client
- the email carries one link per rating (1-5). Links hold a single-use token in the URL
  FRAGMENT, which browsers never send to a server, so mail scanners that pre-fetch links cannot
  answer for the customer: the page asks for a confirmation click (and an optional comment)
- only the token's hash is stored; it answers once, expires after 30 days, and reveals nothing
  but the ticket number it belongs to
- a rating of 1 or 2 emails settings.csat_alert_email (staff; off until set) with a link, never the
  customer's words
- sent as an auto-generated message (suppress-auto-response headers; never replied to)"""

import hashlib
import secrets
from datetime import UTC, date, datetime, timedelta
from typing import Literal

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError

from app import audit, reports
from app import repositories as repo
from app.config import get_settings
from app.deps import Ctx
from app.errors import NotFound
from app.models import CsatSurvey, EmailMessage, Organization, Ticket, User
from app.report_metrics import _bounds, bp, pct
from app.ticket_services import calendar, recipient_for

EXPIRY_DAYS = 30
LOW_RATING = 2  # this and below is an unhappy customer
LOW_LIST_LIMIT = 100
ReportGroup = Literal["technician", "organization"]
RATING_WORDS = {1: "Very unhappy", 2: "Unhappy", 3: "Okay", 4: "Happy", 5: "Very happy"}


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _body(ticket: Ticket, company: str, token: str) -> str:
    base = f"{get_settings().public_url.rstrip('/')}/csat#token={token}&rating="
    links = "\n".join(f"  {n} - {RATING_WORDS[n]}: {base}{n}" for n in (5, 4, 3, 2, 1))
    name = ticket.contact.name if ticket.contact else "there"
    return (
        f"Hi {name},\n\n"
        f"Your request #{ticket.number} ({ticket.subject}) has been marked resolved. "
        f"How did {company} do? Choose one (you can add a comment on the next page):\n\n"
        f"{links}\n\n"
        "This is an automated message; please do not reply. If the problem is not fixed, "
        "reply to our earlier email about this request instead.\n"
    )


def maybe_request(ctx: Ctx, ticket: Ticket) -> bool:
    """Queue the survey email. Returns False when skipped for any reason."""
    settings = repo.get_settings_row(ctx.db)
    if not settings.csat_enabled or ticket.organization_id is None:
        return False
    to = (recipient_for(ticket) or "").strip().lower()
    if not to:
        return False
    token = secrets.token_urlsafe(32)
    try:
        with ctx.db.begin_nested():  # a duplicate (second resolve) must not poison the caller
            email = EmailMessage(
                direction="out",
                ticket_id=ticket.id,
                organization_id=ticket.organization_id,
                to_emails=[to],
                subject=f"[#{ticket.number}] How did we do?"[:998],
                body_text=_body(ticket, settings.company_name or "we", token),
                send_status="pending",
                auto_generated=True,
            )
            ctx.db.add(email)
            ctx.db.flush()
            ctx.db.add(
                CsatSurvey(
                    ticket_id=ticket.id,
                    organization_id=ticket.organization_id,
                    token_hash=_hash(token),
                    sent_to=to,
                    email_message_id=email.id,
                    expires_at=datetime.now(UTC) + timedelta(days=EXPIRY_DAYS),
                )
            )
            ctx.db.flush()
    except IntegrityError:
        return False
    return True


def _alert_low_rating(db, ticket: Ticket, rating: int, has_comment: bool) -> None:
    """Queue the staff email for a low rating. A survey answers once, so this runs once."""
    to = repo.get_settings_row(db).csat_alert_email
    if rating > LOW_RATING or not to or repo.get_mailbox_status(db).mailbox is None:
        return

    def line(value: str | None) -> str:
        return " ".join((value or "").split())[:200]

    url = f"{get_settings().public_url.rstrip('/')}/tickets/{ticket.id}"
    db.add(
        EmailMessage(
            direction="out",
            organization_id=ticket.organization_id,
            to_emails=[to],
            # no [#number] token: a reply must not be mistaken for a customer reply
            subject=f"PSA: ticket #{ticket.number} was rated {rating} of 5",
            body_text="\n".join(
                [
                    f"A customer rated ticket #{ticket.number} {rating} of 5 "
                    f"({RATING_WORDS[rating].lower()}).",
                    "",
                    f"Subject:    {line(ticket.subject)}",
                    f"Client:     {line(ticket.organization.name)}",
                    f"Technician: {line(ticket.assignee.display_name) if ticket.assignee else '-'}",
                    f"Comment:    {'yes, on the ticket' if has_comment else 'none'}",
                    "",
                    f"Open it: {url}",
                    "",
                    "This was sent to the address set under Settings, Mail and calendar.",
                ]
            ),
            send_status="pending",
            auto_generated=True,
        )
    )
    db.flush()


def respond(db, token: str, rating: int, comment: str | None):
    """Record the answer, atomically and once. Returns the ticket number."""
    row = db.execute(
        update(CsatSurvey)
        .where(
            CsatSurvey.token_hash == _hash(token),
            CsatSurvey.responded_at.is_(None),
            CsatSurvey.expires_at > datetime.now(UTC),
        )
        .values(
            rating=rating,
            comment=(comment or "").strip() or None,
            responded_at=datetime.now(UTC),
        )
        .returning(CsatSurvey.ticket_id, CsatSurvey.organization_id)
    ).first()
    if row is None:
        audit.record_auth_event("csat.respond_failed", detail={"reason": "bad_or_used_link"})
        raise NotFound("This link has expired or was already used")
    ticket = db.get(Ticket, row.ticket_id)
    has_comment = bool((comment or "").strip())
    audit.record(
        db,
        None,
        "csat.respond",
        ticket,
        after={"rating": rating, "has_comment": has_comment},
        organization_id=row.organization_id,
    )
    _alert_low_rating(db, ticket, rating, has_comment)
    return ticket.number


def for_ticket(ctx: Ctx, ticket_id: int) -> CsatSurvey | None:
    if repo.get_ticket(ctx.db, ctx.scope, ticket_id) is None:
        raise NotFound("Ticket not found")
    return ctx.db.execute(
        select(CsatSurvey).where(CsatSurvey.ticket_id == ticket_id)
    ).scalar_one_or_none()


def summary(ctx: Ctx, days: int) -> dict:
    since = datetime.now(UTC) - timedelta(days=days)
    base = ctx.scope.apply(
        select(CsatSurvey.rating, func.count()).where(CsatSurvey.created_at >= since),
        CsatSurvey.organization_id,
    )
    counts = dict(ctx.db.execute(base.group_by(CsatSurvey.rating)).all())
    answered = {k: v for k, v in counts.items() if k is not None}
    n = sum(answered.values())
    return dict(
        days=days,
        requested=sum(counts.values()),
        responses=n,
        average=round(sum(k * v for k, v in answered.items()) / n, 2) if n else None,
        distribution={str(i): answered.get(i, 0) for i in range(1, 6)},
    )


# ---- report (docs/REPORTS.md) ---------------------------------------------------------------
def _tally(ratings: list[int | None]) -> dict:
    answered = [r for r in ratings if r is not None]
    n = len(answered)
    return dict(
        requested=len(ratings),
        responses=n,
        response_bp=bp(n, len(ratings)),
        average=round(sum(answered) / n, 2) if n else None,
        low=sum(r <= LOW_RATING for r in answered),
        distribution={str(i): answered.count(i) for i in range(1, 6)},
    )


def report(
    ctx: Ctx, start: date | None, end: date | None, group: ReportGroup = "technician"
) -> dict:
    """Ratings of the surveys sent in the range, by technician (the ticket's assignee now) or by
    client, plus the low ratings themselves, newest first."""
    start, end = reports.default_range(ctx, start, end)
    lo, hi = _bounds(start, end, calendar(ctx).tz)
    stmt = ctx.scope.apply(
        select(
            CsatSurvey, Ticket.number, Ticket.subject, Ticket.assignee_id,
            User.display_name, Organization.name,
        )
        .join(Ticket, Ticket.id == CsatSurvey.ticket_id)
        .join(Organization, Organization.id == CsatSurvey.organization_id)
        .outerjoin(User, User.id == Ticket.assignee_id)
        .where(CsatSurvey.created_at >= lo, CsatSurvey.created_at < hi),
        CsatSurvey.organization_id,
    )  # fmt: skip
    groups: dict[int | None, tuple[str, list[int | None]]] = {}
    low = []
    for s, number, subject, assignee_id, technician, client in ctx.db.execute(stmt):
        if group == "technician":
            key, label = assignee_id, technician or "Unassigned"
        else:
            key, label = s.organization_id, client
        groups.setdefault(key, (label, []))[1].append(s.rating)
        if s.rating is not None and s.rating <= LOW_RATING:
            low.append(
                dict(
                    ticket_id=s.ticket_id,
                    ticket_number=number,
                    ticket_subject=subject,
                    organization_id=s.organization_id,
                    organization_name=client,
                    technician_name=technician,
                    rating=s.rating,
                    comment=s.comment,
                    responded_at=s.responded_at,
                )
            )
    low.sort(key=lambda r: r["responded_at"], reverse=True)
    ordered = sorted(groups.items(), key=lambda g: (g[0] is None, g[1][0].lower(), g[0] or 0))
    return dict(
        range=dict(start=start, end=end),
        group=group,
        rows=[dict(key=key, label=label, **_tally(ratings)) for key, (label, ratings) in ordered],
        totals=_tally([r for _, ratings in groups.values() for r in ratings]),
        low_ratings=low[:LOW_LIST_LIMIT],
    )


def report_csv(d: dict) -> str:
    header = [d["group"].replace("organization", "client"), "surveys_sent", "answered"]
    header += ["answered_pct", "average_rating", "low_ratings"]
    header += [f"rated_{i}" for i in range(1, 6)]
    rows = [
        [
            r["label"],
            r["requested"],
            r["responses"],
            pct(r["response_bp"]),
            "" if r["average"] is None else f"{r['average']:.2f}",
            r["low"],
            *r["distribution"].values(),
        ]
        for r in [*d["rows"], dict(label="Total", **d["totals"])]
    ]
    return reports.to_csv(header, rows)
