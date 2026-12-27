"""Queries for contracts and invoicing. Client-owned data always goes through Scope."""

from datetime import date

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.integrations import registry
from app.models import (
    Agreement,
    AgreementQuantityLog,
    Asset,
    AssetSource,
    BillingRun,
    Expense,
    Integration,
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
from app.scope import Scope


# ---- products / rates ----
def list_products(db: Session, include_archived: bool):
    stmt = select(Product)
    if not include_archived:
        stmt = stmt.where(Product.archived_at.is_(None))
    return list(db.execute(stmt.order_by(func.lower(Product.name), Product.id)).scalars())


def list_work_types(db: Session):
    return list(db.execute(select(WorkType).order_by(func.lower(WorkType.name))).scalars())


def list_org_rates(db: Session, scope: Scope, org_id: int):
    stmt = scope.apply(
        select(OrgWorkTypeRate).where(OrgWorkTypeRate.organization_id == org_id),
        OrgWorkTypeRate.organization_id,
    )
    return list(db.execute(stmt.order_by(OrgWorkTypeRate.work_type_id)).scalars())


def get_org_rate(db: Session, scope: Scope, org_id: int, work_type_id: int):
    stmt = scope.apply(
        select(OrgWorkTypeRate).where(
            OrgWorkTypeRate.organization_id == org_id, OrgWorkTypeRate.work_type_id == work_type_id
        ),
        OrgWorkTypeRate.organization_id,
    )
    return db.execute(stmt).scalar_one_or_none()


# ---- agreements ----
def list_agreements(db: Session, scope: Scope, *, org_id, active_on: date | None):
    stmt = scope.apply(select(Agreement), Agreement.organization_id)
    if org_id is not None:
        stmt = stmt.where(Agreement.organization_id == org_id)
    if active_on is not None:
        stmt = stmt.where(
            Agreement.start_date <= active_on,
            or_(Agreement.end_date.is_(None), Agreement.end_date >= active_on),
        )
    return list(
        db.execute(stmt.order_by(Agreement.organization_id, Agreement.id)).unique().scalars()
    )


def get_agreement(db: Session, scope: Scope, agreement_id: int) -> Agreement | None:
    stmt = scope.apply(
        select(Agreement).where(Agreement.id == agreement_id), Agreement.organization_id
    )
    return db.execute(stmt).unique().scalar_one_or_none()


def agreements_overlapping(db: Session, scope: Scope, org_id: int, start: date, end: date):
    stmt = scope.apply(
        select(Agreement).where(
            Agreement.organization_id == org_id,
            Agreement.start_date <= end,
            or_(Agreement.end_date.is_(None), Agreement.end_date >= start),
        ),
        Agreement.organization_id,
    )
    return list(db.execute(stmt.order_by(Agreement.id)).unique().scalars())


def block_agreement_for(
    db: Session, scope: Scope, org_id: int, start: date, end: date
) -> Agreement | None:
    """The client's block agreement in force at any point in [start, end]. At most one exists
    (overlapping blocks are refused when saved); the lowest id wins if that ever breaks."""
    stmt = scope.apply(
        select(Agreement).where(
            Agreement.organization_id == org_id,
            Agreement.type == "block",
            Agreement.start_date <= end,
            or_(Agreement.end_date.is_(None), Agreement.end_date >= start),
        ),
        Agreement.organization_id,
    )
    return db.execute(stmt.order_by(Agreement.id).limit(1)).unique().scalars().first()


def quantity_log(db: Session, scope: Scope, agreement_id: int):
    stmt = scope.apply(
        select(AgreementQuantityLog).where(AgreementQuantityLog.agreement_id == agreement_id),
        AgreementQuantityLog.organization_id,
    )
    return list(db.execute(stmt.order_by(AgreementQuantityLog.id.desc())).scalars())


# ---- charges ----
def list_charges(db: Session, scope: Scope, *, org_id, ticket_id, unbilled_only: bool):
    stmt = scope.apply(select(ProductCharge), ProductCharge.organization_id)
    if org_id is not None:
        stmt = stmt.where(ProductCharge.organization_id == org_id)
    if ticket_id is not None:
        stmt = stmt.where(ProductCharge.ticket_id == ticket_id)
    if unbilled_only:
        stmt = stmt.where(
            ProductCharge.invoice_line_id.is_(None), ProductCharge.voided_at.is_(None)
        )
    return list(db.execute(stmt.order_by(ProductCharge.id.desc())).scalars())


def get_charge(db: Session, scope: Scope, charge_id: int) -> ProductCharge | None:
    stmt = scope.apply(
        select(ProductCharge).where(ProductCharge.id == charge_id), ProductCharge.organization_id
    )
    return db.execute(stmt).scalar_one_or_none()


def unbilled_charges(db: Session, scope: Scope, org_id: int, through: date):
    stmt = scope.apply(
        select(ProductCharge).where(
            ProductCharge.organization_id == org_id,
            ProductCharge.invoice_line_id.is_(None),
            ProductCharge.voided_at.is_(None),
            ProductCharge.charged_on <= through,
        ),
        ProductCharge.organization_id,
    ).with_for_update()
    return list(db.execute(stmt.order_by(ProductCharge.charged_on, ProductCharge.id)).scalars())


def unbilled_expenses(db: Session, scope: Scope, org_id: int, through: date):
    """Billable expenses and mileage not yet invoiced. Timesheet approval does not matter here."""
    stmt = scope.apply(
        select(Expense).where(
            Expense.organization_id == org_id,
            Expense.billable.is_(True),
            Expense.invoice_line_id.is_(None),
            Expense.voided_at.is_(None),
            Expense.expense_date <= through,
        ),
        Expense.organization_id,
    ).with_for_update()
    return list(db.execute(stmt.order_by(Expense.expense_date, Expense.id)).scalars())


# ---- time ----
def _project_ticket_ids(project_id: int | None = None):
    stmt = select(Ticket.id).where(Ticket.project_id.is_not(None))
    if project_id is not None:
        stmt = stmt.where(Ticket.project_id == project_id)
    return stmt


def _not_all_inclusive():
    """Time attached to an all-inclusive flat agreement is covered by the fee: never invoiced.
    Unattached time (agreement_id NULL) keeps today's behaviour."""
    return or_(
        TimeEntry.agreement_id.is_(None),
        TimeEntry.agreement_id.not_in(
            select(Agreement.id).where(Agreement.type == "flat", Agreement.all_inclusive.is_(True))
        ),
    )


def unbilled_time(
    db: Session,
    scope: Scope,
    org_id: int,
    through: date,
    *,
    project_time: bool | None = None,
    project_id: int | None = None,
):
    """Billable, non-voided, not-yet-invoiced entries. FOR UPDATE: two people generating
    invoices at once cannot both pick up the same entries.
    project_time: None = every entry; False = only entries whose ticket is in no project (normal
    billing); True = only entries on project tickets, of `project_id` when it is given."""
    stmt = scope.apply(
        select(TimeEntry).where(
            TimeEntry.organization_id == org_id,
            # owner decision 2026-10-30: automation time is never invoiced
            TimeEntry.entry_type == "labour",
            TimeEntry.billable.is_(True),
            TimeEntry.voided_at.is_(None),
            TimeEntry.invoice_line_id.is_(None),
            TimeEntry.minutes_billable > 0,
            TimeEntry.work_date <= through,
            _not_all_inclusive(),
        ),
        TimeEntry.organization_id,
    ).with_for_update()
    if project_time is False:
        stmt = stmt.where(TimeEntry.ticket_id.not_in(_project_ticket_ids()))
    elif project_time is True:
        stmt = stmt.where(TimeEntry.ticket_id.in_(_project_ticket_ids(project_id)))
    return list(
        db.execute(
            stmt.order_by(TimeEntry.ticket_id, TimeEntry.work_type_id, TimeEntry.id)
        ).scalars()
    )


def block_candidates(
    db: Session, scope: Scope, agreement: Agreement, start: date, end: date
) -> list[TimeEntry]:
    """Unbilled time the block `agreement` can draw on: billable, not voided, not invoiced, work
    date inside [start, end], work type covered by blocks, ticket in no project (project time
    never draws down a block), attached to this block or to no agreement (time attached to any
    other agreement never draws it down). In consumption order (work date, then id).
    FOR UPDATE (time entries only), like unbilled_time."""
    stmt = scope.apply(
        select(TimeEntry)
        .join(WorkType, WorkType.id == TimeEntry.work_type_id)
        .where(
            TimeEntry.organization_id == agreement.organization_id,
            # owner decision 2026-10-30: automation time never draws down a block
            TimeEntry.entry_type == "labour",
            TimeEntry.billable.is_(True),
            TimeEntry.voided_at.is_(None),
            TimeEntry.invoice_line_id.is_(None),
            TimeEntry.minutes_billable > 0,
            TimeEntry.work_date >= start,
            TimeEntry.work_date <= end,
            WorkType.block_covered.is_(True),
            TimeEntry.ticket_id.not_in(_project_ticket_ids()),
            or_(TimeEntry.agreement_id.is_(None), TimeEntry.agreement_id == agreement.id),
        ),
        TimeEntry.organization_id,
    ).with_for_update(of=TimeEntry)
    return list(db.execute(stmt.order_by(TimeEntry.work_date, TimeEntry.id)).scalars())


def _run_bills_block(agreement: Agreement):
    """EXISTS: the outer BillingRun has a live (not void) invoice line billing this block."""
    return (
        select(InvoiceLine.id)
        .join(Invoice, Invoice.id == InvoiceLine.invoice_id)
        .where(
            Invoice.billing_run_id == BillingRun.id,
            Invoice.organization_id == agreement.organization_id,
            Invoice.status != "void",
            InvoiceLine.kind == "agreement",
            InvoiceLine.agreement_id == agreement.id,
            InvoiceLine.voided.is_(False),
        )
        .exists()
    )


def block_billed_months(db: Session, scope: Scope, agreement: Agreement, before: date) -> set:
    """-> period_start of every FINALIZED run before `before` that billed this block on a live
    invoice. Only these months accrue rollover: a month the client was not billed for (before the
    PSA was used, a draft or cancelled run, a voided invoice) carries nothing."""
    stmt = scope.apply(
        select(BillingRun.period_start)
        .join(Invoice, Invoice.billing_run_id == BillingRun.id)
        .where(
            Invoice.organization_id == agreement.organization_id,
            BillingRun.status == "finalized",
            BillingRun.period_start < before,
            _run_bills_block(agreement),
        )
        .distinct(),
        Invoice.organization_id,
    )
    return set(db.execute(stmt).scalars())


def block_minutes_used(db: Session, scope: Scope, agreement: Agreement, before: date) -> dict:
    """-> {run period_start: block minutes used} for the months before `before` whose run is
    FINALIZED and whose live invoice for the client bills this block. Used = block_minutes_covered
    of the client's entries in that month attached to this block or to no agreement. A voided
    invoice already reset its entries to 0, so it counts nothing.
    shortcut: two blocks of one client in the same month (one ending, one starting) would both
    count that month's unattached minutes; only the first block draws down today. Attribute
    per entry if overlapping-month blocks are ever billed side by side."""
    bills_block = _run_bills_block(agreement)
    stmt = scope.apply(
        select(BillingRun.period_start, func.sum(TimeEntry.block_minutes_covered))
        .join(
            BillingRun,
            (TimeEntry.work_date >= BillingRun.period_start)
            & (TimeEntry.work_date <= BillingRun.period_end),
        )
        .where(
            TimeEntry.organization_id == agreement.organization_id,
            TimeEntry.block_minutes_covered > 0,
            or_(TimeEntry.agreement_id.is_(None), TimeEntry.agreement_id == agreement.id),
            BillingRun.status == "finalized",
            BillingRun.period_start < before,
            bills_block,
        )
        .group_by(BillingRun.period_start),
        TimeEntry.organization_id,
    )
    return {row[0]: int(row[1]) for row in db.execute(stmt)}


def tickets_by_id(db: Session, scope: Scope, ids: set[int]) -> dict[int, Ticket]:
    if not ids:
        return {}
    stmt = scope.apply(select(Ticket).where(Ticket.id.in_(ids)), Ticket.organization_id)
    return {t.id: t for t in db.execute(stmt).unique().scalars()}


def orgs_with_billables(db: Session, scope: Scope, start: date, end: date) -> list[Organization]:
    """Organizations that could appear on a run: active agreement, unbilled time/charges, or
    an approved fixed-fee project whose fee is not billed yet."""
    ids: set[int] = set()
    ids |= {
        a.organization_id
        for a in list_agreements(db, scope, org_id=None, active_on=None)
        if a.start_date <= end and (a.end_date is None or a.end_date >= start)
    }
    t = scope.apply(
        select(TimeEntry.organization_id).where(
            # owner decision 2026-10-30: automation time is never invoiced
            TimeEntry.entry_type == "labour",
            TimeEntry.billable.is_(True),
            TimeEntry.voided_at.is_(None),
            TimeEntry.invoice_line_id.is_(None),
            TimeEntry.minutes_billable > 0,
            TimeEntry.work_date <= end,
            _not_all_inclusive(),
            # time on a project that was never approved is never billed
            TimeEntry.ticket_id.not_in(
                select(Ticket.id)
                .join(Project, Project.id == Ticket.project_id)
                .where(Project.approved_at.is_(None))
            ),
        ),
        TimeEntry.organization_id,
    ).distinct()
    ids |= {r[0] for r in db.execute(t)}
    fee = scope.apply(
        select(Project.organization_id).where(
            Project.billing_mode == "fixed_fee",
            Project.approved_at.is_not(None),
            Project.fixed_fee_invoice_line_id.is_(None),
        ),
        Project.organization_id,
    ).distinct()
    ids |= {r[0] for r in db.execute(fee)}
    c = scope.apply(
        select(ProductCharge.organization_id).where(
            ProductCharge.invoice_line_id.is_(None),
            ProductCharge.voided_at.is_(None),
            ProductCharge.charged_on <= end,
        ),
        ProductCharge.organization_id,
    ).distinct()
    ids |= {r[0] for r in db.execute(c)}
    e = scope.apply(
        select(Expense.organization_id).where(
            Expense.billable.is_(True),
            Expense.invoice_line_id.is_(None),
            Expense.voided_at.is_(None),
            Expense.expense_date <= end,
        ),
        Expense.organization_id,
    ).distinct()
    ids |= {r[0] for r in db.execute(e)}
    if not ids:
        return []
    stmt = select(Organization).where(Organization.id.in_(ids))
    return list(db.execute(stmt.order_by(func.lower(Organization.name))).scalars())


def billable_projects(db: Session, scope: Scope, org_id: int, project_id: int | None = None):
    """Projects whose money rules apply: approved (active, on hold, completed, or cancelled
    after approval). A draft, or a project cancelled before approval, bills nothing. FOR UPDATE
    so a run and "bill fixed fee now" cannot both bill one fee."""
    stmt = scope.apply(
        select(Project).where(
            Project.organization_id == org_id,
            Project.billing_mode.is_not(None),
            or_(
                Project.status.in_(("active", "on_hold", "completed")),
                (Project.status == "cancelled") & Project.approved_at.is_not(None),
            ),
        ),
        Project.organization_id,
    )
    if project_id is not None:
        stmt = stmt.where(Project.id == project_id)
    return list(db.execute(stmt.order_by(Project.id).with_for_update()).scalars())


def project_billed_cents(db: Session, scope: Scope, project_id: int) -> int:
    """Pre-tax cents billed on a project: non-voided lines on invoices that are not void."""
    stmt = scope.apply(
        select(func.coalesce(func.sum(InvoiceLine.amount_cents), 0))
        .join(Invoice, Invoice.id == InvoiceLine.invoice_id)
        .where(
            InvoiceLine.project_id == project_id,
            InvoiceLine.voided.is_(False),
            Invoice.status != "void",
        ),
        InvoiceLine.organization_id,
    )
    return int(db.execute(stmt).scalar_one())


# ---- invoices ----
def get_invoice(db: Session, scope: Scope, invoice_id: int, lock: bool = False):
    stmt = scope.apply(select(Invoice).where(Invoice.id == invoice_id), Invoice.organization_id)
    if lock:
        stmt = stmt.with_for_update(of=Invoice)
    return db.execute(stmt).unique().scalar_one_or_none()


def list_invoices(
    db: Session,
    scope: Scope,
    *,
    org_id,
    status,
    run_id,
    limit,
    offset,
    payment_filter=None,
    today=None,
):
    stmt = scope.apply(select(Invoice), Invoice.organization_id)
    if payment_filter:
        from app.payment_repo import filter_invoices

        stmt = filter_invoices(stmt, payment_filter, today)
    if org_id is not None:
        stmt = stmt.where(Invoice.organization_id == org_id)
    if status:
        stmt = stmt.where(Invoice.status == status)
    if run_id is not None:
        stmt = stmt.where(Invoice.billing_run_id == run_id)
    total = db.execute(
        select(func.count()).select_from(stmt.order_by(None).subquery())
    ).scalar_one()
    rows = db.execute(stmt.order_by(Invoice.id.desc()).limit(limit).offset(offset))
    return list(rows.unique().scalars()), total


def invoice_lines(db: Session, scope: Scope, invoice_id: int):
    stmt = scope.apply(
        select(InvoiceLine).where(InvoiceLine.invoice_id == invoice_id), InvoiceLine.organization_id
    )
    return list(db.execute(stmt.order_by(InvoiceLine.position, InvoiceLine.id)).scalars())


def get_line(db: Session, scope: Scope, line_id: int) -> InvoiceLine | None:
    stmt = scope.apply(
        select(InvoiceLine).where(InvoiceLine.id == line_id), InvoiceLine.organization_id
    )
    return db.execute(stmt).scalar_one_or_none()


# ---- runs ----
def list_runs(db: Session):
    return list(
        db.execute(
            select(BillingRun).order_by(BillingRun.period_start.desc(), BillingRun.id.desc())
        ).scalars()
    )


def get_run(db: Session, run_id: int, lock: bool = False) -> BillingRun | None:
    stmt = select(BillingRun).where(BillingRun.id == run_id)
    if lock:
        stmt = stmt.with_for_update()
    return db.execute(stmt).scalar_one_or_none()


def live_run_for_period(db: Session, start: date) -> BillingRun | None:
    return db.execute(
        select(BillingRun).where(BillingRun.period_start == start, BillingRun.status != "cancelled")
    ).scalar_one_or_none()


def run_invoices(db: Session, scope: Scope, run_id: int, include_void: bool = True):
    stmt = scope.apply(
        select(Invoice).where(Invoice.billing_run_id == run_id), Invoice.organization_id
    )
    if not include_void:
        stmt = stmt.where(Invoice.status != "void")
    return list(db.execute(stmt.order_by(Invoice.id)).unique().scalars())


def rmm_device_count(db: Session, scope: Scope, org_id: int) -> int:
    """Active (not retired) assets of this client that any RMM reports."""
    stmt = scope.apply(
        select(func.count(func.distinct(Asset.id)))
        .join(AssetSource, AssetSource.asset_id == Asset.id)
        .join(Integration, Integration.id == AssetSource.integration_id)
        .where(
            Asset.organization_id == org_id,
            Asset.retired_at.is_(None),
            Integration.kind.in_(registry.RMM_KINDS),
        ),
        Asset.organization_id,
    )
    return int(db.execute(stmt).scalar_one())


def invoice_number_taken(db: Session, number: str) -> bool:
    return db.execute(select(Invoice.id).where(Invoice.number == number)).first() is not None
