"""Ticket business rules: creation, status/SLA transitions, triage, notes, time.

Works for people (Ctx.user set) and for the mail worker (Ctx.user None = system actor).
"""

from datetime import UTC, date, datetime

from fastapi import HTTPException
from sqlalchemy import update

from app import audit, client_hours, custom_fields, timesheets
from app import repositories as repo
from app.billing_repo import agreements_overlapping, get_agreement
from app.deps import Ctx
from app.errors import Conflict, Forbidden, NotFound
from app.models import (
    CLOCK_STOPPED,
    Attachment,
    Category,
    EmailMessage,
    Priority,
    Queue,
    Ticket,
    TicketNote,
    TicketType,
    TimeEntry,
    WorkType,
)
from app.sla import Calendar, business_minutes_between, compute_due_dates

ASSIGNABLE_ROLES = ("admin", "manager", "tech")


def calendar(ctx: Ctx) -> Calendar:
    """The company's own hours. For a ticket's SLA clock use client_hours.Calendars."""
    return Calendar.from_settings(repo.get_settings_row(ctx.db), repo.holiday_exceptions(ctx.db))


def now() -> datetime:
    return datetime.now(UTC)


def billable_minutes(actual: int, billable: bool, increment: int) -> int:
    """Round UP to the configured increment (default 15). Non-billable entries bill 0."""
    if not billable:
        return 0
    return -(-actual // increment) * increment


# ---- reference validation -----------------------------------------------------------------
def _active(ctx: Ctx, model, obj_id: int | None, label: str):
    if obj_id is None:
        return None
    obj = repo.get_lookup(ctx.db, model, obj_id)
    if obj is None or obj.archived_at is not None:
        raise Conflict(f"Unknown or archived {label}")
    return obj


def _check_assignee(ctx: Ctx, user_id: int | None) -> None:
    if user_id is None:
        return
    user = repo.get_user(ctx.db, user_id)
    if user is None or not user.is_active or user.role not in ASSIGNABLE_ROLES:
        raise Conflict("Assignee must be an active admin, manager or tech")


def _check_org_refs(ctx: Ctx, org_id: int | None, contact_id: int | None, site_id: int | None):
    if contact_id is not None:
        contact = repo.get_contact(ctx.db, ctx.scope, contact_id)
        if contact is None or contact.organization_id != org_id or contact.archived_at:
            raise Conflict("Contact does not belong to this organization")
    if site_id is not None:
        site = repo.get_site(ctx.db, ctx.scope, site_id)
        if site is None or site.organization_id != org_id or site.archived_at:
            raise Conflict("Site does not belong to this organization")


def _check_agreement(ctx: Ctx, org_id: int | None, agreement_id: int | None) -> None:
    """A ticket or time entry may only be attached to an agreement of its own client."""
    if agreement_id is None:
        return
    agreement = get_agreement(ctx.db, ctx.scope, agreement_id)
    if agreement is None or org_id is None or agreement.organization_id != org_id:
        raise HTTPException(
            status_code=422, detail="The agreement does not belong to this ticket's organization"
        )


def default_agreement_id(ctx: Ctx, org_id: int | None, on: date) -> int | None:
    """The client's one agreement in force on `on` that time is billed to: a block agreement or
    an all-inclusive flat fee. None when there is no such agreement, or more than one."""
    if org_id is None:
        return None
    candidates = [
        a
        for a in agreements_overlapping(ctx.db, ctx.scope, org_id, on, on)
        if a.type == "block" or (a.type == "flat" and a.all_inclusive)
    ]
    return candidates[0].id if len(candidates) == 1 else None


def _agreement_on(ctx: Ctx, org_id: int | None, agreement_id: int | None, on: date) -> int | None:
    """Keep an inherited agreement only while it is in force on `on`; else the client's default."""
    a = get_agreement(ctx.db, ctx.scope, agreement_id) if agreement_id else None
    if a is not None and a.start_date <= on and (a.end_date is None or a.end_date >= on):
        return a.id
    return default_agreement_id(ctx, org_id, on)


# ---- SLA -----------------------------------------------------------------------------------
def recompute_sla(ctx: Ctx, ticket: Ticket) -> None:
    ticket.sla_first_response_due, ticket.sla_resolution_due = compute_due_dates(
        ticket, client_hours.Calendars(ctx).for_ticket(ticket)
    )


def _apply_status(ctx: Ctx, ticket: Ticket, new: str, named_id: int | None = None) -> None:
    """Move to a behaviour. Resolve the named status FIRST: a query between changing `status`
    and `status_id` would autoflush a half-updated row (the database trigger rejects that)."""
    old = ticket.status
    if named_id is None:
        keep = ticket.status_ref is not None and ticket.status_ref.behavior == new
        named_id = ticket.status_id if keep else repo.default_status(ctx.db, new).id
    if new == old:
        if named_id != ticket.status_id:
            ticket.status_id = named_id
        return
    t = now()
    was_stopped, will_stop = old in CLOCK_STOPPED, new in CLOCK_STOPPED
    if not was_stopped and will_stop:
        ticket.sla_paused_at = t
    elif was_stopped and not will_stop and ticket.sla_paused_at:
        ticket.sla_paused_minutes += business_minutes_between(
            ticket.sla_paused_at, t, client_hours.Calendars(ctx).for_ticket(ticket)
        )
        ticket.sla_paused_at = None
        recompute_sla(ctx, ticket)
    ticket.resolved_at = (
        t if new == "resolved" else (ticket.resolved_at if new == "closed" else None)
    )
    ticket.closed_at = t if new == "closed" else None
    ticket.status = new
    ticket.status_id = named_id
    if new == "resolved":  # after both columns agree: the survey queries autoflush
        from app import csat

        csat.maybe_request(ctx, ticket)


def _mark_first_response(ticket: Ticket) -> None:
    if ticket.first_responded_at is None:
        ticket.first_responded_at = now()


# ---- tickets -------------------------------------------------------------------------------
def create_ticket(
    ctx: Ctx,
    data: dict,
    *,
    source: str = "manual",
    requester_email: str | None = None,
    external_ref: str | None = None,
) -> Ticket:
    org_id = data.get("organization_id")
    if org_id is not None and repo.get_organization(ctx.db, ctx.scope, org_id) is None:
        raise NotFound("Organization not found")
    _check_org_refs(ctx, org_id, data.get("contact_id"), data.get("site_id"))
    _check_assignee(ctx, data.get("assignee_id"))
    if "agreement_id" in data:  # an explicit choice, null included
        agreement_id = data["agreement_id"]
        _check_agreement(ctx, org_id, agreement_id)
    else:
        agreement_id = default_agreement_id(ctx, org_id, _entry_date(ctx, None))
    queue = _active(ctx, Queue, data.get("queue_id"), "queue") or repo.get_default(ctx.db, Queue)
    priority = _active(ctx, Priority, data.get("priority_id"), "priority") or repo.get_default(
        ctx.db, Priority
    )
    if queue is None or priority is None:
        raise Conflict("No default queue/priority configured")
    _active(ctx, Category, data.get("category_id"), "category")
    type_id = data.get("type_id")
    _active(ctx, TicketType, type_id, "ticket type")
    custom_values = custom_fields.merge_values(
        ctx,
        type_id,
        {},
        data.get("custom_values"),
        enforce_required=type_id is not None,
        client_only=source == "portal",
    )

    fields = {
        k: v
        for k, v in data.items()
        if k
        in (
            "organization_id",
            "contact_id",
            "site_id",
            "category_id",
            "assignee_id",
            "subject",
            "description",
        )
    }
    ticket = Ticket(
        **fields,
        queue_id=queue.id,
        priority_id=priority.id,
        type_id=type_id,
        custom_values=custom_values,
        agreement_id=agreement_id,
        source=source,
        external_ref=external_ref,
        requester_email=requester_email,
        business_hours_id=client_hours.current_id(ctx, org_id),
        created_by_user_id=ctx.user.id if ctx.user else None,
    )
    ctx.db.add(ticket)
    ctx.db.flush()
    ctx.db.refresh(ticket)  # server defaults: number, created_at
    recompute_sla(ctx, ticket)
    ctx.db.flush()
    audit.record(
        ctx.db,
        ctx.user,
        "ticket.create",
        ticket,
        after=audit.snapshot(ticket),
        organization_id=ticket.organization_id,
        detail={"source": source},
    )
    if ticket.assignee_id:
        from app import notifications

        notifications.notify(
            ctx, ticket.assignee_id, ticket, "assigned", now().isoformat(), actor=ctx.user
        )
    from app import events

    # Read before emitting: a rule on ticket.created may assign the ticket, and that rule's own
    # ticket.assigned event is already emitted inside the rule run (so other rules skip it).
    created_assignee = ticket.assignee_id
    events.emit(ctx, "ticket.created", ticket)
    if created_assignee:
        events.emit(
            ctx, "ticket.assigned", ticket, changes={"assignee_id": [None, created_assignee]}
        )
    return ticket


def _propagate_org(ctx: Ctx, ticket: Ticket, org_id: int) -> None:
    for model in (TicketNote, Attachment, EmailMessage):
        ctx.db.execute(
            update(model).where(model.ticket_id == ticket.id).values(organization_id=org_id)
        )


def update_ticket(ctx: Ctx, ticket_id: int, data: dict) -> Ticket:
    ticket = repo.get_ticket(ctx.db, ctx.scope, ticket_id)
    if ticket is None:
        raise NotFound("Ticket not found")
    before = audit.snapshot(ticket)
    detail: dict = {}
    new_hours = False

    if "organization_id" in data and data["organization_id"] != ticket.organization_id:
        if ticket.organization_id is not None:
            raise Conflict("A ticket's organization can only be set while it is unmatched")
        if (
            data["organization_id"] is None
            or repo.get_organization(ctx.db, ctx.scope, data["organization_id"]) is None
        ):
            raise NotFound("Organization not found")
        ticket.organization_id = data["organization_id"]
        _propagate_org(ctx, ticket, ticket.organization_id)
        detail["triage"] = True
        if ticket.status not in ("resolved", "closed"):  # a finished clock is never restarted
            ticket.business_hours_id = client_hours.current_id(ctx, ticket.organization_id)
            new_hours = ticket.business_hours_id is not None
        if (
            "agreement_id" not in data
        ):  # matched to a client now: default its agreement as create does
            ticket.agreement_id = default_agreement_id(
                ctx, ticket.organization_id, _entry_date(ctx, None)
            )
    org_id = ticket.organization_id

    if "contact_id" in data or "site_id" in data:
        _check_org_refs(ctx, org_id, data.get("contact_id"), data.get("site_id"))
    if data.get("assignee_id") is not None:
        _check_assignee(ctx, data["assignee_id"])
    if data.get("queue_id") is not None:
        _active(ctx, Queue, data["queue_id"], "queue")
    if data.get("category_id") is not None:
        _active(ctx, Category, data["category_id"], "category")
    type_changed = "type_id" in data and data["type_id"] != ticket.type_id
    if data.get("type_id") is not None and type_changed:
        _active(ctx, TicketType, data["type_id"], "ticket type")
    new_type = data.get("type_id", ticket.type_id)
    new_values = None
    if type_changed or data.get("custom_values"):
        new_values = custom_fields.merge_values(
            ctx,
            new_type,
            ticket.custom_values,
            data.get("custom_values"),
            enforce_required=new_type is not None,
        )
    for required in ("queue_id", "priority_id", "subject"):
        if required in data and data[required] is None:
            raise Conflict(f"{required} cannot be cleared")
    if data.get("priority_id") is not None:
        _active(ctx, Priority, data["priority_id"], "priority")
    if "agreement_id" in data:  # applies to time logged from now on; existing time keeps its own
        _check_agreement(ctx, org_id, data["agreement_id"])

    for key in (
        "subject",
        "description",
        "contact_id",
        "site_id",
        "queue_id",
        "category_id",
        "assignee_id",
        "priority_id",
        "agreement_id",
    ):
        if key in data:
            setattr(ticket, key, data[key])
    if "type_id" in data:
        ticket.type_id = data["type_id"]
    if new_values is not None:
        ticket.custom_values = new_values
    ctx.db.flush()
    ctx.db.refresh(ticket)  # so ticket.priority reflects a changed priority_id
    if "priority_id" in data and data["priority_id"] != before["priority_id"]:
        recompute_sla(ctx, ticket)
    elif new_hours:
        first_due = ticket.sla_first_response_due
        recompute_sla(ctx, ticket)
        if ticket.first_responded_at is not None:  # that result is already final
            ticket.sla_first_response_due = first_due
    if data.get("status_id") is not None:
        named = repo.get_ticket_status(ctx.db, data["status_id"])
        if named is None or named.archived_at is not None:
            raise Conflict("That status does not exist or is archived")
        _apply_status(ctx, ticket, named.behavior, named.id)
    elif data.get("status") is not None:
        _apply_status(ctx, ticket, data["status"])
    if ticket.status == "new" and ticket.assignee_id and "assignee_id" in data:
        _apply_status(ctx, ticket, "open")  # picking up a new ticket opens it
    ctx.db.flush()
    ctx.db.refresh(ticket)
    audit.record(
        ctx.db,
        ctx.user,
        "ticket.triage" if detail else "ticket.update",
        ticket,
        before=before,
        after=audit.snapshot(ticket),
        organization_id=ticket.organization_id,
        detail=detail or None,
    )
    if ticket.assignee_id and ticket.assignee_id != before["assignee_id"]:
        from app import notifications

        notifications.notify(
            ctx, ticket.assignee_id, ticket, "assigned", now().isoformat(), actor=ctx.user
        )
    from app import events

    if ticket.assignee_id and ticket.assignee_id != before["assignee_id"]:
        events.emit(
            ctx,
            "ticket.assigned",
            ticket,
            changes={"assignee_id": [before["assignee_id"], ticket.assignee_id]},
        )
    if ticket.status != before["status"]:
        events.emit(
            ctx,
            "ticket.status_changed",
            ticket,
            changes={"status": [before["status"], ticket.status]},
        )
    if ticket.priority_id != before["priority_id"]:
        events.emit(
            ctx,
            "ticket.priority_changed",
            ticket,
            changes={"priority_id": [before["priority_id"], ticket.priority_id]},
        )
    return ticket


# ---- notes ---------------------------------------------------------------------------------
def recipient_for(ticket: Ticket) -> str | None:
    if ticket.contact is not None and ticket.contact.email:
        return ticket.contact.email
    return ticket.requester_email


def add_note(
    ctx: Ctx, ticket_id: int, body: str, visibility: str, send_email: bool = False
) -> TicketNote:
    """A note written by staff in the UI."""
    ticket = repo.get_ticket(ctx.db, ctx.scope, ticket_id)
    if ticket is None:
        raise NotFound("Ticket not found")
    if send_email and visibility != "customer":
        raise Conflict("Only customer-visible notes can be emailed")
    email = None
    if send_email:
        to = recipient_for(ticket)
        if not to:
            raise Conflict("This ticket has no contact email to send to")
        email = EmailMessage(
            direction="out",
            ticket_id=ticket.id,
            organization_id=ticket.organization_id,
            to_emails=[to],
            subject=f"[#{ticket.number}] {ticket.subject}"[:998],
            body_text=body,
            send_status="pending",
        )
        ctx.db.add(email)
        ctx.db.flush()
    note = TicketNote(
        ticket_id=ticket.id,
        organization_id=ticket.organization_id,
        author_user_id=ctx.user.id if ctx.user else None,
        # no author user and no author_email (add_note has none) means the system wrote it
        author_type="human" if ctx.user else "system",
        visibility=visibility,
        source="ui",
        body=body,
        email_message_id=email.id if email else None,
    )
    ctx.db.add(note)
    if visibility == "customer":
        _mark_first_response(ticket)
    ticket.updated_at = now()
    ctx.db.flush()
    audit.record(
        ctx.db,
        ctx.user,
        "ticket.note_add",
        note,
        after={"ticket_id": ticket.id, "visibility": visibility, "emailed": send_email},
        organization_id=ticket.organization_id,
    )
    return note


def system_note(ctx: Ctx, ticket: Ticket, body: str) -> TicketNote:
    """An internal note written by the system (no author, never emailed)."""
    note = TicketNote(
        ticket_id=ticket.id,
        organization_id=ticket.organization_id,
        author_user_id=None,
        author_type="system",
        visibility="internal",
        source="ui",
        body=body,
    )
    ctx.db.add(note)
    ticket.updated_at = now()
    ctx.db.flush()
    audit.record(
        ctx.db,
        ctx.user,
        "ticket.note",
        note,
        after={"ticket_id": ticket.id, "visibility": "internal", "emailed": False},
        organization_id=ticket.organization_id,
    )
    return note


def resolve_by_system(ctx: Ctx, ticket: Ticket) -> None:
    """Move a ticket to resolved on behalf of an automation (e.g. an RMM alert that cleared)."""
    before = audit.snapshot(ticket)
    _apply_status(ctx, ticket, "resolved")
    ctx.db.flush()
    ctx.db.refresh(ticket)
    audit.record(
        ctx.db,
        ctx.user,
        "ticket.update",
        ticket,
        before={"status": before["status"]},
        after={"status": ticket.status},
        organization_id=ticket.organization_id,
    )
    if ticket.status != before["status"]:
        from app import events

        events.emit(
            ctx,
            "ticket.status_changed",
            ticket,
            changes={"status": [before["status"], ticket.status]},
        )


# ---- time ----------------------------------------------------------------------------------
def _entry_date(ctx: Ctx, given: date | None) -> date:
    if given:
        return given
    return now().astimezone(calendar(ctx).tz).date()


def add_time(ctx: Ctx, ticket_id: int, data: dict) -> TimeEntry:
    ticket = repo.get_ticket(ctx.db, ctx.scope, ticket_id)
    if ticket is None:
        raise NotFound("Ticket not found")
    if ticket.organization_id is None:
        raise Conflict("Match the ticket to an organization before logging time")
    _active(ctx, WorkType, data["work_type_id"], "work type")
    user_id = data.get("user_id") or ctx.user.id
    if user_id != ctx.user.id:
        if ctx.user.role != "admin":
            raise Forbidden("Only admins can log time for someone else")
        target = repo.get_user(ctx.db, user_id)
        if target is None or not target.is_active:
            raise Conflict("Unknown or inactive user")
    work_date = _entry_date(ctx, data.get("work_date"))
    timesheets.assert_open(ctx, user_id, work_date)
    inc = repo.get_settings_row(ctx.db).billing_increment_minutes
    entry_type = data.get("entry_type") or "labour"
    if entry_type == "automation":
        data = {**data, "billable": False}
    if "agreement_id" in data:  # an explicit choice, null included
        agreement_id = data["agreement_id"]
        _check_agreement(ctx, ticket.organization_id, agreement_id)
    else:
        agreement_id = _agreement_on(ctx, ticket.organization_id, ticket.agreement_id, work_date)
    entry = TimeEntry(
        ticket_id=ticket.id,
        organization_id=ticket.organization_id,
        user_id=user_id,
        work_type_id=data["work_type_id"],
        work_date=work_date,
        minutes_actual=data["minutes"],
        billable=data["billable"],
        entry_type=entry_type,
        note=data.get("note"),
        minutes_billable=billable_minutes(data["minutes"], data["billable"], inc),
        agreement_id=agreement_id,
    )
    ctx.db.add(entry)
    ticket.updated_at = now()
    ctx.db.flush()
    audit.record(
        ctx.db,
        ctx.user,
        "time_entry.create",
        entry,
        after=audit.snapshot(entry),
        organization_id=entry.organization_id,
    )
    return entry


def _own_or_admin(ctx: Ctx, entry: TimeEntry) -> None:
    if entry.user_id != ctx.user.id and ctx.user.role != "admin":
        raise Forbidden("You can only change your own time entries")


def update_time(ctx: Ctx, entry_id: int, data: dict) -> TimeEntry:
    entry = repo.get_time_entry(ctx.db, ctx.scope, entry_id)
    if entry is None:
        raise NotFound("Time entry not found")
    _own_or_admin(ctx, entry)
    if entry.voided_at:
        raise Conflict("Voided time entries cannot be edited")
    if entry.invoice_line_id is not None:
        raise Conflict("This time is on an invoice and is locked")
    if entry.block_minutes_covered:
        # part of it was drawn from a block on an invoice; the rest is waiting on an hourly rate
        raise Conflict("This time is partly covered by a block on an invoice and is locked")
    if entry.entry_type == "automation" and data.get("billable"):
        raise HTTPException(status_code=422, detail="Automation time is never billable")
    timesheets.assert_open(ctx, entry.user_id, entry.work_date)
    if data.get("work_date"):
        timesheets.assert_open(ctx, entry.user_id, data["work_date"])
    if "agreement_id" in data:
        _check_agreement(ctx, entry.organization_id, data["agreement_id"])
    before = audit.snapshot(entry)
    if "agreement_id" in data:
        entry.agreement_id = data["agreement_id"]
    elif data.get("work_date") and entry.agreement_id is not None:
        entry.agreement_id = _agreement_on(
            ctx, entry.organization_id, entry.agreement_id, data["work_date"]
        )
    if data.get("work_type_id"):
        _active(ctx, WorkType, data["work_type_id"], "work type")
        entry.work_type_id = data["work_type_id"]
    for key, attr in (
        ("minutes", "minutes_actual"),
        ("work_date", "work_date"),
        ("billable", "billable"),
        ("note", "note"),
    ):
        if key in data and data[key] is not None:
            setattr(entry, attr, data[key])
    if "note" in data and data["note"] is None:
        entry.note = None
    inc = repo.get_settings_row(ctx.db).billing_increment_minutes
    entry.minutes_billable = billable_minutes(entry.minutes_actual, entry.billable, inc)
    ctx.db.flush()
    ctx.db.refresh(entry)
    audit.record(
        ctx.db,
        ctx.user,
        "time_entry.update",
        entry,
        before=before,
        after=audit.snapshot(entry),
        organization_id=entry.organization_id,
    )
    return entry


def void_time(ctx: Ctx, entry_id: int) -> TimeEntry:
    entry = repo.get_time_entry(ctx.db, ctx.scope, entry_id)
    if entry is None:
        raise NotFound("Time entry not found")
    _own_or_admin(ctx, entry)
    if entry.voided_at:
        raise Conflict("Already voided")
    if entry.invoice_line_id is not None:
        raise Conflict("This time is on an invoice and is locked")
    if entry.block_minutes_covered:
        raise Conflict("This time is partly covered by a block on an invoice and is locked")
    timesheets.assert_open(ctx, entry.user_id, entry.work_date)
    before = audit.snapshot(entry)
    entry.voided_at = now()
    ctx.db.flush()
    ctx.db.refresh(entry)
    audit.record(
        ctx.db,
        ctx.user,
        "time_entry.void",
        entry,
        before=before,
        after=audit.snapshot(entry),
        organization_id=entry.organization_id,
    )
    return entry


# ---- inbound-email helpers (used by the mail worker) ---------------------------------------
def reopen_on_customer_activity(ctx: Ctx, ticket: Ticket) -> None:
    """A customer wrote on the ticket: resume the SLA clock / reopen, and mark it touched."""
    if ticket.status in ("waiting_on_customer", "resolved", "closed"):
        _apply_status(ctx, ticket, "open")
    ticket.updated_at = now()


def customer_reply(
    ctx: Ctx, ticket: Ticket, body: str, author_email: str, email: EmailMessage
) -> TicketNote:
    """A customer's emailed reply on an existing ticket: note + reopen/resume if needed."""
    note = TicketNote(
        ticket_id=ticket.id,
        organization_id=ticket.organization_id,
        author_email=author_email,
        visibility="customer",
        source="email",
        body=body,
        email_message_id=email.id,
    )
    ctx.db.add(note)
    before_status = ticket.status
    reopen_on_customer_activity(ctx, ticket)
    ctx.db.flush()
    audit.record(
        ctx.db,
        ctx.user,
        "ticket.email_reply",
        note,
        after={"ticket_id": ticket.id, "from": author_email},
        organization_id=ticket.organization_id,
        detail={"status_before": before_status, "status_after": ticket.status},
    )
    if ticket.assignee_id:
        from app import notifications

        notifications.notify(
            ctx, ticket.assignee_id, ticket, "customer_reply", str(email.id), actor=None
        )
    from app import events

    events.emit(ctx, "ticket.customer_reply", ticket)
    return note


# ---- bulk -----------------------------------------------------------------------------------
def bulk_update(ctx: Ctx, ticket_ids: list[int], changes: dict) -> tuple[int, list[dict]]:
    """Apply the same change to many tickets. Each ticket goes through the normal update (so SLA,
    notifications and the per-ticket audit row all happen) inside its own savepoint: one bad
    ticket is reported and skipped, the rest still succeed."""
    if not changes:
        raise Conflict("Choose at least one change")
    updated, failed = 0, []
    for ticket_id in dict.fromkeys(ticket_ids):  # de-duplicate, keep order
        try:
            with ctx.db.begin_nested():
                update_ticket(ctx, ticket_id, dict(changes))
            updated += 1
        except (NotFound, Conflict, Forbidden) as exc:
            failed.append({"id": ticket_id, "error": str(exc)})
    audit.record(
        ctx.db,
        ctx.user,
        "ticket.bulk_update",
        None,
        detail={
            "ticket_ids": ticket_ids,
            "changes": changes,
            "updated": updated,
            "failed": len(failed),
        },
    )
    return updated, failed
