"""Quote pipeline report: what happened to the quotes sent in a period (docs/REPORTS.md).

Population  quotes first sent in the range (business time zone dates), by month sent.
Outcome  accepted, declined, expired (sent, past its valid-until date, no answer), open (sent, still
  valid), withdrawn (cancelled after sending, which includes quotes replaced by a revision: the
  revision is counted when it is sent).
win_bp = accepted / (accepted + declined + expired); null when none has ended. Open and withdrawn
  quotes are left out. Money is the quoted monthly price, integer cents.
median_days  whole days from sending to the client's answer (accepted or declined).
"""

from datetime import date

from sqlalchemy import select

from app import reports
from app.billing import today
from app.deps import Ctx
from app.models import Quote
from app.report_metrics import _bounds, bp, pct, percentile
from app.ticket_services import calendar

OUTCOMES = ("open", "accepted", "declined", "expired", "withdrawn")


def _outcome(quote: Quote, on: date) -> str:
    if quote.status == "sent":
        expired = quote.valid_until is not None and quote.valid_until < on
        return "expired" if expired else "open"
    return quote.status if quote.status in ("accepted", "declined") else "withdrawn"


def _row(label: str, quotes: list[tuple[Quote, str]], tz) -> dict:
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
        open_cents=sum(q.final_price_cents for q, x in quotes if x == "open"),
        accepted_cents=sum(q.final_price_cents for q, x in quotes if x == "accepted"),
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
    found = [(q, _outcome(q, on)) for q in ctx.db.execute(stmt).unique().scalars()]
    for q, outcome in found:
        months.setdefault(q.sent_at.astimezone(tz).strftime("%Y-%m"), []).append((q, outcome))
    return dict(
        range=dict(start=start, end=end),
        rows=[_row(m, months[m], tz) for m in sorted(months)],
        totals=_row("Total", found, tz),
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
