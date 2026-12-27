"""Security posture: problem counts per client, the devices behind them, accepted risks and
history."""

from fastapi import APIRouter, Query, Response

from app import compliance, security_report, security_tickets
from app import permissions as P
from app import security_posture as svc
from app import security_records as records
from app.deps import Ctx, require
from app.schemas import ErrorOut
from app.security_schemas import (
    AssessmentOut,
    ComplianceAnswerIn,
    ComplianceAnswerOut,
    RiskAcceptanceIn,
    RiskAcceptanceOut,
    SecurityDayOut,
    SecurityFindingOut,
    SecurityOverviewOut,
    SecurityReportIn,
    SecurityReportOut,
    SecurityTicketIn,
    SecurityTicketOut,
    SecurityUnmeasuredOut,
)

router = APIRouter(prefix="/security", tags=["security"])
ERR = {404: {"model": ErrorOut}, 409: {"model": ErrorOut}}


@router.get(
    "/overview",
    response_model=SecurityOverviewOut,
    responses=ERR,
    summary="Security problem counts per client (null means not measured)",
)
def overview(organization_id: int | None = None, ctx: Ctx = require(P.ORG_READ)):
    return svc.overview(ctx, organization_id)


@router.get(
    "/findings",
    response_model=list[SecurityFindingOut],
    responses=ERR,
    summary="The devices behind the security counts, one row per problem",
)
def findings(
    organization_id: int | None = None, check: str | None = None, ctx: Ctx = require(P.ORG_READ)
):
    return svc.findings(ctx, organization_id, check)


@router.get(
    "/unmeasured",
    response_model=list[SecurityUnmeasuredOut],
    responses=ERR,
    summary="Devices with our agent whose security setting is not known, with the reason",
)
def unmeasured(check: str, organization_id: int | None = None, ctx: Ctx = require(P.ORG_READ)):
    return svc.unmeasured(ctx, check, organization_id)


@router.get(
    "/history",
    response_model=list[SecurityDayOut],
    responses=ERR,
    summary="One client's security counts per day, oldest first",
)
def history(
    organization_id: int, days: int = Query(90, ge=1, le=730), ctx: Ctx = require(P.ORG_READ)
):
    return records.history(ctx, organization_id, days)


@router.post(
    "/accepted-risks",
    response_model=RiskAcceptanceOut,
    status_code=201,
    responses=ERR,
    summary="Accept one problem on a device until a date, with a reason",
)
def accept_risk(body: RiskAcceptanceIn, ctx: Ctx = require(P.RISK_ACCEPT)):
    return records.accept(ctx, body.asset_id, body.check, body.reason, body.expires_on)


@router.delete(
    "/accepted-risks/{acceptance_id}",
    status_code=204,
    responses=ERR,
    summary="Stop accepting a risk, so the problem counts again",
)
def withdraw_risk(acceptance_id: int, ctx: Ctx = require(P.RISK_ACCEPT)):
    records.withdraw(ctx, acceptance_id)


@router.post(
    "/tickets",
    response_model=SecurityTicketOut,
    status_code=201,
    responses=ERR,
    summary="Make a ticket for one problem on a device; a problem has at most one open ticket",
)
def make_ticket(body: SecurityTicketIn, ctx: Ctx = require(P.TICKET_WRITE)):
    return security_tickets.make(ctx, body.asset_id, body.check)


# ---- reports ----
@router.get(
    "/reports",
    response_model=list[SecurityReportOut],
    responses=ERR,
    summary="One client's security reports, newest first",
)
def reports(organization_id: int, ctx: Ctx = require(P.ORG_READ)):
    return security_report.reports(ctx, organization_id)


@router.post(
    "/reports",
    response_model=SecurityReportOut,
    status_code=201,
    responses=ERR,
    summary="Make a security report from today's numbers and keep its PDF",
)
def make_report(body: SecurityReportIn, ctx: Ctx = require(P.ORG_WRITE)):
    return security_report.make(ctx, body.organization_id)


@router.get(
    "/reports/{report_id}/pdf",
    responses={**ERR, 200: {"content": {"application/pdf": {}}}},
    summary="Download a security report as it was made",
)
def report_pdf(report_id: int, ctx: Ctx = require(P.ORG_READ)):
    row = security_report.report(ctx, report_id)
    return Response(
        row.document,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{security_report.filename(row)}"'},
    )


# ---- self-assessment ----
@router.get(
    "/assessment",
    response_model=AssessmentOut,
    responses=ERR,
    summary="One client's own assessment against NIST SP 800-171 Revision 2",
)
def assessment(organization_id: int, ctx: Ctx = require(P.ORG_READ)):
    return compliance.assessment(ctx, organization_id)


@router.put(
    "/assessment/{control}",
    response_model=ComplianceAnswerOut,
    responses=ERR,
    summary="Answer one requirement; a null status takes the answer back",
)
def answer(control: str, body: ComplianceAnswerIn, ctx: Ctx = require(P.RISK_ACCEPT)):
    return compliance.answer(
        ctx, body.organization_id, control, body.model_dump(exclude={"organization_id"})
    )
