"""Security posture: problem counts per client and the devices behind them. Read-only."""

from fastapi import APIRouter

from app import permissions as P
from app import security_posture as svc
from app.deps import Ctx, require
from app.schemas import ErrorOut
from app.security_schemas import SecurityFindingOut, SecurityOverviewOut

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
