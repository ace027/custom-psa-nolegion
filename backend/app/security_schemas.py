"""API shapes for the security posture pages. A null count means "not measured", not zero."""

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, StringConstraints

DeviceSetting = Literal[
    "updates",
    "encryption",
    "antivirus",
    "firewall",
    "administrators",
    "remote_desktop",
    "smb1",
    "uac",
    "secure_boot",
    "tpm",
]
SettingCheck = Literal[DeviceSetting, "software"]
AcceptableCheck = Literal["os", "os_ending", "silent", "unmanaged", "warranty"] | DeviceSetting
SecurityCheck = Literal["alerts", "software"] | AcceptableCheck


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
    updates: int | None
    software: int | None
    encryption: int | None
    antivirus: int | None
    firewall: int | None
    administrators: int | None
    remote_desktop: int | None
    smb1: int | None
    uac: int | None
    secure_boot: int | None
    tpm: int | None
    # devices with our agent whose setting is not known, per setting; None when nothing was measured
    settings_unknown: dict[str, int] | None
    score: int | None  # 0 to 100; None when too little was measured
    coverage: int | None  # percent of the scored checks that was measured
    warranty: int | None
    warranty_unknown: int
    accepted: dict[str, int]  # problems a person accepted, per check; not in the counts above


class ClientPostureOut(PostureCounts):
    organization_id: int
    organization_name: str
    rmm_stale: bool


class SoftwareRulesOut(BaseModel):
    rules: int
    listed: int  # entries of the public list of weaknesses that attackers are known to use
    not_looked_at: int  # of those, without a rule and not marked as not applying
    list_copied_at: datetime | None
    list_stale: bool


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
    score_weights: dict[str, int]
    score_min_coverage: int
    software_rules: SoftwareRulesOut
    totals: PostureCounts
    clients: list[ClientPostureOut]


class RiskAcceptanceIn(BaseModel):
    asset_id: int
    check: AcceptableCheck
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=1000)]
    expires_on: date


class RiskAcceptanceOut(BaseModel):
    id: int
    reason: str
    expires_on: date
    accepted_by: str
    accepted_at: datetime


class SecurityDayOut(PostureCounts):
    day: date


class SecurityUnmeasuredOut(BaseModel):
    organization_id: int
    organization_name: str
    asset_id: int
    asset_name: str
    rmm_device_id: str | None
    reason: str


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
    accepted: RiskAcceptanceOut | None


class SecurityTicketIn(BaseModel):
    asset_id: int
    check: SecurityCheck


class SecurityTicketOut(BaseModel):
    ticket_id: int
    ticket_number: int


class SecurityReportIn(BaseModel):
    organization_id: int


class SecurityReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime
    quarter: date | None  # the quarter it was made for on its own; None = a person asked for it
    created_by_name: str | None
    score: int | None


ComplianceStatus = Literal["met", "partly", "not_met", "not_applicable"]
Words = Annotated[str, StringConstraints(strip_whitespace=True, max_length=4000)]


class ComplianceHintOut(BaseModel):
    """What a device check shows. It never decides an answer; null means not measured."""

    check: str
    label: str
    problems: int | None
    accepted: int
    not_measured: int | None


class ComplianceAnswerIn(BaseModel):
    organization_id: int
    status: ComplianceStatus | None  # None takes the answer back
    owner: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] = ""
    note: Words = ""
    evidence: Words = ""


class ComplianceAnswerOut(BaseModel):
    status: ComplianceStatus | None
    owner: str
    note: str
    evidence: str
    answered_by: str | None
    answered_at: datetime | None


class ComplianceControlOut(ComplianceAnswerOut):
    control: str
    family: str
    text: str
    hints: list[ComplianceHintOut]


class AssessmentOut(BaseModel):
    source_url: str
    devices: int
    measured_at: datetime | None
    out_of_date: bool
    total: int
    counts: dict[str, int]
    controls: list[ComplianceControlOut]
