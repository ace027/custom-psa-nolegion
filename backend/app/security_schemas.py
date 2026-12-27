"""API shapes for the security posture pages. A null count means "not measured", not zero."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

SecurityCheck = Literal["alerts", "os", "os_ending", "silent", "unmanaged", "warranty"]


class PostureCounts(BaseModel):
    devices: int
    managed: int | None
    alerts: int | None
    os: int | None
    os_ending: int | None
    os_unknown: int | None
    silent: int | None
    unmanaged: int | None
    silent_unknown: int | None
    warranty: int | None
    warranty_unknown: int


class ClientPostureOut(PostureCounts):
    organization_id: int
    organization_name: str
    rmm_stale: bool


class SecurityOverviewOut(BaseModel):
    rmm_connected: bool
    rmm_measured: bool
    alerts_on: bool
    alert_min_severity: str | None
    rmm_synced_at: datetime | None
    rmm_stale: bool
    silent_after_days: int
    os_ending_days: int
    os_dates_reviewed_on: date
    os_dates_stale: bool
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
    os_version: str | None
    os_ends: date | None
