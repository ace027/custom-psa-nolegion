"""Invoice numbers: the format in Settings, and the counter behind it.

A format is letters, digits and dashes around one {NNNN} (as many N as the least digits wanted)
and, optionally, {YYYY} or {YY} for the invoice date's year. With a year the count restarts each
year; without one it never restarts. A format needs a letter, so that a bare number in a bank's
text, such as a check number, can never be mistaken for an invoice (app/bank_import.py). It is
kept in upper case, because people read INV-1 and inv-1 as the same invoice."""

import re

from sqlalchemy import select, text

from app import audit
from app import repositories as repo
from app.billing_repo import invoice_number_taken
from app.deps import Ctx
from app.errors import Conflict
from app.models import InvoiceCounter

CONTINUOUS = 0  # the counter row used by formats with no year
MAX_NUMBER = 99_999_999
_TOKEN = re.compile(r"\{(YYYY|YY|N{1,8})\}")


def validate(fmt: str) -> str:
    fmt = fmt.strip().upper()
    tokens = _TOKEN.findall(fmt)
    literal = _TOKEN.sub("", fmt)
    if not re.fullmatch(r"[A-Z0-9-]*", literal):
        raise Conflict("Use only letters, digits, dashes, {YYYY} or {YY}, and {NNNN}")
    if sum(t.startswith("N") for t in tokens) != 1:
        raise Conflict("The format needs {NNNN} once, for the number")
    if sum(t.startswith("Y") for t in tokens) > 1:
        raise Conflict("Use the year only once")
    if not re.search("[A-Z]", literal):
        raise Conflict("Add a letter, such as INV-, so a check number cannot look like an invoice")
    if fmt.startswith("CM-"):
        raise Conflict("CM- is used for credit memos")
    if len(render(fmt, 2000, MAX_NUMBER)) > 20:
        raise Conflict("That is too long: an invoice number can have at most 20 characters")
    return fmt


def render(fmt: str, year: int, n: int) -> str:
    def value(m: re.Match) -> str:
        token = m.group(1)
        if token.startswith("N"):
            return str(n).zfill(len(token))
        return f"{year:04d}"[-len(token) :]

    return _TOKEN.sub(value, fmt)


def _counter(fmt: str, year: int) -> int:
    return year if "{YY" in fmt else CONTINUOUS


def take(ctx: Ctx, year: int) -> str:
    """The next number. Gap-free: the counter row is locked by the UPSERT and rolls back with the
    surrounding transaction, so a failed finalize never burns a number. A number an older format
    already used is passed over."""
    fmt = repo.get_settings_row(ctx.db).invoice_number_format
    while True:
        n = ctx.db.execute(
            text(
                "INSERT INTO invoice_counters (year, last_number) VALUES (:y, 1) "
                "ON CONFLICT (year) DO UPDATE SET last_number = invoice_counters.last_number + 1 "
                "RETURNING last_number"
            ),
            {"y": _counter(fmt, year)},
        ).scalar_one()
        number = render(fmt, year, n)
        if not invoice_number_taken(ctx.db, number):
            return number


def current(ctx: Ctx, year: int) -> dict:
    fmt = repo.get_settings_row(ctx.db).invoice_number_format
    last = ctx.db.execute(
        select(InvoiceCounter.last_number).where(InvoiceCounter.year == _counter(fmt, year))
    ).scalar_one_or_none()
    n = (last or 0) + 1
    return dict(format=fmt, next_number=n, example=render(fmt, year, n))


def update(ctx: Ctx, year: int, fmt: str, next_number: int | None) -> dict:
    settings = repo.get_settings_row(ctx.db)
    before = current(ctx, year)
    settings.invoice_number_format = validate(fmt)
    ctx.db.flush()
    if next_number is not None:
        moved = ctx.db.execute(
            text(
                "INSERT INTO invoice_counters (year, last_number) VALUES (:y, :last) "
                "ON CONFLICT (year) DO UPDATE SET last_number = :last "
                "WHERE invoice_counters.last_number <= :last RETURNING last_number"
            ),
            {"y": _counter(settings.invoice_number_format, year), "last": next_number - 1},
        ).first()
        if moved is None:
            raise Conflict("The next number can only go up: lower ones may already be used")
    after = current(ctx, year)
    audit.record(
        ctx.db, ctx.user, "settings.invoice_numbering", settings, before=before, after=after
    )
    return after
