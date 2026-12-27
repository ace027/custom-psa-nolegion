import re
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import FileResponse
from sqlalchemy import Select, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import InstrumentedAttribute

from app import custom_fields, hudu_articles, malware, ticket_links
from app import permissions as P
from app import repositories as repo
from app import ticket_services as svc
from app.config import get_settings
from app.deps import Ctx, require
from app.mail import quarantine
from app.models import Appointment, Attachment, EmailMessage, Ticket
from app.schemas import (
    AttachmentOut,
    BulkTicketsIn,
    BulkTicketsOut,
    DashboardOut,
    ErrorOut,
    HuduArticlesOut,
    NoteIn,
    NoteOut,
    Page,
    TicketIn,
    TicketListOut,
    TicketOut,
    TicketPatch,
    TimeIn,
    TimeOut,
    TimePatch,
)
from app.scope import Scope
from app.sla import Calendar
from app.ticket_views import ticket_out

router = APIRouter(tags=["tickets"])
ERR = {404: {"model": ErrorOut}, 409: {"model": ErrorOut}}


def _view(ctx: Ctx):
    s = repo.get_settings_row(ctx.db)
    cal, now = Calendar.from_settings(s, repo.holiday_exceptions(ctx.db)), svc.now()
    # shortcut: agreement_id is set here, not in app/ticket_views.ticket_out (outside this change),
    # so project ticket views (routers/projects.py) report null until it moves there
    return lambda t: ticket_out(t, cal, s.sla_at_risk_percent, now).model_copy(
        update={"agreement_id": t.agreement_id}
    )


def _ticket_or_404(ctx: Ctx, ticket_id: int):
    t = repo.get_ticket(ctx.db, ctx.scope, ticket_id)
    if t is None:
        raise HTTPException(404, "Ticket not found")
    return t


@router.get(
    "/tickets",
    response_model=Page[TicketListOut],
    responses={409: {"model": ErrorOut}},
    summary="List and filter tickets",
)
def list_tickets(
    status: str | None = Query(None, description="Comma-separated statuses"),
    status_id: int | None = Query(None, description="A specific named status"),
    type_id: int | None = Query(None, description="A ticket type"),
    custom_field: list[str] = Query(
        [],
        max_length=20,
        description="`<field id>:<value>`; repeat to combine. Text matches part of the value,"
        " checkboxes take true or false, other types match exactly",
    ),
    open_only: bool = False,
    queue_id: int | None = None,
    assignee_id: int | None = None,
    unassigned: bool = False,
    organization_id: int | None = None,
    priority_id: int | None = None,
    needs_triage: bool = False,
    unscheduled: bool = Query(
        False,
        description="Open tickets that are unassigned or have no upcoming (non-cancelled) visit",
    ),
    q: str | None = Query(None, description="Subject text or ticket number"),
    sort: str = Query("updated", pattern="^(updated|created|number|priority|due)$"),
    descending: bool = True,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    ctx: Ctx = require(P.TICKET_READ),
):
    statuses = [s for s in (status or "").split(",") if s] or None
    scope = ctx.scope
    if unscheduled:
        scope = _UnscheduledScope(ctx.scope.org_ids, now=svc.now())
    items, total = repo.list_tickets(
        ctx.db,
        scope,
        statuses=statuses,
        status_id=status_id,
        type_id=type_id,
        conditions=[custom_fields.list_filter(ctx, raw) for raw in custom_field],
        open_only=open_only or unscheduled,
        queue_id=queue_id,
        assignee_id=assignee_id,
        unassigned=unassigned,
        organization_id=organization_id,
        priority_id=priority_id,
        needs_triage=needs_triage,
        q=q,
        limit=limit,
        offset=offset,
        sort=sort,
        descending=descending,
    )
    view = _view(ctx)
    links = ticket_links.links_for(ctx, [t.id for t in items])
    rows = [TicketListOut(**view(t).model_dump(), links=links.get(t.id, [])) for t in items]
    return Page(items=rows, total=total, limit=limit, offset=offset)


@dataclass(frozen=True)
class _UnscheduledScope(Scope):
    """The caller's scope, narrowed to tickets that still need a visit: unassigned, or with no
    non-cancelled appointment ending at or after `now`.
    shortcut: rides on Scope.apply because repo.list_tickets takes no extra clauses; move it to a
    repo filter when repositories.py is next open for edit."""

    now: datetime | None = None

    def apply(self, stmt: Select, column: InstrumentedAttribute) -> Select:
        booked = (
            select(Appointment.id)
            .where(
                Appointment.ticket_id == Ticket.id,
                Appointment.status != "cancelled",
                Appointment.ends_at >= self.now,
            )
            .exists()
        )
        return super().apply(stmt, column).where(or_(Ticket.assignee_id.is_(None), ~booked))


def _check_external_ref_free(ctx: Ctx, source: str, external_ref: str) -> None:
    existing = repo.get_ticket_by_external_ref(ctx.db, ctx.scope, source, external_ref)
    if existing is not None:
        raise HTTPException(409, {"message": "external_ref already used", "ticket_id": existing.id})


@router.post(
    "/tickets", response_model=TicketOut, status_code=201, responses=ERR, summary="Create a ticket"
)
def create_ticket(body: TicketIn, ctx: Ctx = require(P.TICKET_WRITE)):
    data = body.model_dump()
    if "agreement_id" not in body.model_fields_set:
        del data["agreement_id"]  # omitted: the service picks the client's default agreement
    external_ref = data.pop("external_ref")
    source = "api" if ctx.api_key_id is not None else "manual"
    if external_ref is not None:
        _check_external_ref_free(ctx, source, external_ref)
    try:
        ticket = svc.create_ticket(ctx, data, source=source, external_ref=external_ref)
    except IntegrityError as exc:
        if "uq_tickets_source_external_ref" not in str(exc.orig):
            raise
        # lost a race, or the existing ticket is outside this caller's scope
        raise HTTPException(409, {"message": "external_ref already used"}) from exc
    return _view(ctx)(ticket)


@router.post(
    "/tickets/bulk",
    response_model=BulkTicketsOut,
    responses=ERR,
    summary="Change status, assignee, queue or priority on up to 100 tickets at once",
)
def bulk_tickets(body: BulkTicketsIn, ctx: Ctx = require(P.TICKET_WRITE)):
    updated, failed = svc.bulk_update(
        ctx, body.ticket_ids, body.changes.model_dump(exclude_unset=True)
    )
    return BulkTicketsOut(updated=updated, failed=failed)


@router.get("/tickets/{ticket_id}", response_model=TicketOut, responses=ERR, summary="Get a ticket")
def get_ticket(ticket_id: int, ctx: Ctx = require(P.TICKET_READ)):
    return _view(ctx)(_ticket_or_404(ctx, ticket_id))


@router.get(
    "/tickets/{ticket_id}/hudu-articles",
    response_model=HuduArticlesOut,
    responses=ERR,
    summary="Hudu articles related to a ticket (titles and links only; up to 5)",
)
def ticket_hudu_articles(ticket_id: int, ctx: Ctx = require(P.TICKET_READ)):
    return hudu_articles.articles_for(ctx.db, _ticket_or_404(ctx, ticket_id))


@router.patch(
    "/tickets/{ticket_id}",
    response_model=TicketOut,
    responses=ERR,
    summary="Update a ticket: status, assignee, priority, triage, etc.",
)
def update_ticket(ticket_id: int, body: TicketPatch, ctx: Ctx = require(P.TICKET_WRITE)):
    ticket = svc.update_ticket(ctx, ticket_id, body.model_dump(exclude_unset=True))
    return _view(ctx)(ticket)


# ---- notes ----
def _note_out(ctx: Ctx, notes) -> list[NoteOut]:
    emails = repo.email_status_map(
        ctx.db, [n.email_message_id for n in notes if n.email_message_id]
    )
    out = []
    for n in notes:
        email: EmailMessage | None = emails.get(n.email_message_id)
        status = None
        if email:
            status = email.send_status if email.direction == "out" else "received"
        out.append(
            NoteOut(
                id=n.id,
                ticket_id=n.ticket_id,
                author_user_id=n.author_user_id,
                author_name=n.author.display_name if n.author else None,
                author_email=n.author_email,
                author_type=n.author_type,
                visibility=n.visibility,
                source=n.source,
                body=n.body,
                created_at=n.created_at,
                email_status=status,
            )
        )
    return out


@router.get(
    "/tickets/{ticket_id}/notes",
    response_model=list[NoteOut],
    responses=ERR,
    summary="List a ticket's notes (internal and customer-visible)",
)
def list_notes(ticket_id: int, ctx: Ctx = require(P.TICKET_READ)):
    _ticket_or_404(ctx, ticket_id)
    return _note_out(ctx, repo.list_notes(ctx.db, ctx.scope, ticket_id))


@router.post(
    "/tickets/{ticket_id}/notes",
    response_model=NoteOut,
    status_code=201,
    responses=ERR,
    summary="Add a note; customer-visible notes can be emailed",
)
def add_note(ticket_id: int, body: NoteIn, ctx: Ctx = require(P.TICKET_WRITE)):
    note = svc.add_note(ctx, ticket_id, body.body, body.visibility, body.send_email)
    return _note_out(ctx, [note])[0]


# ---- time ----
@router.get(
    "/tickets/{ticket_id}/time",
    response_model=list[TimeOut],
    responses=ERR,
    summary="List a ticket's time entries",
)
def list_time(ticket_id: int, include_voided: bool = False, ctx: Ctx = require(P.TICKET_READ)):
    _ticket_or_404(ctx, ticket_id)
    return repo.list_time_entries(ctx.db, ctx.scope, ticket_id, include_voided)


@router.post(
    "/tickets/{ticket_id}/time",
    response_model=TimeOut,
    status_code=201,
    responses={**ERR, 403: {"model": ErrorOut}},
    summary="Log time on a ticket",
)
def add_time(ticket_id: int, body: TimeIn, ctx: Ctx = require(P.TIME_WRITE)):
    data = body.model_dump()
    if "agreement_id" not in body.model_fields_set:
        del data["agreement_id"]  # omitted: the entry takes the ticket's agreement
    return svc.add_time(ctx, ticket_id, data)


@router.patch(
    "/time-entries/{entry_id}",
    response_model=TimeOut,
    responses={**ERR, 403: {"model": ErrorOut}},
    summary="Edit a time entry",
)
def update_time(entry_id: int, body: TimePatch, ctx: Ctx = require(P.TIME_WRITE)):
    return svc.update_time(ctx, entry_id, body.model_dump(exclude_unset=True))


@router.post(
    "/time-entries/{entry_id}/void",
    response_model=TimeOut,
    responses={**ERR, 403: {"model": ErrorOut}},
    summary="Void a time entry (kept for the audit trail, excluded from billing)",
)
def void_time(entry_id: int, ctx: Ctx = require(P.TIME_WRITE)):
    return svc.void_time(ctx, entry_id)


# ---- attachments ----
def _attachment_out(att: Attachment) -> AttachmentOut:
    return AttachmentOut.model_validate(att).model_copy(
        update={"scan_status": malware.effective_status(att)}
    )


@router.get(
    "/tickets/{ticket_id}/attachments",
    response_model=list[AttachmentOut],
    responses=ERR,
    summary="List attachments received on a ticket",
)
def list_attachments(ticket_id: int, ctx: Ctx = require(P.TICKET_READ)):
    _ticket_or_404(ctx, ticket_id)
    return [_attachment_out(a) for a in repo.list_attachments(ctx.db, ctx.scope, ticket_id)]


@router.post(
    "/attachments/{attachment_id}/rescan",
    response_model=AttachmentOut,
    responses=ERR,
    summary="Scan an attachment again that could not be checked for malware (admin)",
)
def rescan_attachment(attachment_id: int, ctx: Ctx = require(P.CONFIG_MANAGE)):
    att = repo.get_attachment(ctx.db, ctx.scope, attachment_id)
    if att is None:
        raise HTTPException(404, "Attachment not found")
    malware.rescan(ctx, att)
    return _attachment_out(att)


@router.get(
    "/attachments/{attachment_id}/download",
    response_class=FileResponse,
    responses=ERR,
    summary="Download an attachment (always as a download; 409 while blocked by the malware scan)",
)
def download_attachment(attachment_id: int, ctx: Ctx = require(P.TICKET_READ)):
    att = repo.get_attachment(ctx.db, ctx.scope, attachment_id)
    if att is None:
        raise HTTPException(404, "Attachment not found")
    malware.ensure_downloadable(att)
    base = Path(get_settings().attachments_dir).resolve()
    path = (base / att.storage_key).resolve()
    if base not in path.parents or not path.is_file():  # path-traversal guard
        raise HTTPException(404, "Attachment file is missing")
    safe_name = re.sub(r"[^\w.\- ]", "_", att.filename).lstrip(".") or "attachment"
    return FileResponse(
        path,
        media_type="application/octet-stream",
        filename=safe_name,
        headers={"X-Content-Type-Options": "nosniff"},
    )


# ---- dashboard ----
@router.get(
    "/dashboard",
    response_model=DashboardOut,
    summary="My tickets, unassigned tickets, and tickets at risk of breaching SLA",
)
def dashboard(ctx: Ctx = require(P.TICKET_READ)):
    view = _view(ctx)
    rows = [view(t) for t in repo.open_tickets(ctx.db, ctx.scope)]
    mine = [t for t in rows if t.assignee_id == ctx.user.id]
    unassigned = [t for t in rows if t.assignee_id is None]
    risk = [t for t in rows if t.sla_state in ("breached", "at_risk")]
    risk.sort(key=lambda t: (t.sla_state != "breached", t.priority_rank, t.created_at))
    unassigned.sort(key=lambda t: (t.priority_rank, t.created_at))
    mine.sort(key=lambda t: (t.priority_rank, t.created_at))
    can_fix_mail = P.has_permission(ctx.user.role, P.CONFIG_MANAGE)
    return DashboardOut(
        my_open=mine[:50],
        unassigned=unassigned[:50],
        sla_at_risk=risk[:50],
        counts={
            "open": len(rows),
            "mine": len(mine),
            "unassigned": len(unassigned),
            "sla_at_risk": len(risk),
            "needs_triage": sum(1 for t in rows if t.needs_triage),
            "mail_set_aside": quarantine.count_set_aside(ctx.db) if can_fix_mail else 0,
        },
    )
