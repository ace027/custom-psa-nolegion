"""API shapes for the security posture pages. A null count means "not measured", not zero."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

SecurityCheck = Literal["alerts", "silent", "unmanaged", "warranty"]


class PostureCounts(BaseModel):
    devices: int
    managed: int | None
    alerts: int | None
    silent: int | None
    unmanaged: int | None
    warranty: int
    warranty_unknown: int


class ClientPostureOut(PostureCounts):
    organization_id: int
    organization_name: str


class SecurityOverviewOut(BaseModel):
    rmm_connected: bool
    rmm_synced_at: datetime | None
    rmm_stale: bool
    silent_after_days: int
    totals: PostureCounts
    clients: list[ClientPostureOut]


class SecurityFindingOut(BaseModel):
    check: SecurityCheck
    organization_id: int
    organization_name: str
    asset_id: int
    asset_name: str
    asset_kind: str
    rmm_device_id: str | None
    severity: str | None
    message: str | None
    ticket_id: int | None
    since: datetime | None
    warranty_end: date | None
