"""Billing reports (JSON) and CSV exports. Read-only; CSV downloads are audited."""

import csv
import io
from datetime import date

from fastapi import APIRouter, Query
from fastapi.responses import Response

from app import csat, dashboards, quote_report
from app import permissions as P
from app import report_metrics as metrics
from app import report_schedules as schedules
from app import reports as svc
from app.deps import Ctx, require
from app.report_schemas import (
    AgingReportOut,
    ManagerDashboardOut,
    ProfitabilityByReportOut,
    QuoteReportOut,
    SatisfactionReportOut,
    ScheduleIn,
    ScheduleOut,
    ScheduleRunOut,
    ScheduleUpdate,
    SlaReportOut,
    UtilisationByReportOut,
)
from app.schemas import (
    ErrorOut,
    RecurringOut,
    RevenueOut,
    UnbilledOut,
)

router = APIRouter(prefix="/reports", tags=["reports"])
ERR = {409: {"model": ErrorOut}}
ERR_ID = {404: {"model": ErrorOut}, 409: {"model": ErrorOut}}
GROUP = Query("priority", description="Group SLA results by priority, organization or assignee")
BY = Query("client", description="One row per client, or per client agreement plus 'No agreement'")
FROM = Query(None, alias="from", description="Start date (default: 12 months ago)")
TO = Query(None, alias="to", description="End date (default: today, business time zone)")


def _csv(name: str, text: str) -> Response:
    return Response(
        text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{name}"'},
    )


@router.get(
    "/revenue",
    response_model=RevenueOut,
    responses=ERR,
    summary="Invoiced revenue by client and by month (finalized invoices, by invoice date)",
)
def revenue(start: date | None = FROM, end: date | None = TO, ctx: Ctx = require(P.REPORT_READ)):
    return svc.revenue(ctx, start, end)


@router.get(
    "/revenue.csv",
    responses=ERR,
    summary="Revenue by client as CSV (dollars)",
)
def revenue_csv(
    start: date | None = FROM, end: date | None = TO, ctx: Ctx = require(P.REPORT_READ)
):
    d = svc.revenue(ctx, start, end)
    header = [
        "client",
        "invoices",
        "time",
        "products",
        "agreements",
        "other",
        "subtotal",
        "tax",
        "total",
    ]
    rows = [
        [
            c["organization_name"],
            c["invoices"],
            c["time_cents"],
            c["product_cents"],
            c["agreement_cents"],
            c["manual_cents"],
            c["subtotal_cents"],
            c["tax_cents"],
            c["total_cents"],
        ]
        for c in d["clients"]
    ]
    svc.record_export(ctx, "revenue", {"from": d["start"], "to": d["end"]}, len(rows))
    return _csv(f"revenue-{d['start']}-{d['end']}.csv", svc.to_csv(header, rows, set(range(2, 9))))


@router.get(
    "/unbilled",
    response_model=UnbilledOut,
    summary="Billable time and one-off charges not yet invoiced, by client",
)
def unbilled(through: date | None = Query(None), ctx: Ctx = require(P.REPORT_READ)):
    return svc.unbilled(ctx, through)


@router.get("/unbilled.csv", summary="Unbilled work by client as CSV (dollars)")
def unbilled_csv(through: date | None = Query(None), ctx: Ctx = require(P.REPORT_READ)):
    d = svc.unbilled(ctx, through)
    header = [
        "client",
        "time_entries",
        "billable_hours",
        "time_value",
        "unpriced_hours",
        "oldest",
        "charges",
        "charges_value",
        "expenses",
        "expenses_value",
        "total",
    ]
    rows = [
        [
            r["organization_name"],
            r["time_entries"],
            f"{r['billable_minutes'] / 60:.2f}",
            r["time_value_cents"],
            f"{r['unpriced_minutes'] / 60:.2f}",
            r["oldest_work_date"],
            r["charges"],
            r["charges_cents"],
            r["expenses"],
            r["expenses_cents"],
            r["total_cents"],
        ]
        for r in d["rows"]
    ]
    svc.record_export(ctx, "unbilled", {"through": d["through"]}, len(rows))
    return _csv(f"unbilled-{d['through']}.csv", svc.to_csv(header, rows, {3, 7, 9, 10}))


@router.get(
    "/recurring",
    response_model=RecurringOut,
    responses=ERR,
    summary="Agreement revenue per month: contracted (current terms) vs actually invoiced",
)
def recurring(months: int = Query(12), ctx: Ctx = require(P.REPORT_READ)):
    return svc.recurring(ctx, months)


@router.get("/recurring.csv", responses=ERR, summary="Recurring revenue trend as CSV (dollars)")
def recurring_csv(months: int = Query(12), ctx: Ctx = require(P.REPORT_READ)):
    d = svc.recurring(ctx, months)
    header = ["month", "contracted", "agreements", "clients", "invoiced"]
    rows = [
        [m["month"], m["contracted_cents"], m["agreements"], m["clients"], m["invoiced_cents"]]
        for m in d["months"]
    ]
    svc.record_export(ctx, "recurring", {"months": months}, len(rows))
    return _csv("recurring-revenue.csv", svc.to_csv(header, rows, {1, 4}))


@router.get(
    "/invoices.csv",
    responses=ERR,
    summary="Every finalized or voided invoice in a date range, for your accountant (CSV, dollars)",
)
def invoices_csv(
    start: date | None = FROM, end: date | None = TO, ctx: Ctx = require(P.REPORT_READ)
):
    rows = svc.invoice_rows(ctx, start, end)
    lo, hi = svc.default_range(ctx, start, end)
    header = [
        "number",
        "client",
        "status",
        "invoice_date",
        "due_date",
        "subtotal",
        "tax",
        "total",
        "paid",
        "written_off",
        "credited",
        "balance",
        "payment_status",
        "void_reason",
    ]
    keys = [
        "number",
        "client",
        "status",
        "invoice_date",
        "due_date",
        "subtotal_cents",
        "tax_cents",
        "total_cents",
        "paid_cents",
        "written_off_cents",
        "credited_cents",
        "balance_cents",
        "payment_status",
        "void_reason",
    ]
    svc.record_export(ctx, "invoices", {"from": lo, "to": hi}, len(rows))
    return _csv(
        f"invoices-{lo}-{hi}.csv",
        svc.to_csv(header, [[r[k] for k in keys] for r in rows], {5, 6, 7, 8, 9, 10, 11}),
    )


# ---- management reports (definitions: app/report_metrics.py) ------------------------------
def _metric_csv(ctx: Ctx, report: str, start, end, group="priority", by="client") -> Response:
    name, text = metrics.csv_for(ctx, report, start, end, group, by)
    rows = max(0, len(list(csv.reader(io.StringIO(text)))) - 1)
    params = {"from": start, "to": end}
    if report == "sla":
        params["group"] = group
    elif by != "client":
        params["group"] = by
    svc.record_export(ctx, report, params, rows)
    return _csv(name, text)


@router.get(
    "/sla",
    response_model=SlaReportOut,
    responses=ERR,
    summary="SLA performance for tickets created in the range, by priority, client or assignee",
)
def sla_report(
    start: date | None = FROM,
    end: date | None = TO,
    group: metrics.SlaGroup = GROUP,
    ctx: Ctx = require(P.REPORT_READ),
):
    return metrics.sla(ctx, start, end, group)


@router.get("/sla.csv", responses=ERR, summary="SLA performance as CSV")
def sla_csv(
    start: date | None = FROM,
    end: date | None = TO,
    group: metrics.SlaGroup = GROUP,
    ctx: Ctx = require(P.REPORT_READ),
):
    return _metric_csv(ctx, "sla", start, end, group)


@router.get(
    "/utilisation",
    response_model=UtilisationByReportOut,
    responses=ERR,
    summary="Technician utilisation: logged and billable time against working capacity",
)
def utilisation_report(
    start: date | None = FROM,
    end: date | None = TO,
    group: metrics.ProfitGroup = BY,
    ctx: Ctx = require(P.REPORT_READ),
):
    return metrics.utilisation(ctx, start, end, group)


@router.get(
    "/utilisation.csv",
    responses=ERR,
    summary="Technician utilisation as CSV (group=agreement: ticket minutes per agreement)",
)
def utilisation_csv(
    start: date | None = FROM,
    end: date | None = TO,
    group: metrics.ProfitGroup = BY,
    ctx: Ctx = require(P.REPORT_READ),
):
    return _metric_csv(ctx, "utilisation", start, end, by=group)


@router.get(
    "/aging",
    response_model=AgingReportOut,
    summary="Receivables aging by client as of today (open invoice balances by days past due)",
)
def aging_report(ctx: Ctx = require(P.REPORT_READ)):
    return metrics.aging(ctx)


@router.get("/aging.csv", summary="Receivables aging by client as CSV (dollars)")
def aging_csv(ctx: Ctx = require(P.REPORT_READ)):
    return _metric_csv(ctx, "aging", None, None)


@router.get(
    "/profitability",
    response_model=ProfitabilityByReportOut,
    responses=ERR,
    summary="Profitability by client or agreement: revenue against labour, goods and expense cost",
)
def profitability_report(
    start: date | None = FROM,
    end: date | None = TO,
    group: metrics.ProfitGroup = BY,
    ctx: Ctx = require(P.REPORT_READ),
):
    return metrics.profitability(ctx, start, end, group)


@router.get("/profitability.csv", responses=ERR, summary="Client profitability as CSV (dollars)")
def profitability_csv(
    start: date | None = FROM,
    end: date | None = TO,
    group: metrics.ProfitGroup = BY,
    ctx: Ctx = require(P.REPORT_READ),
):
    return _metric_csv(ctx, "profitability", start, end, by=group)


CSAT_BY = Query("technician", description="One row per technician, or per client (organization)")


@router.get(
    "/satisfaction",
    response_model=SatisfactionReportOut,
    responses=ERR,
    summary="Customer satisfaction by technician or client, for surveys sent in the range",
)
def satisfaction_report(
    start: date | None = FROM,
    end: date | None = TO,
    group: csat.ReportGroup = CSAT_BY,
    ctx: Ctx = require(P.REPORT_READ),
):
    return csat.report(ctx, start, end, group)


@router.get("/satisfaction.csv", responses=ERR, summary="Customer satisfaction as CSV")
def satisfaction_csv(
    start: date | None = FROM,
    end: date | None = TO,
    group: csat.ReportGroup = CSAT_BY,
    ctx: Ctx = require(P.REPORT_READ),
):
    d = csat.report(ctx, start, end, group)
    lo, hi = d["range"]["start"], d["range"]["end"]
    params = {"from": lo, "to": hi, "group": group}
    svc.record_export(ctx, "satisfaction", params, len(d["rows"]))
    return _csv(f"satisfaction-by-{group}-{lo}-{hi}.csv", csat.report_csv(d))


@router.get(
    "/quotes",
    response_model=QuoteReportOut,
    responses=ERR,
    summary="Quotes sent in the range by month: outcomes, win rate and monthly value",
)
def quote_pipeline(
    start: date | None = FROM, end: date | None = TO, ctx: Ctx = require(P.REPORT_READ)
):
    return quote_report.quotes(ctx, start, end)


@router.get("/quotes.csv", responses=ERR, summary="Quote pipeline as CSV (dollars)")
def quote_pipeline_csv(
    start: date | None = FROM, end: date | None = TO, ctx: Ctx = require(P.REPORT_READ)
):
    return _csv(*quote_report.quotes_csv(ctx, start, end))


# ---- manager dashboard and scheduled emails ------------------------------------------------
@router.get(
    "/dashboard",
    response_model=ManagerDashboardOut,
    responses=ERR,
    summary="Manager dashboard: month-to-date revenue and margin, receivables, unbilled, SLA",
)
def manager_dashboard(ctx: Ctx = require(P.REPORT_READ)):
    return dashboards.manager(ctx)


@router.get(
    "/schedules",
    response_model=list[ScheduleOut],
    summary="List scheduled report emails",
)
def list_schedules(ctx: Ctx = require(P.REPORT_READ)):
    return schedules.list_schedules(ctx)


@router.post(
    "/schedules",
    response_model=ScheduleOut,
    status_code=201,
    responses=ERR,
    summary="Schedule a report to be emailed to staff who hold report:read",
)
def create_schedule(body: ScheduleIn, ctx: Ctx = require(P.CONFIG_MANAGE)):
    return schedules.create_schedule(ctx, body.model_dump())


@router.patch(
    "/schedules/{schedule_id}",
    response_model=ScheduleOut,
    responses=ERR_ID,
    summary="Change a report schedule (set active to false to stop it; schedules are not deleted)",
)
def update_schedule(schedule_id: int, body: ScheduleUpdate, ctx: Ctx = require(P.CONFIG_MANAGE)):
    return schedules.update_schedule(ctx, schedule_id, body.model_dump(exclude_unset=True))


@router.get(
    "/schedules/{schedule_id}/runs",
    response_model=list[ScheduleRunOut],
    responses=ERR_ID,
    summary="History of a schedule: one row per period (sent, skipped or failed)",
)
def schedule_runs(schedule_id: int, ctx: Ctx = require(P.REPORT_READ)):
    return schedules.list_runs(ctx, schedule_id)
