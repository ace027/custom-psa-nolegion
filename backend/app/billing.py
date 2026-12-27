"""Contracts and invoicing rules. Read docs/PLAN.md section 6 for the billing math contract.

Key guarantees (each has tests):
  * money is integer cents; per-line rounding; totals are sums of lines (app/money.py)
  * a finalized invoice is immutable (also enforced by database triggers)
  * a billing run for a month can exist only once, so an agreement period is never billed twice
  * finalizing a run is all-or-nothing and numbers are gap-free per year
  * time and product charges are locked onto an invoice line; voiding releases them
"""

import calendar
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError

from app import audit, invoice_numbers
from app import repositories as repo
from app.billing_repo import (
    agreements_overlapping,
    billable_projects,
    block_billed_months,
    block_candidates,
    block_minutes_used,
    get_agreement,
    get_charge,
    get_invoice,
    get_line,
    get_org_rate,
    get_run,
    invoice_lines,
    list_work_types,
    live_run_for_period,
    orgs_with_billables,
    project_billed_cents,
    run_invoices,
    tickets_by_id,
    unbilled_charges,
    unbilled_expenses,
    unbilled_time,
)
from app.deps import Ctx
from app.errors import Conflict, NotFound
from app.models import (
    Agreement,
    AgreementQuantityLog,
    BillingRun,
    Expense,
    Invoice,
    InvoiceLine,
    Organization,
    OrgWorkTypeRate,
    Product,
    ProductCharge,
    Project,
    Ticket,
    TimeEntry,
    WorkType,
)
from app.money import format_money, hours, line_amounts, marked_up, round_cents, to_qty
from app.ticket_services import calendar as business_calendar
from app.ticket_services import now

MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def today(ctx: Ctx) -> date:
    return now().astimezone(business_calendar(ctx).tz).date()


def _org(ctx: Ctx, org_id: int) -> Organization:
    org = repo.get_organization(ctx.db, ctx.scope, org_id)
    if org is None:
        raise NotFound("Organization not found")
    return org


def _flush(ctx: Ctx, message: str) -> None:
    try:
        ctx.db.flush()
    except IntegrityError as exc:
        ctx.db.rollback()
        raise Conflict(message) from exc


def _apply(obj, data: dict) -> None:
    for key, value in data.items():
        setattr(obj, key, value)


# =========================================================================================
# Rates, tax and terms
# =========================================================================================
def update_work_type_billing(ctx: Ctx, work_type_id: int, data: dict) -> WorkType:
    wt = repo.get_lookup(ctx.db, WorkType, work_type_id)
    if wt is None:
        raise NotFound("Work type not found")
    before = audit.snapshot(wt)
    if "rate_cents" in data:
        wt.rate_cents = data["rate_cents"]
    if data.get("taxable") is not None:
        wt.taxable = data["taxable"]
    if data.get("block_covered") is not None:
        wt.block_covered = data["block_covered"]
    ctx.db.flush()
    ctx.db.refresh(wt)
    audit.record(
        ctx.db, ctx.user, "work_type.billing_update", wt, before=before, after=audit.snapshot(wt)
    )
    return wt


def update_org_billing(ctx: Ctx, org_id: int, data: dict) -> Organization:
    from app.notices import set_auto_send  # lazy: it imports this module

    org = _org(ctx, org_id)
    before = audit.snapshot(org)
    data = dict(data)
    set_auto_send(org, data.pop("auto_send_billing_emails", None))
    if "product_tax_rate_bp" in data:  # null is a real choice here: the same rate as the rest
        org.product_tax_rate_bp = data.pop("product_tax_rate_bp")
    _apply(org, {k: v for k, v in data.items() if v is not None})
    ctx.db.flush()
    ctx.db.refresh(org)
    audit.record(
        ctx.db,
        ctx.user,
        "organization.billing_update",
        org,
        before=before,
        after=audit.snapshot(org),
        organization_id=org.id,
    )
    return org


def set_org_rate(ctx: Ctx, org_id: int, work_type_id: int, rate_cents: int) -> OrgWorkTypeRate:
    _org(ctx, org_id)
    if repo.get_lookup(ctx.db, WorkType, work_type_id) is None:
        raise NotFound("Work type not found")
    rate = get_org_rate(ctx.db, ctx.scope, org_id, work_type_id)
    if rate is None:
        rate = OrgWorkTypeRate(
            organization_id=org_id, work_type_id=work_type_id, rate_cents=rate_cents
        )
        ctx.db.add(rate)
        ctx.db.flush()
        audit.record(
            ctx.db,
            ctx.user,
            "org_rate.set",
            rate,
            after=audit.snapshot(rate),
            organization_id=org_id,
        )
    else:
        before = audit.snapshot(rate)
        rate.rate_cents = rate_cents
        ctx.db.flush()
        ctx.db.refresh(rate)
        audit.record(
            ctx.db,
            ctx.user,
            "org_rate.set",
            rate,
            before=before,
            after=audit.snapshot(rate),
            organization_id=org_id,
        )
    return rate


def delete_org_rate(ctx: Ctx, org_id: int, work_type_id: int) -> None:
    rate = get_org_rate(ctx.db, ctx.scope, org_id, work_type_id)
    if rate is None:
        raise NotFound("No override for that work type")
    audit.record(
        ctx.db,
        ctx.user,
        "org_rate.delete",
        rate,
        before=audit.snapshot(rate),
        organization_id=org_id,
    )
    ctx.db.delete(rate)
    ctx.db.flush()


def hourly_rate(ctx: Ctx, org_id: int, wt: WorkType) -> int | None:
    override = get_org_rate(ctx.db, ctx.scope, org_id, wt.id)
    return override.rate_cents if override else wt.rate_cents


# =========================================================================================
# Products, agreements, one-off charges
# =========================================================================================
def create_product(ctx: Ctx, data: dict) -> Product:
    product = Product(**data)
    ctx.db.add(product)
    _flush(ctx, "An active product with that SKU already exists")
    audit.record(ctx.db, ctx.user, "product.create", product, after=audit.snapshot(product))
    return product


def update_product(ctx: Ctx, product_id: int, data: dict) -> Product:
    product = ctx.db.get(Product, product_id)
    if product is None:
        raise NotFound("Product not found")
    before = audit.snapshot(product)
    _apply(product, data)
    _flush(ctx, "An active product with that SKU already exists")
    ctx.db.refresh(product)
    audit.record(
        ctx.db, ctx.user, "product.update", product, before=before, after=audit.snapshot(product)
    )
    return product


def set_product_archived(ctx: Ctx, product_id: int, archived: bool) -> Product:
    product = ctx.db.get(Product, product_id)
    if product is None:
        raise NotFound("Product not found")
    before = audit.snapshot(product)
    product.archived_at = now() if archived else None
    _flush(ctx, "An active product with that SKU already exists")
    ctx.db.refresh(product)
    audit.record(
        ctx.db,
        ctx.user,
        "product.archive" if archived else "product.unarchive",
        product,
        before=before,
        after=audit.snapshot(product),
    )
    return product


class InvalidAgreement(ValueError):
    """An agreement's fields contradict each other (the API answers 422)."""


def _validate_agreement(ctx: Ctx, data: dict) -> None:
    """`data` is the agreement's full resulting state (type, block_minutes, dates, settings)."""
    if data.get("end_date") and data["end_date"] < data["start_date"]:
        raise Conflict("End date cannot be before the start date")
    if data.get("all_inclusive") and data["type"] != "flat":
        raise InvalidAgreement("All-inclusive applies only to flat-fee agreements")
    if data["type"] != "block" and (
        data.get("rollover", "expire") != "expire" or data.get("rollover_cap_minutes") is not None
    ):
        raise InvalidAgreement("Rollover of unused minutes applies only to block agreements")
    cap = data.get("rollover_cap_minutes")
    if cap is not None and cap <= 0:
        raise InvalidAgreement("The rollover cap must be a positive number of minutes")
    block_minutes = data.get("block_minutes")
    if data["type"] != "block":
        if block_minutes is not None:
            raise InvalidAgreement("Included hours apply only to block agreements")
        return
    if block_minutes is None or block_minutes <= 0:
        raise InvalidAgreement("A block agreement needs a positive number of included minutes")
    inc = repo.get_settings_row(ctx.db).billing_increment_minutes
    if block_minutes % inc:
        raise InvalidAgreement(
            f"Included minutes must be a multiple of the billing increment ({inc} minutes)"
        )


def _check_block_overlap(ctx: Ctx, data: dict, agreement_id: int | None = None) -> None:
    """At most one block agreement per client for any date (end_date NULL = open-ended)."""
    if data["type"] != "block":
        return
    org_id = data["organization_id"]
    # Serialize block edits per client so two simultaneous requests cannot both pass the check.
    ctx.db.execute(select(Organization.id).where(Organization.id == org_id).with_for_update())
    clash = [
        a
        for a in agreements_overlapping(
            ctx.db, ctx.scope, org_id, data["start_date"], data.get("end_date") or date.max
        )
        if a.type == "block" and a.id != agreement_id
    ]
    if clash:
        raise Conflict(
            f"This client already has a block agreement for these dates: {clash[0].name}"
        )


def monthly_amount_cents(a: Agreement) -> int:
    """Recurring monthly price before tax and proration. A block's price includes its hours."""
    if a.type == "block":
        return a.unit_price_cents
    return a.unit_price_cents * a.quantity


def create_agreement(ctx: Ctx, data: dict) -> Agreement:
    _org(ctx, data["organization_id"])
    _validate_agreement(ctx, data)
    if data["type"] in ("flat", "block"):
        data = {**data, "quantity": 1}
    _check_block_overlap(ctx, data)
    agreement = Agreement(**data)
    ctx.db.add(agreement)
    ctx.db.flush()
    ctx.db.add(
        AgreementQuantityLog(
            agreement_id=agreement.id,
            organization_id=agreement.organization_id,
            old_quantity=None,
            new_quantity=agreement.quantity,
            reason="Agreement created",
            changed_by=ctx.user.id if ctx.user else None,
        )
    )
    audit.record(
        ctx.db,
        ctx.user,
        "agreement.create",
        agreement,
        after=audit.snapshot(agreement),
        organization_id=agreement.organization_id,
    )
    ctx.db.refresh(agreement)
    return agreement


def update_agreement(ctx: Ctx, agreement_id: int, data: dict) -> Agreement:
    agreement = get_agreement(ctx.db, ctx.scope, agreement_id)
    if agreement is None:
        raise NotFound("Agreement not found")
    before = audit.snapshot(agreement)
    reason = data.pop("reason", None)
    # Leaving a type drops the settings that only apply to it, unless the request sets them.
    if data.get("type") not in (None, "block"):
        data.setdefault("block_minutes", None)
        data.setdefault("rollover", "expire")
        data.setdefault("rollover_cap_minutes", None)
    if data.get("type") not in (None, "flat"):
        data.setdefault("all_inclusive", False)
    state = {
        "organization_id": agreement.organization_id,
        "type": agreement.type,
        "block_minutes": agreement.block_minutes,
        "start_date": agreement.start_date,
        "end_date": agreement.end_date,
        "all_inclusive": agreement.all_inclusive,
        "rollover": agreement.rollover,
        "rollover_cap_minutes": agreement.rollover_cap_minutes,
    }
    clearable = ("end_date", "block_minutes", "rollover_cap_minutes")
    for key, value in data.items():
        if value is not None or key in clearable:  # these may be cleared explicitly
            state[key] = value
    # Validate before touching the row: a query below would autoflush it into a DB constraint.
    _validate_agreement(ctx, state)
    _check_block_overlap(ctx, state, agreement.id)
    for key, value in data.items():
        if value is not None or key in clearable:
            setattr(agreement, key, value)
    if agreement.type in ("flat", "block"):
        agreement.quantity = 1
    ctx.db.flush()
    if agreement.quantity != before["quantity"]:
        ctx.db.add(
            AgreementQuantityLog(
                agreement_id=agreement.id,
                organization_id=agreement.organization_id,
                old_quantity=before["quantity"],
                new_quantity=agreement.quantity,
                reason=reason,
                changed_by=ctx.user.id if ctx.user else None,
            )
        )
    ctx.db.flush()
    ctx.db.refresh(agreement)
    audit.record(
        ctx.db,
        ctx.user,
        "agreement.update",
        agreement,
        before=before,
        after=audit.snapshot(agreement),
        organization_id=agreement.organization_id,
        detail={"reason": reason} if reason else None,
    )
    return agreement


def create_charge(ctx: Ctx, data: dict) -> ProductCharge:
    org = _org(ctx, data["organization_id"])
    product = None
    if data.get("product_id") is not None:
        product = ctx.db.get(Product, data["product_id"])
        if product is None or product.archived_at:
            raise Conflict("Unknown or archived product")
    if data.get("ticket_id") is not None:
        ticket = repo.get_ticket(ctx.db, ctx.scope, data["ticket_id"])
        if ticket is None or ticket.organization_id != org.id:
            raise Conflict("Ticket does not belong to this organization")
    description = data.get("description") or (product.name if product else None)
    price = data.get("unit_price_cents")
    if price is None and product:
        price = product.unit_price_cents
    if not description or price is None:
        raise Conflict("A description and a price are required when no product is chosen")
    taxable = data.get("taxable")
    if taxable is None:
        taxable = product.taxable if product else False
    charge = ProductCharge(
        organization_id=org.id,
        product_id=data.get("product_id"),
        ticket_id=data.get("ticket_id"),
        description=description,
        quantity=to_qty(data["quantity"]),
        unit_price_cents=price,
        taxable=taxable,
        charged_on=data.get("charged_on") or today(ctx),
        created_by=ctx.user.id if ctx.user else None,
    )
    ctx.db.add(charge)
    ctx.db.flush()
    ctx.db.refresh(charge)
    audit.record(
        ctx.db,
        ctx.user,
        "charge.create",
        charge,
        after=audit.snapshot(charge),
        organization_id=org.id,
    )
    return charge


def void_charge(ctx: Ctx, charge_id: int) -> ProductCharge:
    charge = get_charge(ctx.db, ctx.scope, charge_id)
    if charge is None:
        raise NotFound("Charge not found")
    if charge.invoice_line_id is not None:
        raise Conflict("This charge is on an invoice; remove it from the draft or void the invoice")
    if charge.voided_at:
        raise Conflict("Already voided")
    before = audit.snapshot(charge)
    charge.voided_at = now()
    ctx.db.flush()
    ctx.db.refresh(charge)
    audit.record(
        ctx.db,
        ctx.user,
        "charge.void",
        charge,
        before=before,
        after=audit.snapshot(charge),
        organization_id=charge.organization_id,
    )
    return charge


# =========================================================================================
# Invoices (drafts)
# =========================================================================================
def _require_draft(invoice: Invoice) -> None:
    if invoice.status != "draft":
        raise Conflict(f"Invoice is {invoice.status}; only drafts can be changed")


def _touch_run(ctx: Ctx, invoice: Invoice) -> None:
    """Any change to a draft invoice in a run voids the review: it must be looked at again."""
    if invoice.billing_run_id is None:
        return
    run = get_run(ctx.db, invoice.billing_run_id, lock=True)
    if run and run.status == "reviewed":
        run.status, run.reviewed_at, run.reviewed_by = "draft", None, None
        ctx.db.flush()
        audit.record(
            ctx.db,
            ctx.user,
            "billing_run.review_invalidated",
            run,
            detail={"reason": "an invoice in the run was changed"},
        )


def recalc(ctx: Ctx, invoice: Invoice) -> None:
    lines = invoice_lines(ctx.db, ctx.scope, invoice.id)
    invoice.subtotal_cents = sum(line.amount_cents for line in lines)
    invoice.tax_cents = sum(line.tax_cents for line in lines)
    invoice.total_cents = invoice.subtotal_cents + invoice.tax_cents
    invoice.updated_at = now()
    ctx.db.flush()


def _add_line(
    ctx: Ctx,
    invoice: Invoice,
    kind: str,
    description: str,
    quantity: Decimal,
    unit_price_cents: int,
    tax_rate_bp: int,
    **extra,
) -> InvoiceLine:
    amount, tax = line_amounts(quantity, unit_price_cents, tax_rate_bp)
    position = len(invoice_lines(ctx.db, ctx.scope, invoice.id)) + 1
    line = InvoiceLine(
        invoice_id=invoice.id,
        organization_id=invoice.organization_id,
        position=position,
        kind=kind,
        description=description,
        quantity=quantity,
        unit_price_cents=unit_price_cents,
        amount_cents=amount,
        tax_rate_bp=tax_rate_bp,
        tax_cents=tax,
        **extra,
    )
    ctx.db.add(line)
    ctx.db.flush()
    return line


def _new_draft(ctx: Ctx, org: Organization, *, run=None, period=None, memo=None) -> Invoice:
    invoice = Invoice(
        organization_id=org.id,
        status="draft",
        billing_run_id=run.id if run else None,
        period_start=period[0] if period else None,
        period_end=period[1] if period else None,
        memo=memo,
        created_by=ctx.user.id if ctx.user else None,
    )
    ctx.db.add(invoice)
    ctx.db.flush()
    ctx.db.refresh(invoice)
    return invoice


def _month_bounds(day: date) -> tuple[date, date]:
    return day.replace(day=1), day.replace(day=calendar.monthrange(day.year, day.month)[1])


def _in_block_month(day: date, blocks: list[Agreement]) -> bool:
    """True when the calendar month of `day` overlaps any of the block agreements."""
    first, last = _month_bounds(day)
    return any(a.start_date <= last and (a.end_date is None or a.end_date >= first) for a in blocks)


def _pull_time(
    ctx: Ctx,
    invoice: Invoice,
    org: Organization,
    through: date,
    *,
    skip_block_months=False,
    handled: tuple[date, date] | None = None,
) -> list[str]:
    """Bill unbilled time as one line per ticket + work type. Each entry counts only the minutes
    a block did not cover (minutes_billable - block_minutes_covered); fully covered entries are
    skipped. Time on project tickets is left for _pull_projects (monthly run only).
    skip_block_months (ad-hoc invoices): covered-type time in a month overlapping one of the
    client's block agreements is left for the monthly run, which alone consumes blocks.
    handled: a (start, end) window whose block draw-down _pull_block has just done on this
    invoice; covered-type time inside it is billed (only its uncovered minutes), not held."""
    warnings: list[str] = []
    entries = unbilled_time(ctx.db, ctx.scope, org.id, through, project_time=False)
    entries = [e for e in entries if e.minutes_billable - e.block_minutes_covered > 0]
    if not entries:
        return warnings
    work_types = {wt.id: wt for wt in list_work_types(ctx.db)}
    if skip_block_months:
        blocks = [
            a
            for a in agreements_overlapping(ctx.db, ctx.scope, org.id, date.min, date.max)
            if a.type == "block"
        ]
        held = [
            e
            for e in entries
            if work_types[e.work_type_id].block_covered
            and _in_block_month(e.work_date, blocks)
            and not (handled and handled[0] <= e.work_date <= handled[1])
        ]
        if held:
            warnings.append(
                f"{len(held)} time entr{'y' if len(held) == 1 else 'ies'} in block-agreement "
                "months left for the monthly billing run"
            )
            held_ids = {e.id for e in held}
            entries = [e for e in entries if e.id not in held_ids]
        if not entries:
            return warnings
    tickets = tickets_by_id(ctx.db, ctx.scope, {e.ticket_id for e in entries})
    groups: dict[tuple[int, int], list[TimeEntry]] = {}
    for e in entries:
        groups.setdefault((e.ticket_id, e.work_type_id), []).append(e)
    for (ticket_id, wt_id), items in groups.items():
        wt = work_types[wt_id]
        rate = hourly_rate(ctx, org.id, wt)
        minutes = sum(e.minutes_billable - e.block_minutes_covered for e in items)
        if rate is None:
            warnings.append(
                f"No hourly rate for work type '{wt.name}': {len(items)} time "
                f"entr{'y' if len(items) == 1 else 'ies'} "
                f"({minutes} min) left unbilled"
            )
            continue
        t = tickets.get(ticket_id)
        label = _ticket_label(t, ticket_id)
        line = _add_line(
            ctx,
            invoice,
            "time",
            f"{label} ({wt.name}, hours)",
            hours(minutes),
            rate,
            org.tax_bp(wt.taxable),
        )
        for e in items:
            e.invoice_line_id = line.id
    return warnings


# Tickets that the software makes get a fixed title; the ticket number says which one it is
_LINE_TITLES = {"rmm": "Monitoring alert", "security": "Security work"}


def _ticket_label(ticket: Ticket | None, ticket_id: int) -> str:
    """How an invoice line names a ticket."""
    if ticket is None:
        return f"Ticket {ticket_id}"
    title = _LINE_TITLES.get(ticket.source, ticket.subject)
    return f"Ticket #{ticket.number}: {title}"


def _pull_charges(ctx: Ctx, invoice: Invoice, org: Organization, through: date) -> None:
    for charge in unbilled_charges(ctx.db, ctx.scope, org.id, through):
        line = _add_line(
            ctx,
            invoice,
            "product",
            charge.description,
            charge.quantity,
            charge.unit_price_cents,
            org.tax_bp(charge.taxable, "products"),
        )
        charge.invoice_line_id = line.id


def _pull_expenses(ctx: Ctx, invoice: Invoice, org: Organization, through: date) -> None:
    """Billable expenses become ordinary 'product' lines (quantity 1, unit price = cost plus
    markup), so freezing, tax and voiding behave exactly as for one-off charges."""
    for e in unbilled_expenses(ctx.db, ctx.scope, org.id, through):
        label = "Mileage" if e.kind == "mileage" else (e.category.name if e.category else "Expense")
        text = f"{label}: {e.description} ({e.expense_date.isoformat()})"
        if e.kind == "mileage":
            text += f", {e.miles} mi"
        line = _add_line(
            ctx,
            invoice,
            "product",
            text,
            Decimal(1),
            marked_up(e.amount_cents, e.markup_bp),
            org.tax_bp(e.taxable, "products"),
        )
        e.invoice_line_id = line.id


def _agreement_description(a: Agreement, period_start: date) -> str:
    month = f"{MONTHS[period_start.month - 1]} {period_start.year}"
    if a.type == "flat":
        return f"{a.name} ({month})"
    if a.type == "block":
        included = format(hours(a.block_minutes or 0).normalize(), "f")
        return f"{a.name} (block, {included} h included)"
    unit = "users" if a.type == "per_user" else "devices"
    return f"{a.name}: {a.quantity} {unit} x {format_money(a.unit_price_cents)} ({month})"


def proration_days(a: Agreement, start: date, end: date) -> tuple[int, int]:
    """-> (days_not_covered, days_in_month). Calendar days, inclusive, within the run month."""
    days = (end - start).days + 1
    first = max(a.start_date, start)
    last = min(a.end_date, end) if a.end_date else end
    covered = max((last - first).days + 1, 0)
    return days - covered, days


def proration_cents(a: Agreement, not_covered: int, days: int) -> int:
    """Credit for the uncovered days: round_half_up(quantity x unit price x not_covered / days)."""
    return round_cents(Decimal(a.quantity) * a.unit_price_cents * not_covered / days)


def block_included_minutes(a: Agreement, start: date, end: date, increment: int) -> int:
    """Included minutes of a block for the run month [start, end]: block_minutes prorated by
    the agreement's calendar days in the month, rounded DOWN to the billing increment. Integer
    arithmetic only; a full month gives block_minutes exactly."""
    not_covered, days = proration_days(a, start, end)
    covered_days = days - not_covered
    return (a.block_minutes * covered_days // days) // increment * increment


def carried_in(ctx: Ctx, a: Agreement, start: date, increment: int) -> int:
    """Unused block minutes rolled into the run month starting `start`. Computed, never stored:
    0 when the agreement expires unused minutes; when it rolls, walk the months from the
    agreement's start: carried(M+1) = min(cap, max(carried(M) + included(M) - used(M), 0)).
    Only months a finalized run billed this block on a live invoice count (block_billed_months):
    a month the client was not billed for (before the PSA, draft or cancelled run, voided
    invoice) neither accrues nor uses anything, so voiding and re-running flows through."""
    if a.rollover != "roll":
        return 0
    billed = block_billed_months(ctx.db, ctx.scope, a, start)
    used = block_minutes_used(ctx.db, ctx.scope, a, start)
    carried = 0
    month = a.start_date.replace(day=1)
    while month < start:
        first, last = _month_bounds(month)
        if first not in billed:
            month = last + timedelta(days=1)
            continue
        included = block_included_minutes(a, first, last, increment)  # 0 after end_date
        carried = max(carried + included - used.get(first, 0), 0)
        if a.rollover_cap_minutes is not None:
            carried = min(carried, a.rollover_cap_minutes)
        month = last + timedelta(days=1)
    return carried


def allocate_block(entries: list[tuple[int, int]], included: int) -> dict[int, int]:
    """entries: (entry_id, minutes_billable) already in consumption order (work_date, id).
    -> entry_id: minutes covered by the block (0 once it is used up). An entry crossing the end
    of the block is split by minutes."""
    remaining = included
    covered: dict[int, int] = {}
    for entry_id, minutes in entries:
        take = min(remaining, minutes)
        covered[entry_id] = take
        remaining -= take
    return covered


def _pull_block(
    ctx: Ctx, invoice: Invoice, org: Organization, start: date, end: date, block_line: InvoiceLine
) -> None:
    """Draw the run month's covered time down against the block. Every candidate gets its
    covered minutes recorded (overwriting any stale value); fully covered entries are linked to
    the block line, and the rest is left for _pull_time, which bills only uncovered minutes."""
    a = ctx.db.get(Agreement, block_line.agreement_id)
    if a is None or a.type != "block" or a.block_minutes is None:
        raise Conflict("The block agreement on this invoice has changed; cancel and redo the run")
    increment = repo.get_settings_row(ctx.db).billing_increment_minutes
    included = block_included_minutes(a, start, end, increment)
    carried = carried_in(ctx, a, start, increment)  # consumed first; the total is what matters
    # minutes this invoice's lines already drew from the block (non-zero when re-run on a draft)
    line_ids = [ln.id for ln in invoice_lines(ctx.db, ctx.scope, invoice.id)]
    already = 0
    if line_ids:
        already = ctx.db.execute(
            select(func.coalesce(func.sum(TimeEntry.block_minutes_covered), 0)).where(
                TimeEntry.invoice_line_id.in_(line_ids)
            )
        ).scalar_one()
    candidates = block_candidates(ctx.db, ctx.scope, a, start, end)
    covered = allocate_block(
        [(e.id, e.minutes_billable) for e in candidates], max(carried + included - already, 0)
    )
    for e in candidates:
        e.block_minutes_covered = covered[e.id]
        if covered[e.id] == e.minutes_billable:
            e.invoice_line_id = block_line.id
    used = already + sum(covered.values())
    carry_note = f" (incl. {_hours_text(carried)} h carried over)" if carried else ""
    block_line.description = (
        f"{a.name}: {_hours_text(carried + included)} h included{carry_note}, "
        f"{_hours_text(used)} h used"
    )
    ctx.db.flush()


def _pull_agreements(
    ctx: Ctx, invoice: Invoice, org: Organization, start: date, end: date
) -> tuple[list[str], InvoiceLine | None]:
    """-> (warnings, the block agreement's 'agreement' line or None)."""
    warnings = []
    block_line = None
    for a in agreements_overlapping(ctx.db, ctx.scope, org.id, start, end):
        if a.quantity == 0:
            warnings.append(f"Agreement '{a.name}' has quantity 0 and was not billed")
            continue
        rate = org.tax_bp(a.taxable)
        line = _add_line(
            ctx,
            invoice,
            "agreement",
            _agreement_description(a, start),
            Decimal(a.quantity),
            a.unit_price_cents,
            rate,
            agreement_id=a.id,
            period_start=start,
        )
        if a.type == "block" and block_line is None:
            block_line = line
        not_covered, days = proration_days(a, start, end)
        credit = proration_cents(a, not_covered, days) if not_covered else 0
        if credit:
            first = max(a.start_date, start)
            last = min(a.end_date, end) if a.end_date else end
            _add_line(
                ctx,
                invoice,
                "proration",
                f"Proration: {a.name}, {not_covered} of {days} days not covered "
                f"(active {first.isoformat()} to {last.isoformat()})",
                Decimal(1),
                -credit,
                rate,
                agreement_id=a.id,  # period_start stays NULL: the agreement line owns the period
            )
    return warnings, block_line


# ---- projects (docs/BILLING.md "Project billing", owner-approved PRF-002) ----
def _hours_text(minutes: int) -> str:
    return format(hours(minutes).normalize(), "f")


def _fee_line(ctx: Ctx, invoice: Invoice, org: Organization, project: Project) -> InvoiceLine:
    """The whole fixed fee as one 'project' line; marks the fee billed on the project."""
    line = _add_line(
        ctx,
        invoice,
        "project",
        f"Project: {project.name} (fixed fee)",
        Decimal(1),
        project.fixed_fee_cents,
        org.tax_bp(project.taxable),
        project_id=project.id,
    )
    project.fixed_fee_invoice_line_id = line.id
    ctx.db.flush()
    return line


def _zero_project_line(
    ctx: Ctx, invoice: Invoice, project: Project, items: list[TimeEntry], what: str
) -> InvoiceLine:
    """One $0 'project' line holding time that is not charged (covered by the fee, or over the
    T&M budget). Linking the entries marks them billed so they never bill twice."""
    minutes = sum(e.minutes_billable - e.block_minutes_covered for e in items)
    line = _add_line(
        ctx,
        invoice,
        "project",
        f"Project: {project.name}: {_hours_text(minutes)} h {what}",
        hours(minutes),
        0,
        0,
        project_id=project.id,
    )
    for e in items:
        e.invoice_line_id = line.id
    return line


def _bill_tm_time(
    ctx: Ctx,
    invoice: Invoice,
    org: Organization,
    project: Project,
    entries: list[TimeEntry],
    work_types: dict[int, WorkType],
) -> tuple[list[InvoiceLine], list[str]]:
    """The T&M cap. Groups (ticket number, work type id) are priced exactly as _pull_time
    prices them; a group that fits bills as a normal 'time' line, the group that crosses the
    budget bills exactly what remains, and everything after joins one $0 over-budget line."""
    warnings: list[str] = []
    lines: list[InvoiceLine] = []
    remaining = max(
        0, (project.budget_cents or 0) - project_billed_cents(ctx.db, ctx.scope, project.id)
    )
    tickets = tickets_by_id(ctx.db, ctx.scope, {e.ticket_id for e in entries})
    groups: dict[tuple[int, int], list[TimeEntry]] = {}
    for e in entries:
        t = tickets.get(e.ticket_id)
        groups.setdefault((t.number if t else e.ticket_id, e.work_type_id), []).append(e)
    over: list[TimeEntry] = []
    for number, wt_id in sorted(groups):
        items = groups[(number, wt_id)]
        wt = work_types[wt_id]
        rate = hourly_rate(ctx, org.id, wt)
        minutes = sum(e.minutes_billable - e.block_minutes_covered for e in items)
        if rate is None:
            warnings.append(
                f"No hourly rate for work type '{wt.name}': {len(items)} time "
                f"entr{'y' if len(items) == 1 else 'ies'} "
                f"({minutes} min) left unbilled"
            )
            continue
        if remaining <= 0:
            over += items
            continue
        t = tickets.get(items[0].ticket_id)
        label = _ticket_label(t, items[0].ticket_id)
        description = f"{label} ({wt.name}, hours)"
        tax_rate = org.tax_bp(wt.taxable)
        qty = hours(minutes)
        amount = line_amounts(qty, rate, tax_rate)[0]
        if amount <= remaining:
            line = _add_line(
                ctx, invoice, "time", description, qty, rate, tax_rate, project_id=project.id
            )
            remaining -= amount
        else:
            line = _add_line(
                ctx,
                invoice,
                "time",
                f"{description} (capped at the project budget)",
                Decimal(1),
                remaining,
                tax_rate,
                project_id=project.id,
            )
            remaining = 0
        lines.append(line)
        for e in items:
            e.invoice_line_id = line.id
    if over:
        lines.append(_zero_project_line(ctx, invoice, project, over, "over budget, not billed"))
    return lines, warnings


def _pull_projects(
    ctx: Ctx, invoice: Invoice, org: Organization, start: date, end: date
) -> list[str]:
    """Monthly run only (never create_invoice): the fixed fee once after approval, fee-covered
    time on a $0 line, and T&M time capped at the budget. Every line carries project_id."""
    warnings: list[str] = []
    projects = billable_projects(ctx.db, ctx.scope, org.id)
    if not projects:
        return warnings
    work_types = {wt.id: wt for wt in list_work_types(ctx.db)}
    for project in projects:
        entries = unbilled_time(
            ctx.db, ctx.scope, org.id, end, project_time=True, project_id=project.id
        )
        entries = [e for e in entries if e.minutes_billable - e.block_minutes_covered > 0]
        lines: list[InvoiceLine] = []
        if project.billing_mode == "fixed_fee":
            if project.fixed_fee_invoice_line_id is None:
                lines.append(_fee_line(ctx, invoice, org, project))
            if entries:
                lines.append(
                    _zero_project_line(ctx, invoice, project, entries, "covered by the fixed fee")
                )
        elif project.billing_mode == "tm" and entries:
            tm_lines, tm_warnings = _bill_tm_time(ctx, invoice, org, project, entries, work_types)
            lines += tm_lines
            warnings += [f"Project {project.name}: {w}" for w in tm_warnings]
        if not lines:
            continue
        ctx.db.flush()
        audit.record(
            ctx.db,
            ctx.user,
            "project.run_billed",
            project,
            organization_id=org.id,
            detail={
                "billing_run_id": invoice.billing_run_id,
                "invoice_id": invoice.id,
                "period": [start.isoformat(), end.isoformat()],
                "lines": [
                    {"id": ln.id, "kind": ln.kind, "amount_cents": ln.amount_cents} for ln in lines
                ],
                "billed_cents": sum(ln.amount_cents for ln in lines),
            },
        )
    return warnings


def bill_fixed_fee(ctx: Ctx, project_id: int) -> Invoice:
    """ "Bill fixed fee now": a draft one-off invoice holding only the fee line."""
    stmt = ctx.scope.apply(select(Project).where(Project.id == project_id), Project.organization_id)
    project = ctx.db.execute(stmt.with_for_update()).scalar_one_or_none()
    if project is None:
        raise NotFound("Project not found")
    if project.billing_mode != "fixed_fee":
        raise Conflict("Only a fixed-fee project has a fee to bill")
    if not billable_projects(ctx.db, ctx.scope, project.organization_id, project.id):
        raise Conflict("Approve the project before billing its fee")
    if project.fixed_fee_invoice_line_id is not None:
        raise Conflict("The fixed fee is already billed")
    org = _org(ctx, project.organization_id)
    invoice = _new_draft(ctx, org, memo=f"Project: {project.name} (fixed fee)")
    line = _fee_line(ctx, invoice, org, project)
    invoice.warnings = []
    recalc(ctx, invoice)
    audit.record(
        ctx.db,
        ctx.user,
        "invoice.create",
        invoice,
        after=audit.snapshot(invoice),
        organization_id=org.id,
    )
    audit.record(
        ctx.db,
        ctx.user,
        "project.fee_billed",
        project,
        organization_id=org.id,
        detail={
            "invoice_id": invoice.id,
            "invoice_line_id": line.id,
            "amount_cents": line.amount_cents,
            "tax_cents": line.tax_cents,
        },
    )
    return invoice


def create_invoice(ctx: Ctx, org_id: int, memo: str | None, include_unbilled: bool) -> Invoice:
    org = _org(ctx, org_id)
    invoice = _new_draft(ctx, org, memo=memo)
    warnings: list[str] = []
    if include_unbilled:
        through = today(ctx)
        warnings += _pull_time(ctx, invoice, org, through, skip_block_months=True)
        _pull_charges(ctx, invoice, org, through)
        _pull_expenses(ctx, invoice, org, through)
    invoice.warnings = warnings
    recalc(ctx, invoice)
    audit.record(
        ctx.db,
        ctx.user,
        "invoice.create",
        invoice,
        after=audit.snapshot(invoice),
        organization_id=org.id,
    )
    return invoice


def add_unbilled(ctx: Ctx, invoice_id: int) -> Invoice:
    invoice = get_invoice(ctx.db, ctx.scope, invoice_id, lock=True)
    if invoice is None:
        raise NotFound("Invoice not found")
    _require_draft(invoice)
    org, through = invoice.organization, today(ctx)
    handled = None
    block_line = next(
        (
            ln
            for ln in invoice_lines(ctx.db, ctx.scope, invoice.id)
            if ln.kind == "agreement"
            and ln.agreement_id
            and ln.period_start
            and (ag := ctx.db.get(Agreement, ln.agreement_id)) is not None
            and ag.type == "block"
        ),
        None,
    )
    if block_line is not None and invoice.period_start and invoice.period_end:
        # run invoice with a block: late-logged covered time draws down what is left of the
        # block before any overage bills
        handled = (invoice.period_start, invoice.period_end)
        _pull_block(ctx, invoice, org, handled[0], handled[1], block_line)
    # everything else in a block month is left for the run, which alone consumes blocks
    warnings = _pull_time(ctx, invoice, org, through, skip_block_months=True, handled=handled)
    _pull_charges(ctx, invoice, org, through)
    _pull_expenses(ctx, invoice, org, through)
    invoice.warnings = sorted(set(invoice.warnings) | set(warnings))
    recalc(ctx, invoice)
    _touch_run(ctx, invoice)
    audit.record(
        ctx.db,
        ctx.user,
        "invoice.add_unbilled",
        invoice,
        after={"total_cents": invoice.total_cents},
        organization_id=invoice.organization_id,
    )
    return invoice


def update_invoice(ctx: Ctx, invoice_id: int, data: dict) -> Invoice:
    invoice = get_invoice(ctx.db, ctx.scope, invoice_id, lock=True)
    if invoice is None:
        raise NotFound("Invoice not found")
    _require_draft(invoice)
    before = audit.snapshot(invoice)
    invoice.memo = data.get("memo")
    ctx.db.flush()
    _touch_run(ctx, invoice)
    audit.record(
        ctx.db,
        ctx.user,
        "invoice.update",
        invoice,
        before=before,
        after=audit.snapshot(invoice),
        organization_id=invoice.organization_id,
    )
    return invoice


def add_manual_line(ctx: Ctx, invoice_id: int, data: dict) -> InvoiceLine:
    invoice = get_invoice(ctx.db, ctx.scope, invoice_id, lock=True)
    if invoice is None:
        raise NotFound("Invoice not found")
    _require_draft(invoice)
    rate = invoice.organization.tax_bp(data["taxable"], data.get("tax_as") or "services")
    line = _add_line(
        ctx,
        invoice,
        "manual",
        data["description"],
        to_qty(data["quantity"]),
        data["unit_price_cents"],
        rate,
    )
    recalc(ctx, invoice)
    _touch_run(ctx, invoice)
    audit.record(
        ctx.db,
        ctx.user,
        "invoice.line_add",
        line,
        after=audit.snapshot(line),
        organization_id=invoice.organization_id,
        detail={"invoice_id": invoice.id},
    )
    return line


def _line_and_invoice(ctx: Ctx, line_id: int) -> tuple[InvoiceLine, Invoice]:
    line = get_line(ctx.db, ctx.scope, line_id)
    if line is None:
        raise NotFound("Invoice line not found")
    invoice = get_invoice(ctx.db, ctx.scope, line.invoice_id, lock=True)
    _require_draft(invoice)
    return line, invoice


def update_line(ctx: Ctx, line_id: int, data: dict) -> InvoiceLine:
    line, invoice = _line_and_invoice(ctx, line_id)
    before = audit.snapshot(line)
    for key in ("description", "unit_price_cents"):
        if data.get(key) is not None:
            setattr(line, key, data[key])
    if data.get("taxable") is not None:  # one of the client's rates, or none; never typed in
        org = invoice.organization
        tax_as = data.get("tax_as")
        if tax_as is None:  # not said: keep the product rate where the line already has it
            has_product_rate = line.tax_rate_bp > 0 and line.tax_rate_bp == org.product_tax_rate_bp
            tax_as = "products" if line.kind == "product" or has_product_rate else "services"
        line.tax_rate_bp = org.tax_bp(data["taxable"], tax_as)
    if data.get("quantity") is not None:
        line.quantity = to_qty(data["quantity"])
    if line.kind != "manual" and (line.quantity <= 0 or line.unit_price_cents < 0):
        raise Conflict("Only manual lines can be negative; add a manual credit line instead")
    line.amount_cents, line.tax_cents = line_amounts(
        line.quantity, line.unit_price_cents, line.tax_rate_bp
    )
    ctx.db.flush()
    recalc(ctx, invoice)
    _touch_run(ctx, invoice)
    ctx.db.refresh(line)
    audit.record(
        ctx.db,
        ctx.user,
        "invoice.line_update",
        line,
        before=before,
        after=audit.snapshot(line),
        organization_id=invoice.organization_id,
        detail={"invoice_id": invoice.id},
    )
    return line


def _release(ctx: Ctx, line_ids: list[int]) -> None:
    if not line_ids:
        return
    # a released fixed-fee line means the fee is no longer billed and can be billed again
    ctx.db.execute(
        update(Project)
        .where(Project.fixed_fee_invoice_line_id.in_(line_ids))
        .values(fixed_fee_invoice_line_id=None)
    )
    ctx.db.execute(
        update(TimeEntry)
        .where(TimeEntry.invoice_line_id.in_(line_ids))
        .values(invoice_line_id=None)
    )
    ctx.db.execute(
        update(ProductCharge)
        .where(ProductCharge.invoice_line_id.in_(line_ids))
        .values(invoice_line_id=None)
    )
    ctx.db.execute(
        update(Expense).where(Expense.invoice_line_id.in_(line_ids)).values(invoice_line_id=None)
    )


def delete_line(ctx: Ctx, line_id: int) -> None:
    line, invoice = _line_and_invoice(ctx, line_id)
    audit.record(
        ctx.db,
        ctx.user,
        "invoice.line_delete",
        line,
        before=audit.snapshot(line),
        organization_id=invoice.organization_id,
        detail={"invoice_id": invoice.id},
    )
    # the time/charges become billable again, with any block draw-down given back
    ctx.db.execute(
        update(TimeEntry)
        .where(TimeEntry.invoice_line_id == line.id, TimeEntry.block_minutes_covered > 0)
        .values(block_minutes_covered=0)
    )
    _release(ctx, [line.id])
    ctx.db.delete(line)
    ctx.db.flush()
    recalc(ctx, invoice)
    _touch_run(ctx, invoice)


# =========================================================================================
# Finalize / void
# =========================================================================================
def finalize_invoice(ctx: Ctx, invoice: Invoice, invoice_date: date | None = None) -> Invoice:
    _require_draft(invoice)
    lines = invoice_lines(ctx.db, ctx.scope, invoice.id)
    if not lines:
        raise Conflict("An invoice needs at least one line")
    recalc(ctx, invoice)
    if invoice.total_cents < 0:
        raise Conflict("The invoice total is negative; adjust the lines before finalizing")
    st = repo.get_settings_row(ctx.db)
    if not (st.company_name or "").strip():
        raise Conflict("Set your company name under Settings > Invoicing before finalizing")
    org = invoice.organization
    before = audit.snapshot(invoice)
    when = invoice_date or today(ctx)
    invoice.invoice_date = when
    invoice.terms_days = org.payment_terms_days
    invoice.due_date = when + timedelta(days=org.payment_terms_days)
    invoice.number = invoice_numbers.take(ctx, when.year)
    invoice.bill_to_name, invoice.bill_to_address = org.name, org.billing_address
    invoice.seller_name, invoice.seller_address = st.company_name, st.company_address
    invoice.footer, invoice.seller_logo_id = st.invoice_footer, st.logo_id
    invoice.status, invoice.finalized_at = "final", now()
    invoice.finalized_by = ctx.user.id if ctx.user else None
    ctx.db.flush()
    ctx.db.refresh(invoice)
    audit.record(
        ctx.db,
        ctx.user,
        "invoice.finalize",
        invoice,
        before=before,
        after=audit.snapshot(invoice),
        organization_id=invoice.organization_id,
    )
    if st.auto_prepare_invoice_emails:  # prepared for review only; a person approves the send
        from app.notices import prepare_invoice_email

        prepare_invoice_email(ctx, invoice.id, manual=False)
    return invoice


def finalize_invoice_by_id(ctx: Ctx, invoice_id: int, invoice_date: date | None) -> Invoice:
    invoice = get_invoice(ctx.db, ctx.scope, invoice_id, lock=True)
    if invoice is None:
        raise NotFound("Invoice not found")
    if invoice.billing_run_id is not None:
        run = get_run(ctx.db, invoice.billing_run_id)
        if run and run.status in ("draft", "reviewed"):
            raise Conflict("This invoice belongs to a billing run; finalize the run instead")
    return finalize_invoice(ctx, invoice, invoice_date)


def _reset_block_consumption(ctx: Ctx, invoice: Invoice, line_ids: list[int]) -> None:
    """Voiding gives back what the invoice drew from a block: block_minutes_covered goes to 0
    for (a) entries linked to its lines and (b) unlinked entries of the client in its billing
    period that still record covered minutes (a split entry whose overage could not be billed)."""
    if line_ids:
        ctx.db.execute(
            update(TimeEntry)
            .where(TimeEntry.invoice_line_id.in_(line_ids), TimeEntry.block_minutes_covered > 0)
            .values(block_minutes_covered=0)
        )
    if invoice.period_start is not None and invoice.period_end is not None:
        ctx.db.execute(
            update(TimeEntry)
            .where(
                TimeEntry.organization_id == invoice.organization_id,
                TimeEntry.invoice_line_id.is_(None),
                TimeEntry.block_minutes_covered > 0,
                TimeEntry.work_date >= invoice.period_start,
                TimeEntry.work_date <= invoice.period_end,
            )
            .values(block_minutes_covered=0)
        )


def void_invoice(ctx: Ctx, invoice_id: int, reason: str | None) -> Invoice:
    invoice = get_invoice(ctx.db, ctx.scope, invoice_id, lock=True)
    if invoice is None:
        raise NotFound("Invoice not found")
    if invoice.status == "void":
        raise Conflict("Already void")
    if invoice.status == "final":
        from app import payments  # local import: payments imports this module

        payments.ensure_can_void_invoice(ctx, invoice)
    if invoice.status == "final" and not (reason and len(reason.strip()) >= 3):
        raise Conflict("A reason is required to void a finalized invoice")
    was = invoice.status
    before = audit.snapshot(invoice)
    lines = invoice_lines(ctx.db, ctx.scope, invoice.id)
    invoice.status, invoice.voided_at, invoice.void_reason = "void", now(), reason
    invoice.voided_by = ctx.user.id if ctx.user else None
    ctx.db.flush()
    line_ids = [line.id for line in lines]
    _reset_block_consumption(ctx, invoice, line_ids)
    _release(ctx, line_ids)  # time and charges can be billed again
    for line in lines:
        line.voided = True  # frees the agreement period
    ctx.db.flush()
    ctx.db.refresh(invoice)
    if was == "draft":
        _touch_run(ctx, invoice)
    audit.record(
        ctx.db,
        ctx.user,
        "invoice.void",
        invoice,
        before=before,
        after=audit.snapshot(invoice),
        organization_id=invoice.organization_id,
        detail={"was": was, "reason": reason},
    )
    return invoice


# =========================================================================================
# Monthly billing runs
# =========================================================================================
def parse_period(period: str) -> tuple[date, date]:
    year, month = int(period[:4]), int(period[5:7])
    return date(year, month, 1), date(year, month, calendar.monthrange(year, month)[1])


def create_run(ctx: Ctx, period: str) -> BillingRun:
    start, end = parse_period(period)
    t = today(ctx)
    next_month = date(t.year + (t.month == 12), t.month % 12 + 1, 1)
    if start > next_month:
        raise Conflict("Billing runs can be created for the current or next month at most")
    if live_run_for_period(ctx.db, start):
        raise Conflict(f"A billing run for {period} already exists. Cancel it to start over")
    run = BillingRun(
        period_start=start,
        period_end=end,
        status="draft",
        created_by=ctx.user.id if ctx.user else None,
    )
    ctx.db.add(run)
    _flush(ctx, f"A billing run for {period} already exists")
    ctx.db.refresh(run)
    orgs = orgs_with_billables(ctx.db, ctx.scope, start, end)
    run_warnings: list[str] = []
    run_level: list[str] = []  # shown on the run itself (per-invoice ones live on invoices)
    for org in orgs:
        if org.archived_at:
            note = f"{org.name} is archived but has billable items; skipped"
            run_warnings.append(note)
            run_level.append(note)
            continue
        invoice = _new_draft(ctx, org, run=run, period=(start, end))
        warnings, block_line = _pull_agreements(ctx, invoice, org, start, end)
        if block_line is not None:
            _pull_block(ctx, invoice, org, start, end, block_line)
        warnings += _pull_time(ctx, invoice, org, end)
        _pull_charges(ctx, invoice, org, end)
        _pull_expenses(ctx, invoice, org, end)
        warnings += _pull_projects(ctx, invoice, org, start, end)
        if not invoice_lines(ctx.db, ctx.scope, invoice.id):
            # nothing billable after all (e.g. only rate-less time): keep it visible for review
            invoice.warnings = warnings + ["Nothing could be billed for this organization"]
            invoice.status, invoice.voided_at = "void", now()
            invoice.void_reason = "Nothing to bill"
            ctx.db.flush()
            run_warnings += [f"{org.name}: {w}" for w in invoice.warnings]
            continue
        invoice.warnings = warnings
        recalc(ctx, invoice)
        run_warnings += [f"{org.name}: {w}" for w in warnings]
    run.warnings = run_level
    ctx.db.flush()
    audit.record(
        ctx.db,
        ctx.user,
        "billing_run.create",
        run,
        after=audit.snapshot(run),
        detail={"period": period, "warnings": run_warnings},
    )
    return run


def run_warnings(ctx: Ctx, run: BillingRun) -> list[str]:
    out: list[str] = list(run.warnings or [])
    for inv in run_invoices(ctx.db, ctx.scope, run.id):
        out += [f"{inv.organization.name}: {w}" for w in inv.warnings]
    return out


def review_run(ctx: Ctx, run_id: int) -> BillingRun:
    run = get_run(ctx.db, run_id, lock=True)
    if run is None:
        raise NotFound("Billing run not found")
    if run.status != "draft":
        raise Conflict(f"Run is {run.status}; only a draft run can be marked reviewed")
    live = run_invoices(ctx.db, ctx.scope, run.id, include_void=False)
    if not live:
        raise Conflict("The run has no invoices to review")
    before = audit.snapshot(run)
    run.status, run.reviewed_at = "reviewed", now()
    run.reviewed_by = ctx.user.id if ctx.user else None
    ctx.db.flush()
    audit.record(
        ctx.db,
        ctx.user,
        "billing_run.review",
        run,
        before=before,
        after=audit.snapshot(run),
        detail={"invoices": len(live), "total_cents": sum(i.total_cents for i in live)},
    )
    return run


def finalize_run(ctx: Ctx, run_id: int, invoice_date: date | None) -> BillingRun:
    """All-or-nothing: if any invoice cannot be finalized, NOTHING is (the request rolls back)."""
    run = get_run(ctx.db, run_id, lock=True)
    if run is None:
        raise NotFound("Billing run not found")
    if run.status != "reviewed":
        raise Conflict("Review the run first: only a reviewed run can be finalized")
    before = audit.snapshot(run)
    invoices = run_invoices(ctx.db, ctx.scope, run.id, include_void=False)
    invoices.sort(key=lambda i: (i.organization.name.lower(), i.id))
    for inv in invoices:
        ctx.db.refresh(inv)
        try:
            finalize_invoice(ctx, inv, invoice_date)
        except Conflict as exc:
            raise Conflict(f"{inv.organization.name}: {exc}") from exc
    run.status, run.finalized_at = "finalized", now()
    run.finalized_by = ctx.user.id if ctx.user else None
    ctx.db.flush()
    audit.record(
        ctx.db,
        ctx.user,
        "billing_run.finalize",
        run,
        before=before,
        after=audit.snapshot(run),
        detail={"invoices": [i.number for i in invoices]},
    )
    return run


def cancel_run(ctx: Ctx, run_id: int) -> BillingRun:
    run = get_run(ctx.db, run_id, lock=True)
    if run is None:
        raise NotFound("Billing run not found")
    if run.status not in ("draft", "reviewed"):
        raise Conflict(f"A {run.status} run cannot be cancelled; void its invoices instead")
    before = audit.snapshot(run)
    run.status = "cancelled"  # first, so voiding the drafts doesn't churn the review state
    ctx.db.flush()
    for inv in run_invoices(ctx.db, ctx.scope, run.id, include_void=False):
        void_invoice(ctx, inv.id, "Billing run cancelled")
    audit.record(
        ctx.db, ctx.user, "billing_run.cancel", run, before=before, after=audit.snapshot(run)
    )
    return run
