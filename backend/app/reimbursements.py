"""Paying people back for expenses: what is owed, recording that it was paid, and the payroll CSV.

This only keeps the record. The money is paid outside the PSA (payroll, a check). An expense is
owed once its week is approved, and is always owed at COST, never the marked-up client price.
Marking is all or nothing, so one payment is never half recorded."""

from datetime import date

from sqlalchemy import and_, func, select

from app import audit, expenses
from app import repositories as repo
from app import ticket_services as tsvc
from app.deps import Ctx
from app.errors import Conflict, NotFound
from app.models import Expense, Timesheet, User

LIST_LIMIT = 500


def _approved_week():
    return and_(
        Timesheet.user_id == Expense.user_id,
        Expense.expense_date >= Timesheet.week_start,
        Expense.expense_date <= Timesheet.week_start + 6,
        Timesheet.status == "approved",
    )


def _where(reimbursed: bool | None, start: date | None, end: date | None) -> list:
    """Reimbursed expenses stay listed even if their week is later returned."""
    if start and end and end < start:
        raise Conflict("The end date is before the start date")
    approved = select(Timesheet.id).where(_approved_week()).exists()
    owed = and_(Expense.reimbursed_on.is_(None), approved)
    paid = Expense.reimbursed_on.is_not(None)
    where = [
        Expense.reimbursable.is_(True),
        Expense.voided_at.is_(None),
        owed | paid if reimbursed is None else paid if reimbursed else owed,
    ]
    if start:
        where.append(Expense.expense_date >= start)
    if end:
        where.append(Expense.expense_date <= end)
    return where


def listing(ctx: Ctx, reimbursed: bool, start: date | None, end: date | None) -> dict:
    where = _where(reimbursed, start, end)
    count, total = ctx.db.execute(
        select(func.count(), func.coalesce(func.sum(Expense.amount_cents), 0))
        .select_from(Expense)
        .where(*where)
    ).one()
    order = (
        [Expense.reimbursed_on.desc(), Expense.id.desc()]
        if reimbursed
        else [func.lower(User.display_name), Expense.user_id, Expense.expense_date, Expense.id]
    )
    rows = ctx.db.execute(
        select(Expense)
        .join(User, User.id == Expense.user_id)
        .where(*where)
        .order_by(*order)
        .limit(LIST_LIMIT)
    ).scalars()
    return dict(
        items=[expenses.view(ctx, e) for e in rows], count=int(count), total_cents=int(total)
    )


def _locked(ctx: Ctx, expense_ids: list[int]) -> list[Expense]:
    ids = sorted(set(expense_ids))
    rows = list(
        ctx.db.execute(
            select(Expense)
            .where(Expense.id.in_(ids))
            .order_by(Expense.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        ).scalars()
    )
    if len(rows) != len(ids):
        raise NotFound("Expense not found")
    return rows


def _save(ctx: Ctx, rows: list[Expense], action: str, values: dict) -> dict:
    befores = [audit.snapshot(e) for e in rows]
    for e in rows:
        for key, value in values.items():
            setattr(e, key, value)
    ctx.db.flush()
    for e, before in zip(rows, befores, strict=True):
        ctx.db.refresh(e)
        audit.record(
            ctx.db,
            ctx.user,
            action,
            e,
            before=before,
            after=audit.snapshot(e),
            organization_id=e.organization_id,
        )
    return dict(count=len(rows), total_cents=sum(e.amount_cents for e in rows))


def mark(ctx: Ctx, expense_ids: list[int], day: date | None, reference: str | None) -> dict:
    today = tsvc._entry_date(ctx, None)
    day = day or today
    if day > today:
        raise Conflict("The payment date cannot be in the future")
    rows = _locked(ctx, expense_ids)
    for e in rows:
        name = f"{e.description} ({e.expense_date})"
        if e.voided_at:
            raise Conflict(f"{name} was voided")
        if not e.reimbursable:
            raise Conflict(f"{name} is not marked for reimbursement")
        if e.reimbursed_on is not None:
            raise Conflict(f"{name} was already reimbursed on {e.reimbursed_on}")
    approved = set(
        ctx.db.execute(
            select(Expense.id)
            .join(Timesheet, _approved_week())
            .where(Expense.id.in_([e.id for e in rows]))
        ).scalars()
    )
    for e in rows:
        if e.id not in approved:
            raise Conflict(f"{e.description} ({e.expense_date}) is not in an approved week")
    return _save(
        ctx,
        rows,
        "expense.reimburse",
        dict(
            reimbursed_on=day,
            reimbursed_at=tsvc.now(),
            reimbursed_by=ctx.user.id,
            reimbursement_reference=(reference or "").strip() or None,
        ),
    )


def undo(ctx: Ctx, expense_ids: list[int]) -> dict:
    """Recorded by mistake: the expenses are owed again."""
    rows = _locked(ctx, expense_ids)
    for e in rows:
        if e.reimbursed_on is None:
            raise Conflict(f"{e.description} ({e.expense_date}) is not marked as reimbursed")
    fields = ("reimbursed_on", "reimbursed_at", "reimbursed_by", "reimbursement_reference")
    return _save(ctx, rows, "expense.reimburse_undo", dict.fromkeys(fields))


def csv_rows(ctx: Ctx, start: date, end: date, include_reimbursed: bool) -> list[list]:
    """What payroll still has to pay. With `include_reimbursed`, also what was already paid, with
    its date in an extra last column."""
    where = _where(None if include_reimbursed else False, start, end)
    rows = list(ctx.db.execute(select(Expense).where(*where)).scalars())
    users = {x.user_id: repo.get_user(ctx.db, x.user_id) for x in rows}
    rows.sort(key=lambda x: (users[x.user_id].display_name.lower(), x.expense_date, x.id))
    return [
        [
            users[x.user_id].display_name,
            users[x.user_id].email,
            x.expense_date,
            "Mileage" if x.kind == "mileage" else (x.category.name if x.category else ""),
            x.description,
            f"{x.miles}" if x.miles is not None else "",
            x.amount_cents,
        ]
        + ([x.reimbursed_on or ""] if include_reimbursed else [])
        for x in rows
    ]
