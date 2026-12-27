"""Quote pipeline report: what happened to the quotes sent in a period (docs/REPORTS.md).

Population  quotes first sent in the range (business time zone dates), by month sent.
Outcome  accepted, declined, expired (past its valid-until date with no answer, even if it was
  cancelled or revised after that), open (sent, still valid), withdrawn (cancelled or revised while
  still valid). A revision is counted on its own when it is sent.
win_bp = accepted / (accepted + declined + expired); null when none has ended. Open and withdrawn
  quotes are left out.
Money  integer cents per month. A quote for new business counts its full price; one that reprices
  an agreement counts only the change from that agreement's price, so it can be negative.
median_days  whole days from sending to the client's answer (accepted or declined).
"""

from datetime import date

from sqlalchemy import select

from app import reports
from app.billing import monthly_amount_cents, today
from app.deps import Ctx
from app.models import Agreement, Quote
from app.report_metrics import _bounds, bp, pct, percentile
from app.ticket_services import calendar

OUTCOMES = ("open", "accepted", "declined", "expired", "withdrawn")


def _outcome(quote: Quote, on: date, tz) -> str:
    if quote.status in ("accepted", "declined"):
        return quote.status
    # A cancelled quote is final, so its last update is when it was cancelled.
    ended = on if quote.status == "sent" else quote.updated_at.astimezone(tz).date()
    if quote.valid_until is not None and quote.valid_until < ended and not quote.signature:
        return "expired"
    return "open" if quote.status == "sent" else "withdrawn"


def _old_prices(ctx: Ctx, found: list[Quote]) -> dict[int, int]:
    """Monthly price of each agreement that a found quote reprices."""
    ids = {q.agreement_id for q in found if q.kind == "reprice"}
    stmt = ctx.scope.apply(select(Agreement), Agreement.organization_id).where(
        Agreement.id.in_(ids)
    )
    return {a.id: monthly_amount_cents(a) for a in ctx.db.execute(stmt).unique().scalars()}


def _row(label: str, quotes: list[tuple[Quote, str]], old: dict[int, int], tz) -> dict:
    def added(outcome: str) -> int:
        return sum(
            q.final_price_cents - (old.get(q.agreement_id, 0) if q.kind == "reprice" else 0)
            for q, x in quotes
            if x == outcome
        )

    counts = {o: sum(1 for _, x in quotes if x == o) for o in OUTCOMES}
    days = sorted(
        (q.decided_at.astimezone(tz).date() - q.sent_at.astimezone(tz).date()).days
        for q, x in quotes
        if x in ("accepted", "declined") and q.decided_at
    )
    return dict(
        month=label,
        sent=len(quotes),
        **counts,
        open_cents=added("open"),
        accepted_cents=added("accepted"),
        win_bp=bp(counts["accepted"], sum(counts[o] for o in ("accepted", "declined", "expired"))),
        median_days=percentile(days, 50),
    )


def quotes(ctx: Ctx, start: date | None, end: date | None) -> dict:
    start, end = reports.default_range(ctx, start, end)
    tz, on = calendar(ctx).tz, today(ctx)
    lo, hi = _bounds(start, end, tz)
    stmt = ctx.scope.apply(select(Quote), Quote.organization_id).where(
        Quote.sent_at >= lo, Quote.sent_at < hi
    )
    months: dict[str, list[tuple[Quote, str]]] = {}
    found = [(q, _outcome(q, on, tz)) for q in ctx.db.execute(stmt).unique().scalars()]
    old = _old_prices(ctx, [q for q, _ in found])
    for q, outcome in found:
        months.setdefault(q.sent_at.astimezone(tz).strftime("%Y-%m"), []).append((q, outcome))
    return dict(
        range=dict(start=start, end=end),
        rows=[_row(m, months[m], old, tz) for m in sorted(months)],
        totals=_row("Total", found, old, tz),
    )


def quotes_csv(ctx: Ctx, start: date | None, end: date | None) -> tuple[str, str]:
    """(file name, CSV text); the download is audited."""
    d = quotes(ctx, start, end)
    keys = ("month", "sent", *OUTCOMES, "open_cents", "accepted_cents", "win_bp", "median_days")
    header = [k.removesuffix("_cents").replace("win_bp", "win_pct") for k in keys]
    header[keys.index("open_cents")] = "open_monthly_value"
    header[keys.index("accepted_cents")] = "accepted_monthly_value"
    rows = [[pct(r[k]) if k == "win_bp" else r[k] for k in keys] for r in (*d["rows"], d["totals"])]
    first, last = d["range"]["start"], d["range"]["end"]
    reports.record_export(ctx, "quotes", {"from": first, "to": last}, len(rows))
    money = {keys.index("open_cents"), keys.index("accepted_cents")}
    return f"quotes-{first}-{last}.csv", reports.to_csv(header, rows, money)
