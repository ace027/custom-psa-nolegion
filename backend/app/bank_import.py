"""Record payments from a bank's CSV export.

Two steps, and nothing is stored in between. `preview` reads the file and suggests a client and
invoice for each deposit; a person checks them; `import_rows` records the chosen ones through the
normal payment code, all or nothing.

The same file can be loaded twice without recording a deposit twice. A deposit is identified by
date, amount and reference. Two identical deposits in one file are both real, so what counts is
HOW MANY such payments exist, not whether one does.
"""

import csv
import io
import re
from collections import Counter
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation

from sqlalchemy import func, select

from app import payment_repo as prepo
from app.bank_import_schemas import MAX_CENTS
from app.billing import today
from app.deps import Ctx
from app.errors import Conflict
from app.models import Invoice, Organization, Payment
from app.money import format_money
from app.payments import create_payment

IMPORT_LOCK = 7_310_002  # pg_advisory_xact_lock key: one import at a time
MAX_DEPOSITS = 1000
SIMILAR_DAYS = 5
EARLIEST = date(2000, 1, 1)  # some systems write 0001-01-01 for "no date"

DATE_COLS = ("date", "posting date", "posted date", "post date", "transaction date")
AMOUNT_COLS = ("amount", "transaction amount")
CREDIT_COLS = ("credit", "credits", "credit amount", "deposit", "deposits", "deposit amount")
DESCRIPTION_COLS = ("description", "transaction description", "payee", "name", "memo", "details")
REFERENCE_COLS = (
    "check number",
    "check or slip #",
    "check #",
    "check no",
    "check no.",
    "reference",
    "reference number",
    "reference no.",
)
CHECK_COLS = REFERENCE_COLS[:5]
TYPE_COLS = ("type", "transaction type", "tran type", "trans type")  # "ACH Debit", "DEBIT_CARD"
# Control characters and stray surrogates: Postgres and JSON refuse them
UNPRINTABLE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]")


# ---- reading the file ------------------------------------------------------------------
def _find(header: list[str], names: tuple[str, ...]) -> int | None:
    return next((header.index(n) for n in names if n in header), None)


def _parse_date(raw: str) -> date | None:
    for fmt in ("%m/%d/%Y", "%Y-%m-%d", "%m/%d/%y", "%m-%d-%Y"):
        try:
            return datetime.strptime(raw.strip(), fmt).date()
        except ValueError:
            continue
    return None


def _parse_cents(raw: str) -> int | None:
    """'$1,234.50', '(12.00)', '-12', '12.00-' -> integer cents; None if it is not an amount."""
    s = raw.strip().replace("$", "").replace(",", "").replace(" ", "")
    negative = s.startswith(("-", "(")) or s.endswith("-")
    s = s.strip("()+-")
    if len(s) > 20 or not re.fullmatch(r"\d*\.?\d*", s):
        return None
    try:
        cents = Decimal(s) * 100
    except InvalidOperation:
        return None
    if cents != cents.to_integral_value():
        return None
    return -int(cents) if negative else int(cents)


def _is_direction_col(name: str) -> bool:
    """'Credit Debit Indicator', 'DR/CR', 'Debit or Credit': says which way the money went."""
    words = set(_words(name).split())
    return bool(words & {"debit", "dr", "d"}) and bool(words & {"credit", "cr", "c"})


def _direction(exact: list[str], types: list[str]) -> str | None:
    """'in', 'out', 'unclear', or None when the row does not say. A cell that is just Debit or
    Credit settles it; otherwise the words of a type such as 'ACH Debit' do."""
    said = {_words(x) for x in exact + types}
    out, into = bool(said & {"debit", "dr", "d"}), bool(said & {"credit", "cr", "c"})
    if not out and not into:
        words = set(" ".join(_words(x) for x in types).split())
        out = bool(words & {"debit", "dr", "withdrawal"})
        into = bool(words & {"credit", "cr", "deposit", "refund", "reversal"})
    if out and into:
        return "unclear"
    return "out" if out else "in" if into else None


def parse(text: str, on: date) -> tuple[list[dict], list[dict], int]:
    """-> (deposits, rows that could not be read, count of withdrawals)."""
    reader = csv.reader(io.StringIO(UNPRINTABLE.sub("", text.lstrip("\ufeff")), newline=""))
    try:
        rows = [(reader.line_num, row) for row in reader]
    except csv.Error as e:
        raise Conflict(f"This file is not a readable CSV: {e}") from None
    # Some banks put a few summary lines above the column headings
    for start, (_, row) in enumerate(rows[:20], start=1):  # noqa: B007 (used after the loop)
        header = [c.strip().lower() for c in row]
        d, a, c = (_find(header, n) for n in (DATE_COLS, AMOUNT_COLS, CREDIT_COLS))
        if d is not None and (a is not None or c is not None):
            break
    else:
        raise Conflict(
            "Could not find the column headings. The file needs a Date column and an Amount, "
            "Credit or Deposit column."
        )
    money_col = c if c is not None else a
    desc_col, ref_col = _find(header, DESCRIPTION_COLS), _find(header, REFERENCE_COLS)
    # With separate credit and debit columns, the column itself says which way the money went
    type_cols = [i for i, h in enumerate(header) if c is None and h in TYPE_COLS]
    exact_cols = [
        i for i, h in enumerate(header) if c is None and (h == "details" or _is_direction_col(h))
    ]
    is_check_col = ref_col is not None and header[ref_col] in CHECK_COLS

    deposits, skipped, withdrawals = [], [], 0
    for line, row in rows[start:]:
        cells = [x.strip() for x in row]
        if not any(cells):
            continue

        def cell(i: int | None, cells=cells) -> str:
            return cells[i] if i is not None and i < len(cells) else ""

        raw = cell(money_col)
        if not raw and c is not None:  # a debit row in a file with separate columns
            withdrawals += 1
            continue
        cents, when = _parse_cents(raw), _parse_date(cell(d))
        way = _direction([cell(i) for i in exact_cols], [cell(i) for i in type_cols])
        problem = None
        if cents is None:
            problem = f"Amount not understood: {raw[:40] or 'empty'}"
        elif cents <= 0 or way == "out":
            withdrawals += 1
            continue
        elif way == "unclear":
            problem = "The row says both debit and credit"
        elif cents > MAX_CENTS:
            problem = f"Amount too large: {raw[:40]}"
        elif when is None:
            problem = f"Date not understood: {cell(d)[:40] or 'empty'}"
        elif when < EARLIEST:
            problem = f"Date too old: {when.isoformat()}"
        elif when > on:
            problem = f"Dated in the future: {when.isoformat()}"
        if problem:
            skipped.append({"line": line, "reason": problem})
        else:
            description, number = " ".join(cell(desc_col).split()), cell(ref_col)
            check = (is_check_col and number) or re.search(r"\bche(ck|que)\b", description, re.I)
            deposits.append(
                {
                    "line": line,
                    "received_on": when,
                    "amount_cents": cents,
                    "method": "check" if check else "ach",
                    "reference": (number or description)[:200],
                    "description": description[:2000],
                }
            )
    if len(deposits) > MAX_DEPOSITS:
        raise Conflict(f"This file has more than {MAX_DEPOSITS} deposits; split it by date")
    return deposits, skipped, withdrawals


# ---- matching --------------------------------------------------------------------------
def _key(row) -> tuple:
    return row["received_on"], row["amount_cents"], row["reference"]


def _recorded(ctx: Ctx, first: date, last: date) -> list[Payment]:
    stmt = ctx.scope.apply(select(Payment), Payment.organization_id).where(
        Payment.status == "active", Payment.received_on.between(first, last)
    )
    return list(ctx.db.execute(stmt).unique().scalars())


def _count_same(payments: list[Payment]) -> Counter:
    return Counter((p.received_on, p.amount_cents, p.reference or "") for p in payments)


def _open_invoices(ctx: Ctx, org_ids: set[int] | None = None, *, lock: bool = False):
    """Final invoices that owe money, oldest due first. `lock` takes the row locks in id order,
    like every other payment path, before balances are read."""
    base = ctx.scope.apply(select(Invoice), Invoice.organization_id).where(
        Invoice.status == "final"
    )
    if org_ids is not None:
        base = base.where(Invoice.organization_id.in_(org_ids))
    if lock:
        ctx.db.execute(
            base.where(prepo.balance_expr() > 0).order_by(Invoice.id).with_for_update(of=Invoice)
        ).unique().all()
    invoices = list(
        ctx.db.execute(base.where(prepo.balance_expr() > 0).order_by(Invoice.due_date, Invoice.id))
        .unique()
        .scalars()
    )
    amounts = prepo.amounts_for(ctx.db, [i.id for i in invoices])
    return invoices, {i.id: i.total_cents - sum(amounts[i.id]) for i in invoices}


def _words(text: str) -> str:
    return " ".join(re.sub(r"[^a-z0-9]+", " ", text.lower()).split())


def _issued_numbers(ctx: Ctx) -> set[str]:
    """Every invoice number ever used, paid and voided ones included, as `_words`."""
    stmt = ctx.scope.apply(select(Invoice.number), Invoice.organization_id)
    return {_words(n) for n in ctx.db.execute(stmt.where(Invoice.number.is_not(None))).scalars()}


def _numbers_in(text: str, issued: set[str]) -> set[str]:
    """The invoice numbers a text names. Formats can be mixed, so one number may sit inside
    another: in "INV-2026-0001", INV-2026 is not named when INV-2026-0001 exists."""
    words = text.split()
    longest = max((n.count(" ") + 1 for n in issued), default=0)
    spans = [
        (a, b)
        for a in range(len(words))
        for b in range(a + 1, min(a + longest, len(words)) + 1)
        if " ".join(words[a:b]) in issued
    ]
    return {
        " ".join(words[a:b])
        for a, b in spans
        if not any(c <= a and b <= d and (c, d) != (a, b) for c, d in spans)
    }


def _suggest(
    deposit: dict, clients, invoices, balances, issued: set[str]
) -> tuple[str, int | None, int | None]:
    """-> (why, client id, invoice id). Suggests nothing when two answers fit equally well."""
    text = f" {_words(deposit['description'] + ' ' + deposit['reference'])} "
    amount = deposit["amount_cents"]
    owing = [i for i in invoices if balances[i.id] > 0]
    numbers = _numbers_in(text, issued)
    named = [i for i in owing if _words(i.number) in numbers]
    if len(named) == 1:
        return "invoice_number", named[0].organization_id, named[0].id
    if named and len({i.organization_id for i in named}) == 1:  # pays several: oldest first
        return "invoice_number", named[0].organization_id, None

    names = [(o, _words(o.name)) for o in clients]
    hits = [(o, n) for o, n in names if len(n) >= 4 and f" {n} " in text]
    # "Acme" also matches inside "Acme Dental"; keep only the longest names
    hits = [(o, n) for o, n in hits if not any(n != m and f" {n} " in f" {m} " for _, m in hits)]
    exact = [i for i in owing if balances[i.id] == amount]
    if len(hits) == 1:
        org = hits[0][0]
        own = [i for i in exact if i.organization_id == org.id]
        if own:  # equal invoices of one client: pay the older
            return "name_and_amount", org.id, own[0].id
        return "name", org.id, None
    if not hits and len(exact) == 1:
        return "amount", exact[0].organization_id, exact[0].id
    return "none", None, None


def preview(ctx: Ctx, text: str) -> dict:
    deposits, skipped, withdrawals = parse(text, today(ctx))
    clients = list(
        ctx.db.execute(
            ctx.scope.apply(select(Organization), Organization.id)
            .where(Organization.archived_at.is_(None))
            .order_by(func.lower(Organization.name))
        ).scalars()
    )
    active = {o.id for o in clients}
    invoices, balances = _open_invoices(ctx)
    invoices = [i for i in invoices if i.organization_id in active]
    issued = _issued_numbers(ctx)
    listed = [
        dict(
            id=i.id,
            number=i.number,
            organization_id=i.organization_id,
            due_date=i.due_date,
            balance_cents=balances[i.id],
        )
        for i in invoices
    ]
    recorded: list[Payment] = []
    if deposits:
        days = [d["received_on"] for d in deposits]
        gap = timedelta(days=SIMILAR_DAYS)
        recorded = _recorded(ctx, min(days) - gap, max(days) + gap)
    same, seen, out = _count_same(recorded), Counter(), []
    imported_keys = {_key(d) for d in deposits}
    for d in deposits:
        seen[_key(d)] += 1
        already = seen[_key(d)] <= same[_key(d)]
        why, org_id, invoice_id = (
            ("none", None, None) if already else _suggest(d, clients, invoices, balances, issued)
        )
        if invoice_id is not None:  # a later deposit cannot be matched to what this one pays
            balances[invoice_id] -= min(d["amount_cents"], balances[invoice_id])
        similar = next(
            (
                p
                for p in recorded
                if p.amount_cents == d["amount_cents"]
                and abs((p.received_on - d["received_on"]).days) <= SIMILAR_DAYS
                and (p.received_on, p.amount_cents, p.reference or "") not in imported_keys
            ),
            None,
        )
        out.append(
            {
                **d,
                "match": why,
                "organization_id": org_id,
                "invoice_id": invoice_id,
                "already_recorded": already,
                "similar_payment": (
                    f"{format_money(similar.amount_cents)} from {similar.organization.name} "
                    f"on {similar.received_on.isoformat()}"
                    if similar and not already
                    else None
                ),
                "same_recorded": same[_key(d)],
            }
        )
    return dict(
        deposits=out,
        skipped=skipped,
        withdrawals=withdrawals,
        clients=[dict(id=o.id, name=o.name) for o in clients],
        invoices=listed,
    )


# ---- recording -------------------------------------------------------------------------
def import_rows(ctx: Ctx, rows: list[dict]) -> dict:
    ctx.db.execute(select(func.pg_advisory_xact_lock(IMPORT_LOCK)))
    days = [r["received_on"] for r in rows]
    same = _count_same(_recorded(ctx, min(days), max(days)))
    if any(same[_key(r)] != r["same_recorded"] for r in rows):
        raise Conflict(
            "Some of these deposits were recorded after you loaded the file. "
            "Load it again to see what is left."
        )
    invoices, balances = _open_invoices(ctx, {r["organization_id"] for r in rows}, lock=True)
    by_id = {i.id: i for i in invoices}
    ids, applied_total = [], 0
    for r in rows:
        if r["apply_to"] == "invoice":
            chosen = by_id.get(r["invoice_id"])
            if chosen is None or chosen.organization_id != r["organization_id"]:
                raise Conflict(
                    "A chosen invoice is no longer open for that client. Load the file again."
                )
            targets = [chosen]
            if balances[chosen.id] == 0:
                raise Conflict(f"More than one deposit pays all of invoice {chosen.number}")
        elif r["apply_to"] == "oldest":
            targets = [i for i in invoices if i.organization_id == r["organization_id"]]
        else:
            targets = []
        left, applications = r["amount_cents"], []
        for i in targets:
            take = min(left, balances[i.id])
            if take > 0:
                applications.append({"invoice_id": i.id, "amount_cents": take})
                balances[i.id] -= take
                left -= take
        payment = create_payment(
            ctx,
            dict(
                organization_id=r["organization_id"],
                amount_cents=r["amount_cents"],
                received_on=r["received_on"],
                method=r["method"],
                reference=r["reference"] or None,
                notes=f"Bank import: {r['description']}".rstrip(": "),
                applications=applications,
            ),
        )
        ids.append(payment.id)
        applied_total += r["amount_cents"] - left
    return dict(
        payment_ids=ids,
        total_cents=sum(r["amount_cents"] for r in rows),
        applied_cents=applied_total,
    )
