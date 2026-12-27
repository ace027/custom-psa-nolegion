"""What a signed-in client contact may see and do. Every query is scoped to the contact's own
organization (Scope + row-level security), and only customer-visible information is returned:
never internal notes, assignees, SLA clocks, time entries, costs or other clients' data."""

from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import audit, custom_fields
from app import billing_repo as brepo
from app import payment_repo as prepo
from app import repositories as repo
from app import ticket_services as tsvc
from app.auth import portal_sessions
from app.billing import today
from app.config import get_settings
from app.errors import Conflict, NotFound
from app.models import (
    Appointment,
    Asset,
    CreditMemo,
    EmailMessage,
    Invoice,
    Payment,
    PaymentApplication,
    Ticket,
    TicketNote,
    User,
)
from app.payments import payment_state
from app.portal_deps import PortalCtx

MAX_TICKETS_PER_DAY = 20
MAX_REPLIES_PER_DAY = 50


# ---- signing in ------------------------------------------------------------------------
def request_link(db: Session, email: str, ip: str | None) -> dict:
    """Queue a sign-in email if this address belongs to a portal-enabled contact. The caller answers
    identically either way, so the form cannot be used to discover who has access."""
    outcome = {"contact_id": None, "sent": False, "reason": None}
    if not repo.get_settings_row(db).portal_enabled:
        return {**outcome, "reason": "portal_off"}
    contact = portal_sessions.find_contact_by_email(db, email)
    if contact is None:
        return {**outcome, "reason": "unknown_email"}
    return send_link(db, contact, ip)


def send_link(
    db: Session,
    contact,
    ip: str | None,
    *,
    bind_entra_oid: str | None = None,
    bind_entra_tenant_id: str | None = None,
    bind_browser_hash: str | None = None,
) -> dict:
    """Rate-limit, issue and queue one sign-in link for an already-resolved contact. With bind_*
    set the link also confirms linking the contact's Microsoft account (docs/PORTAL_SSO.md)."""
    outcome = {"contact_id": contact.id, "sent": False, "reason": None}
    if not portal_sessions.may_issue_link(db, contact, ip):
        return {**outcome, "reason": "rate_limited"}
    if repo.get_mailbox_status(db).mailbox is None:
        return {**outcome, "reason": "mail_not_configured"}
    token = portal_sessions.issue_link_token(
        db,
        contact,
        ip,
        bind_entra_oid=bind_entra_oid,
        bind_entra_tenant_id=bind_entra_tenant_id,
        bind_browser_hash=bind_browser_hash,
    )
    company = repo.get_settings_row(db).company_name or "your IT provider"
    minutes = get_settings().portal_link_minutes
    url = f"{get_settings().public_url.rstrip('/')}/portal/verify#token={token}"
    if bind_entra_oid:
        subject = f"Your sign-in link for {company}: confirm your Microsoft account"
        body = (
            f"Hello {contact.name},\n\nSomeone just used Sign in with Microsoft for the {company} "
            "client portal with an account that has your email address. Use this link to confirm "
            f"that the Microsoft account is yours, link it, and sign in:\n\n{url}\n\nOpen this "
            "link in the same browser you used to sign in with Microsoft. It works once and "
            f"expires in {minutes} minutes. If this was not you, ignore this message: "
            "nothing is linked and nobody can sign in as you without it."
        )
    else:
        subject = f"Your sign-in link for {company}"
        body = (
            f"Hello {contact.name},\n\nUse this link to sign in to the {company} client portal:"
            f"\n\n{url}\n\nIt works once and expires in {minutes} minutes. If you did not ask "
            "for it, you can ignore this message; nobody can sign in without it."
        )
    db.add(
        EmailMessage(
            direction="out",
            organization_id=contact.organization_id,
            to_emails=[contact.email],
            subject=subject,
            body_text=body,
            send_status="pending",
        )
    )
    db.flush()
    return {**outcome, "sent": True}


# ---- devices and warranty (designated contacts, published clients only) ----
def devices_visible(ctx: PortalCtx, org) -> bool:
    return bool(org.assets_published and ctx.contact.portal_assets)


def list_devices(ctx: PortalCtx) -> dict:
    from app import assets as asvc

    rows = asvc.list_assets(ctx, ctx.contact.organization_id)
    counts = {s: 0 for s in asvc.STATUSES}
    for r in rows:
        counts[r["warranty_status"]] += 1
    keep = ("name", "kind", "manufacturer", "model", "warranty_end", "warranty_status")
    return dict(
        as_of=asvc.today(ctx),
        total=len(rows),
        counts=counts,
        devices=[{k: r[k] for k in keep} for r in rows],
    )


# ---- security (designated contacts, published clients only) ----
def security_visible(ctx: PortalCtx, org) -> bool:
    return bool(org.security_published and ctx.contact.portal_security)


def security_summary(ctx: PortalCtx) -> dict:
    from app import security_report

    org = repo.get_organization(ctx.db, ctx.scope, ctx.contact.organization_id)
    out = security_report.summary(ctx, org.id)
    audit.record(
        ctx.db,
        None,
        "portal.security_viewed",
        org,
        organization_id=org.id,
        detail={"contact_id": ctx.contact.id},
    )
    return out


# ---- who am I --------------------------------------------------------------------------
def me(ctx: PortalCtx) -> dict:
    org = repo.get_organization(ctx.db, ctx.scope, ctx.contact.organization_id)
    row = repo.get_settings_row(ctx.db)
    return dict(
        contact_name=ctx.contact.name,
        email=ctx.contact.email,
        organization_name=org.name,
        company_name=row.company_name,
        timezone=row.timezone,
        support_email=row.support_email,
        support_phone=row.support_phone,
        can_see_billing=ctx.contact.is_billing_contact,
        can_see_all_tickets=ctx.contact.portal_org_tickets,
        can_sign_quotes=ctx.contact.portal_quotes,
        can_see_devices=devices_visible(ctx, org),
        can_see_security=security_visible(ctx, org),
        phone=ctx.contact.phone,
        title=ctx.contact.title,
    )


def update_contact(ctx: PortalCtx, changes: dict) -> dict:
    """A contact edits their own name, phone and title. Email and access flags are staff-only.

    `changes` holds only the fields the client sent (PATCH): anything left out is kept.
    """
    c = ctx.contact
    before = dict(name=c.name, phone=c.phone, title=c.title)
    for field in ("name", "phone", "title"):
        if field in changes:
            setattr(c, field, changes[field])
    ctx.db.flush()
    audit.record(
        ctx.db,
        None,
        "portal.contact_update",
        c,
        before=before,
        after=dict(name=c.name, phone=c.phone, title=c.title),
        organization_id=c.organization_id,
        detail={"contact_id": c.id, "organization_id": c.organization_id},
    )
    return me(ctx)


# ---- CSV export ------------------------------------------------------------------------
EXPORT_MAX_ROWS = 10000


def _audit_export(ctx: PortalCtx, kind: str, rows: int, truncated: bool) -> None:
    audit.record(
        ctx.db,
        None,
        "portal.export",
        organization_id=ctx.contact.organization_id,
        detail={
            "kind": kind,
            "rows": rows,
            "truncated": truncated,
            "contact_id": ctx.contact.id,
        },
    )


def export_tickets(ctx: PortalCtx) -> tuple[str, bool]:
    """(csv text, truncated): truncated when more than EXPORT_MAX_ROWS rows matched."""
    from app.reports import to_csv

    rows = list(
        ctx.db.execute(
            select(Ticket)
            .where(_visible(ctx))
            .order_by(Ticket.created_at.desc(), Ticket.id.desc())
            .limit(EXPORT_MAX_ROWS + 1)
        )
        .unique()
        .scalars()
    )
    truncated = len(rows) > EXPORT_MAX_ROWS
    rows = rows[:EXPORT_MAX_ROWS]
    _audit_export(ctx, "tickets", len(rows), truncated)
    text = to_csv(
        ["number", "subject", "status", "priority", "created_at", "closed_at"],
        [
            [
                t.number,
                t.subject,
                t.status_ref.name,
                t.priority.name,
                t.created_at.isoformat() if t.created_at else "",
                t.closed_at.isoformat() if t.closed_at else "",
            ]
            for t in rows
        ],
    )
    return text, truncated


def export_invoices(ctx: PortalCtx) -> tuple[str, bool]:
    from app.reports import to_csv

    all_rows = list_invoices(ctx)  # already newest first
    truncated = len(all_rows) > EXPORT_MAX_ROWS
    rows = all_rows[:EXPORT_MAX_ROWS]
    _audit_export(ctx, "invoices", len(rows), truncated)
    text = to_csv(
        ["number", "issue_date", "due_date", "status", "total", "balance"],
        [
            [
                r["number"],
                r["invoice_date"],
                r["due_date"],
                r["status"],
                r["total_cents"],
                r["balance_cents"],
            ]
            for r in rows
        ],
        money_cols={4, 5},
    )
    return text, truncated


def export_devices(ctx: PortalCtx) -> tuple[str, bool]:
    from app.reports import to_csv

    cols = ["name", "kind", "manufacturer", "model", "warranty_end", "warranty_status"]
    all_devices = list_devices(ctx)["devices"]
    truncated = len(all_devices) > EXPORT_MAX_ROWS
    devices = all_devices[:EXPORT_MAX_ROWS]
    _audit_export(ctx, "devices", len(devices), truncated)
    return to_csv(cols, [[d[c] for c in cols] for d in devices]), truncated


# ---- appointments ----------------------------------------------------------------------
def list_appointments(ctx: PortalCtx, now: datetime) -> list[dict]:
    """Scheduled, client-visible appointments on tickets this contact can see. Notes, cancel
    reasons, tech email and ids are never returned."""
    base = (
        select(Appointment, Ticket, User.display_name)
        .join(
            Ticket,
            (Ticket.id == Appointment.ticket_id)
            & (Ticket.organization_id == Appointment.organization_id),
        )
        .join(User, User.id == Appointment.tech_id, isouter=True)
        .where(
            Appointment.status == "scheduled",
            Appointment.client_visible.is_(True),
            _visible(ctx),
        )
    )
    # Upcoming and recent-past rows get separate limits so old visits never crowd out new ones.
    upcoming = ctx.db.execute(
        base.where(Appointment.ends_at >= now)
        .order_by(Appointment.starts_at, Appointment.id)
        .limit(200)
    ).all()
    recent = ctx.db.execute(
        base.where(Appointment.ends_at < now, Appointment.ends_at >= now - timedelta(days=30))
        .order_by(Appointment.starts_at.desc(), Appointment.id.desc())
        .limit(200)
    ).all()
    rows = list(reversed(recent)) + list(upcoming)
    out = []
    for a, t, tech_name in rows:
        words = (tech_name or "").split()
        out.append(
            dict(
                id=a.id,
                ticket_id=t.id,
                ticket_number=t.number,
                ticket_subject=t.subject,
                starts_at=a.starts_at,
                ends_at=a.ends_at,
                tech_first_name=words[0] if words else None,
            )
        )
    return out


# ---- invoices and statement (billing contacts) -----------------------------------------
def _invoice_out(inv: Invoice, applied: int, written_off: int, credited: int, on) -> dict:
    st = payment_state(inv, applied, written_off, credited, on)
    return dict(
        id=inv.id,
        number=inv.number,
        invoice_date=inv.invoice_date,
        due_date=inv.due_date,
        total_cents=inv.total_cents,
        paid_cents=st["paid_cents"],
        balance_cents=st["balance_cents"],
        status=st["payment_status"],
        is_overdue=st["is_overdue"],
        days_past_due=st["days_past_due"],
    )


def list_invoices(ctx: PortalCtx) -> list[dict]:
    invoices = list(
        ctx.db.execute(
            ctx.scope.apply(
                select(Invoice).where(Invoice.status == "final"), Invoice.organization_id
            ).order_by(Invoice.invoice_date.desc(), Invoice.id.desc())
        )
        .unique()
        .scalars()
    )
    amounts = prepo.amounts_for(ctx.db, [i.id for i in invoices])
    on = today(ctx)
    return [_invoice_out(i, *amounts[i.id], on) for i in invoices]


def get_final_invoice(ctx: PortalCtx, invoice_id: int) -> Invoice:
    inv = brepo.get_invoice(ctx.db, ctx.scope, invoice_id)
    if inv is None or inv.status != "final":  # drafts and voided invoices are internal
        raise NotFound("Invoice not found")
    return inv


def invoice_detail(ctx: PortalCtx, invoice_id: int) -> dict:
    inv = get_final_invoice(ctx, invoice_id)
    applied, written_off, credited = prepo.amounts_for(ctx.db, [inv.id])[inv.id]
    lines = [ln for ln in brepo.invoice_lines(ctx.db, ctx.scope, inv.id) if not ln.voided]
    payments = ctx.db.execute(
        select(Payment.received_on, PaymentApplication.amount_cents)
        .join(Payment, Payment.id == PaymentApplication.payment_id)
        .where(
            PaymentApplication.invoice_id == inv.id,
            PaymentApplication.voided_at.is_(None),
            Payment.status == "active",
        )
        .order_by(Payment.received_on, PaymentApplication.id)
    ).all()
    return {
        **_invoice_out(inv, applied, written_off, credited, today(ctx)),
        "subtotal_cents": inv.subtotal_cents,
        "tax_cents": inv.tax_cents,
        "lines": [
            dict(
                description=ln.description,
                quantity=str(ln.quantity),
                unit_price_cents=ln.unit_price_cents,
                amount_cents=ln.amount_cents,
                tax_cents=ln.tax_cents,
            )
            for ln in lines
        ],
        "payments": [dict(received_on=d, amount_cents=amt) for d, amt in payments],
    }


# ---- credit memos (billing contacts) ---------------------------------------------------
def list_credit_memos(ctx: PortalCtx) -> list[dict]:
    memos = list(
        ctx.db.execute(
            ctx.scope.apply(
                select(CreditMemo).where(CreditMemo.status == "active"), CreditMemo.organization_id
            ).order_by(CreditMemo.memo_date.desc(), CreditMemo.id.desc())
        )
        .unique()
        .scalars()
    )
    uses: dict[int, list[dict]] = {m.id: [] for m in memos}
    for memo_id, invoice_id, number, cents in prepo.memo_applied_invoices(
        ctx.db, ctx.scope, list(uses)
    ):
        uses[memo_id].append(dict(invoice_id=invoice_id, invoice_number=number, amount_cents=cents))
    return [
        dict(
            id=m.id,
            number=m.number,
            memo_date=m.memo_date,
            total_cents=m.total_cents,
            remaining_cents=m.total_cents - sum(u["amount_cents"] for u in uses[m.id]),
            applied_to=uses[m.id],
        )
        for m in memos
    ]


def get_active_memo(ctx: PortalCtx, memo_id: int) -> CreditMemo:
    memo = prepo.get_memo(ctx.db, ctx.scope, memo_id)
    if memo is None or memo.status != "active":  # voided memos are internal, like invoices
        raise NotFound("Credit memo not found")
    return memo


# ---- tickets ---------------------------------------------------------------------------
def _visible(ctx: PortalCtx):
    cond, own = (
        Ticket.organization_id == ctx.contact.organization_id,
        Ticket.contact_id == ctx.contact.id,
    )
    if not ctx.contact.portal_org_tickets:
        return cond & own
    # A security ticket says what is weak on which device, so only its own contact sees it
    return cond & (own | (Ticket.source != "security"))


def _portal_description(ctx: PortalCtx, t: Ticket) -> str:
    """Monitoring tickets carry device ids and condition keys; contacts only get a plain line."""
    if t.source != "rmm":
        return t.description
    asset = ctx.db.get(Asset, t.asset_id) if t.asset_id else None
    return f"Monitoring alert on {asset.name}" if asset else "Monitoring alert"


CLIENT_STATUS = {
    "new": "New",
    "open": "In progress",
    "waiting_on_customer": "Waiting for you",
    "resolved": "Resolved",
    "closed": "Closed",
}


def _requested_by(ctx: PortalCtx, t: Ticket) -> str | None:
    """'First L.' of the ticket's contact, only for contacts who see the whole organization."""
    if not ctx.contact.portal_org_tickets or t.contact is None:
        return None
    words = (t.contact.name or "").split()
    if not words:
        return None
    return f"{words[0]} {words[-1][0]}." if len(words) > 1 else words[0]


def _ticket_out(ctx: PortalCtx, t: Ticket) -> dict:
    return dict(
        id=t.id,
        number=t.number,
        subject=t.subject,
        status=t.status,
        status_name=CLIENT_STATUS.get(t.status, "In progress"),
        requested_by=_requested_by(ctx, t),
        created_at=t.created_at,
        updated_at=t.updated_at,
        mine=t.contact_id == ctx.contact.id,
    )


def list_tickets(ctx: PortalCtx) -> list[dict]:
    rows = (
        ctx.db.execute(
            select(Ticket)
            .where(_visible(ctx))
            .order_by(Ticket.updated_at.desc(), Ticket.id.desc())
            .limit(200)
        )
        .unique()
        .scalars()
    )
    return [_ticket_out(ctx, t) for t in rows]


def _get_ticket(ctx: PortalCtx, ticket_id: int) -> Ticket:
    t = (
        ctx.db.execute(select(Ticket).where(Ticket.id == ticket_id, _visible(ctx)))
        .unique()
        .scalar_one_or_none()
    )
    if t is None:  # someone else's ticket looks exactly like a missing one
        raise NotFound("Ticket not found")
    return t


def ticket_detail(ctx: PortalCtx, ticket_id: int) -> dict:
    t = _get_ticket(ctx, ticket_id)
    notes = ctx.db.execute(
        ctx.scope.apply(
            select(TicketNote).where(
                TicketNote.ticket_id == t.id, TicketNote.visibility == "customer"
            ),
            TicketNote.organization_id,
        ).order_by(TicketNote.id)
    ).scalars()
    staff = {}
    out = []
    for n in notes:
        if n.author_user_id is not None:
            if n.author_user_id not in staff:
                u = ctx.db.get(User, n.author_user_id)
                words = (u.display_name if u else "").split()
                staff[n.author_user_id] = words[0] if words else "Support"
            author, support, mine = staff[n.author_user_id], True, False
        else:
            mine = (n.author_email or "").lower() == (ctx.contact.email or "").lower()
            author, support = ("You" if mine else "A colleague"), False
        out.append(
            dict(
                id=n.id,
                author=author,
                from_you=mine,
                from_support=support,
                body=n.body,
                created_at=n.created_at,
            )
        )
    visible = [
        dict(name=d["name"], value=d["value"])
        for d in custom_fields.definitions_with_values(ctx, t.type_id, t.custom_values)
        if d["client_visible"] and d["value"] is not None
    ]
    return {
        **_ticket_out(ctx, t),
        "description": _portal_description(ctx, t),
        "notes": out,
        "custom_fields": visible,
    }


def _count_today(ctx: PortalCtx, model, *conds) -> int:
    since = tsvc.now() - timedelta(days=1)
    return ctx.db.execute(
        select(func.count()).select_from(model).where(model.created_at > since, *conds)
    ).scalar_one()


def ticket_types(ctx: PortalCtx) -> list[dict]:
    return custom_fields.client_types(ctx)


def create_ticket(
    ctx: PortalCtx,
    subject: str,
    description: str,
    type_id: int | None = None,
    custom_values: dict | None = None,
) -> dict:
    if (
        _count_today(ctx, Ticket, Ticket.source == "portal", Ticket.contact_id == ctx.contact.id)
        >= MAX_TICKETS_PER_DAY
    ):
        raise Conflict("You have opened a lot of tickets today; please call us or try tomorrow")
    if type_id is not None and type_id not in {t["id"] for t in ticket_types(ctx)}:
        raise Conflict("That type of request is no longer available")
    t = tsvc.create_ticket(
        ctx,
        {
            "organization_id": ctx.contact.organization_id,
            "contact_id": ctx.contact.id,
            "subject": " ".join(subject.split()),
            "description": description,
            "type_id": type_id,
            "custom_values": custom_values,
        },
        source="portal",
        requester_email=ctx.contact.email,
    )
    audit.record(
        ctx.db,
        None,
        "portal.ticket_create",
        t,
        organization_id=t.organization_id,
        detail={"contact_id": ctx.contact.id},
    )
    return _ticket_out(ctx, t)


def reply(ctx: PortalCtx, ticket_id: int, body: str) -> dict:
    t = _get_ticket(ctx, ticket_id)
    if (
        _count_today(
            ctx,
            TicketNote,
            TicketNote.source == "portal",
            TicketNote.author_email == ctx.contact.email,
        )
        >= MAX_REPLIES_PER_DAY
    ):
        raise Conflict("You have sent a lot of messages today; please call us")
    note = TicketNote(
        ticket_id=t.id,
        organization_id=t.organization_id,
        author_email=ctx.contact.email,
        visibility="customer",
        source="portal",
        body=body,
    )
    ctx.db.add(note)
    status_before = t.status
    tsvc.reopen_on_customer_activity(ctx, t)
    ctx.db.flush()
    audit.record(
        ctx.db,
        None,
        "portal.ticket_reply",
        note,
        after={"ticket_id": t.id},
        organization_id=t.organization_id,
        detail={
            "contact_id": ctx.contact.id,
            "status_before": status_before,
            "status_after": t.status,
        },
    )
    if t.assignee_id:
        from app import notifications

        notifications.notify(ctx, t.assignee_id, t, "customer_reply", f"n{note.id}")
    return ticket_detail(ctx, t.id)
