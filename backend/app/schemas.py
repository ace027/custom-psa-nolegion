import re
import uuid
from datetime import date, datetime
from typing import Annotated, Any, Generic, Literal, TypeVar

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    field_validator,
    model_validator,
)

Role = Literal["admin", "manager", "tech", "billing", "read_only"]
OrgStatus = Literal["active", "inactive", "prospect"]
# 'project' is set by project tasks (app/projects.py); the other six are the integration sources
TicketSource = Literal["manual", "email", "portal", "rmm", "api", "rule", "project", "security"]
NoteAuthorType = Literal["human", "system", "ai"]
TimeEntryType = Literal["labour", "automation"]


# one address, no whitespace/control characters or URL/header metacharacters
_EMAIL_RE = re.compile(r"[^@\s<>/?#%\\,;\"]+@[^@\s<>/?#%\\,;\"]+\.[^@\s<>/?#%\\,;\".]+")


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    limit: int
    offset: int


class ErrorOut(BaseModel):
    detail: str


# ---- organizations ----
_TENANT_ID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


def _tenant_id(value: str | None) -> str | None:
    """The client's Entra tenant GUID for portal SSO, stored lower-case. Blank clears it."""
    if value is None or not value.strip():
        return None
    value = value.strip().lower()
    if not _TENANT_ID.match(value):
        raise ValueError("must be an Entra tenant id (a GUID such as 0f1e2d3c-...)")
    return value


class OrganizationIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    status: OrgStatus = "active"
    billing_address: str | None = None
    notes: str | None = None
    entra_tenant_id: str | None = Field(default=None, max_length=64)

    _tenant = field_validator("entra_tenant_id")(_tenant_id)


class OrganizationPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    status: OrgStatus | None = None
    billing_address: str | None = None
    notes: str | None = None
    rmm_client_id: uuid.UUID | None = None  # the future RMM's client id; null clears the link
    # the client's Entra tenant id for portal SSO; null or blank clears it
    entra_tenant_id: str | None = Field(default=None, max_length=64)

    _tenant = field_validator("entra_tenant_id")(_tenant_id)


class OrganizationOut(ORM):
    id: int
    uuid: uuid.UUID
    rmm_client_id: uuid.UUID | None
    name: str
    status: str
    billing_address: str | None
    notes: str | None
    assets_published: bool
    security_published: bool
    entra_tenant_id: str | None
    archived_at: datetime | None
    created_at: datetime
    updated_at: datetime


class OrganizationListOut(OrganizationOut):
    primary_contact_name: str | None = None
    site_count: int = 0


# ---- sites ----
class SiteIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    address_line1: str | None = None
    address_line2: str | None = None
    city: str | None = None
    state: str | None = None
    postal_code: str | None = None
    notes: str | None = None


class SitePatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    address_line1: str | None = None
    address_line2: str | None = None
    city: str | None = None
    state: str | None = None
    postal_code: str | None = None
    notes: str | None = None


class SiteOut(ORM):
    id: int
    uuid: uuid.UUID
    organization_id: int
    name: str
    address_line1: str | None
    address_line2: str | None
    city: str | None
    state: str | None
    postal_code: str | None
    notes: str | None
    archived_at: datetime | None


# ---- contacts ----
class ContactIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    email: EmailStr | None = None
    phone: str | None = None
    title: str | None = None
    site_id: int | None = None
    is_primary: bool = False
    is_billing_contact: bool = False
    portal_access: bool = False
    portal_org_tickets: bool = False
    portal_assets: bool = False
    portal_quotes: bool = False
    portal_security: bool = False


class ContactPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    email: EmailStr | None = None
    phone: str | None = None
    title: str | None = None
    site_id: int | None = None
    is_primary: bool | None = None
    is_billing_contact: bool | None = None
    portal_access: bool | None = None
    portal_org_tickets: bool | None = None
    portal_assets: bool | None = None
    portal_quotes: bool | None = None
    portal_security: bool | None = None
    # true clears the bound Entra object id so the next portal SSO sign-in matches by email again
    unlink_entra: bool = False


class ContactOut(ORM):
    id: int
    uuid: uuid.UUID
    organization_id: int
    site_id: int | None
    name: str
    email: str | None
    phone: str | None
    title: str | None
    is_primary: bool
    is_billing_contact: bool
    portal_access: bool
    portal_org_tickets: bool
    portal_assets: bool
    portal_quotes: bool  # may see, sign and decline proposals
    portal_security: bool  # may see the security summary, once published for the client
    entra_linked: bool  # an Entra account is bound for portal SSO (the oid itself stays internal)
    archived_at: datetime | None


# ---- users ----
class UserIn(BaseModel):
    email: EmailStr
    display_name: str = Field(min_length=1, max_length=200)
    role: Role


class UserPatch(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=200)
    role: Role | None = None
    is_active: bool | None = None


class UserOut(ORM):
    id: int
    email: str
    display_name: str
    role: str
    is_active: bool
    last_login_at: datetime | None
    entra_tenant_id: str | None = None


class MeOut(UserOut):
    permissions: list[str]
    notify_assigned: bool
    notify_sla: bool
    notify_reply: bool
    notify_timesheet: bool
    onboarding_enabled: bool
    staff_emails_enabled: bool  # the settings row's notify_staff


class NotificationPrefsPatch(BaseModel):
    notify_assigned: bool | None = None
    notify_sla: bool | None = None
    notify_reply: bool | None = None
    notify_timesheet: bool | None = None


NavPageId = Annotated[str, Field(pattern=r"^[a-z0-9][a-z0-9-]{0,63}$")]


class BookmarksIn(BaseModel):
    """The ordered page ids pinned on the signed-in user's rail (ids come from the front end's
    nav config; the server only checks their shape)."""

    items: list[NavPageId] = Field(max_length=8)

    @field_validator("items")
    @classmethod
    def _unique(cls, v: list[str]) -> list[str]:
        if len(set(v)) != len(v):
            raise ValueError("bookmarks must be unique")
        return v


class BookmarksOut(BaseModel):
    items: list[str] | None  # null = never set; the front end shows the role defaults


class DevLoginIn(BaseModel):
    email: EmailStr


# ---- audit ----
class AuditChangeOut(BaseModel):
    field: str
    label: str
    before: str
    after: str


class AuditEntityTypeOut(BaseModel):
    value: str
    label: str


class AuditOut(ORM):
    id: int
    occurred_at: datetime
    actor_type: str
    actor_id: int | None
    action: str
    entity_type: str | None
    entity_id: int | None
    organization_id: int | None
    before: dict | None
    after: dict | None
    detail: dict | None
    request_id: str | None
    ip: str | None
    actor_name: str | None = None
    organization_name: str | None = None
    summary: str = ""
    changes: list[AuditChangeOut] = []


# ---------------------------------------------------------------------------------------
# Phase 2: ticketing
# ---------------------------------------------------------------------------------------
TicketStatus = Literal["new", "open", "waiting_on_customer", "resolved", "closed"]
Visibility = Literal["internal", "customer"]
SlaState = Literal["none", "ok", "at_risk", "breached", "paused", "done"]


class TicketIn(BaseModel):
    organization_id: int
    contact_id: int | None = None
    site_id: int | None = None
    queue_id: int | None = None  # default queue when omitted
    category_id: int | None = None
    priority_id: int | None = None  # default priority when omitted
    assignee_id: int | None = None
    subject: str = Field(min_length=1, max_length=300)
    description: str | None = None
    type_id: int | None = None
    custom_values: dict[str, Any] = Field(default_factory=dict)  # keys are custom field ids
    external_ref: str | None = Field(default=None, max_length=200)  # id in an outside system
    agreement_id: int | None = Field(
        default=None,
        description="Omit to use the client's single active block or all-inclusive agreement;"
        " null for none",
    )

    @field_validator("external_ref")
    @classmethod
    def _strip_ref(cls, v: str | None) -> str | None:
        return (v.strip() or None) if v is not None else None


class TicketPatch(BaseModel):
    subject: str | None = Field(default=None, min_length=1, max_length=300)
    description: str | None = None
    organization_id: int | None = None  # only to triage a ticket that has none
    contact_id: int | None = None
    site_id: int | None = None
    queue_id: int | None = None
    category_id: int | None = None
    priority_id: int | None = None
    assignee_id: int | None = None
    status: TicketStatus | None = None  # a built-in behaviour: uses its first named status
    status_id: int | None = None  # a specific named status (wins over `status`)
    type_id: int | None = None  # null clears the type (stored values are kept, just hidden)
    custom_values: dict[str, Any] | None = None  # merged by field id; null/blank clears one
    agreement_id: int | None = Field(
        default=None, description="Agreement for time logged from now on; null for none"
    )


class BulkChanges(BaseModel):
    """The fields a bulk action may change. Absent = leave alone; assignee_id null = unassign."""

    status: TicketStatus | None = None
    status_id: int | None = None
    assignee_id: int | None = None
    queue_id: int | None = None
    priority_id: int | None = None


class BulkTicketsIn(BaseModel):
    ticket_ids: list[int] = Field(min_length=1, max_length=100)
    changes: BulkChanges


class BulkFailure(BaseModel):
    id: int
    error: str


class BulkTicketsOut(BaseModel):
    updated: int
    failed: list[BulkFailure]


class SearchHit(BaseModel):
    kind: str  # ticket | organization | contact | asset
    id: int
    title: str
    subtitle: str | None
    organization_id: int | None


class SearchOut(BaseModel):
    q: str
    hits: list[SearchHit]


class TicketOut(BaseModel):
    id: int
    number: int
    organization_id: int | None
    organization_name: str | None
    contact_id: int | None
    contact_name: str | None
    site_id: int | None
    asset_id: int | None
    asset_name: str | None
    queue_id: int
    queue_name: str
    category_id: int | None
    category_name: str | None
    priority_id: int
    priority_name: str
    priority_rank: int
    status: TicketStatus
    status_id: int
    status_name: str
    type_id: int | None
    type_name: str | None
    custom_values: dict[str, Any]
    assignee_id: int | None
    assignee_name: str | None
    subject: str
    description: str | None
    source: TicketSource
    external_ref: str | None = None
    project_id: int | None = None
    project_name: str | None = None
    agreement_id: int | None = None
    requester_email: str | None
    needs_triage: bool
    sla_state: SlaState
    sla_first_response_due: datetime | None
    sla_resolution_due: datetime | None
    first_responded_at: datetime | None
    resolved_at: datetime | None
    closed_at: datetime | None
    created_at: datetime
    updated_at: datetime


LinkRelation = Literal["related", "duplicate_of", "has_duplicate", "parent", "child"]


class TicketListLinkOut(BaseModel):
    relation: LinkRelation  # what the OTHER ticket is to this one
    ticket_id: int
    number: int
    subject: str
    status: TicketStatus
    status_name: str


class TicketListOut(TicketOut):
    links: list[TicketListLinkOut]


class NoteIn(BaseModel):
    body: str = Field(min_length=1, max_length=100_000)
    visibility: Visibility = "internal"
    send_email: bool = False  # only with visibility=customer


class NoteOut(BaseModel):
    id: int
    ticket_id: int
    author_user_id: int | None
    author_name: str | None
    author_email: str | None
    author_type: NoteAuthorType = "human"
    visibility: Visibility
    source: str
    body: str
    created_at: datetime
    email_status: str | None  # pending|sent|failed (outbound) or received (inbound)


class TimeIn(BaseModel):
    work_type_id: int
    minutes: int = Field(ge=1, le=1440)
    work_date: date | None = None  # defaults to today in the business timezone
    billable: bool = True
    entry_type: TimeEntryType = "labour"  # 'automation' is never billable
    note: str | None = None
    user_id: int | None = None  # admin only; defaults to the caller
    agreement_id: int | None = Field(
        default=None, description="Omit to use the ticket's agreement; null for none"
    )

    @model_validator(mode="after")
    def _automation_unbilled(self):
        if self.entry_type == "automation":
            if self.billable and "billable" in self.model_fields_set:
                raise ValueError("Automation time is never billable")
            self.billable = False
        return self


class TimePatch(BaseModel):
    work_type_id: int | None = None
    minutes: int | None = Field(default=None, ge=1, le=1440)
    work_date: date | None = None
    billable: bool | None = None
    note: str | None = None
    agreement_id: int | None = None  # null detaches; locked once the entry is billed


class TimeOut(ORM):
    invoice_line_id: int | None = None
    id: int
    ticket_id: int
    organization_id: int
    user_id: int
    work_type_id: int
    work_date: date
    minutes_actual: int
    minutes_billable: int
    billable: bool
    entry_type: TimeEntryType = "labour"
    note: str | None
    voided_at: datetime | None
    agreement_id: int | None = None


class InternalTimeIn(BaseModel):
    category_id: int
    minutes: int = Field(ge=1, le=1440)
    work_date: date | None = None
    note: str | None = Field(default=None, max_length=2000)
    user_id: int | None = None  # admin only; defaults to the caller


class InternalTimePatch(BaseModel):
    category_id: int | None = None
    minutes: int | None = Field(default=None, ge=1, le=1440)
    work_date: date | None = None
    note: str | None = Field(default=None, max_length=2000)


class InternalTimeOut(ORM):
    id: int
    user_id: int
    category_id: int
    work_date: date
    minutes: int
    note: str | None
    voided_at: datetime | None


class TimerStartIn(BaseModel):
    ticket_id: int | None = None  # ticket time: needs work_type_id
    work_type_id: int | None = None
    category_id: int | None = None  # internal time
    billable: bool = True
    note: str | None = Field(default=None, max_length=2000)


class TimerOut(BaseModel):
    ticket_id: int | None
    ticket_number: int | None
    ticket_subject: str | None
    work_type_id: int | None
    category_id: int | None
    category_name: str | None
    billable: bool
    note: str | None
    started_at: datetime
    elapsed_seconds: int


class TimerStopOut(BaseModel):
    kind: Literal["ticket", "internal"]
    id: int
    minutes: int


class TimesheetEntryOut(BaseModel):
    kind: Literal["ticket", "internal"]
    id: int
    work_date: date
    label: str
    detail: str | None
    type_id: int  # the work type (ticket time) or the category (internal time)
    ticket_id: int | None
    entry_type: TimeEntryType
    minutes_actual: int
    minutes_billable: int
    billable: bool
    note: str | None
    invoiced: bool  # on an invoice, or partly covered by a block on one: locked


class TimesheetDayOut(BaseModel):
    date: date
    minutes: int
    billable_minutes: int


class TimesheetChangeOut(BaseModel):
    at: datetime
    by: str
    action: Literal["added", "changed", "voided"]
    label: str
    work_date: date
    minutes_before: int | None
    minutes_after: int


class TimesheetOut(BaseModel):
    status: Literal["open", "submitted", "approved", "returned"]
    return_reason: str | None
    user_id: int
    user_name: str
    week_start: date
    week_end: date
    total_minutes: int
    billable_minutes: int
    internal_minutes: int
    automation_minutes: int
    days: list[TimesheetDayOut]
    entries: list[TimesheetEntryOut]
    changes: list[TimesheetChangeOut]  # made to this person's time by someone else


class AttachmentOut(ORM):
    id: int
    ticket_id: int
    filename: str
    content_type: str | None
    size_bytes: int
    created_at: datetime
    source: str = "email"
    uploaded_by_name: str | None = None
    scan_status: str  # not_scanned | pending | clean | infected | failed
    scan_signature: str | None


class LookupOut(ORM):
    id: int
    name: str
    archived_at: datetime | None


class QueueIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    is_default: bool = False


class QueuePatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    is_default: bool | None = None


class QueueOut(LookupOut):
    is_default: bool


class NameIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class CannedIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    body: str = Field(min_length=1, max_length=10000)

    @field_validator("body")
    @classmethod
    def _body_not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Body cannot be blank")
        return v


class CannedPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    body: str | None = Field(default=None, min_length=1, max_length=10000)

    @field_validator("body")
    @classmethod
    def _body_not_blank(cls, v: str | None) -> str | None:
        if v is not None and not v.strip():
            raise ValueError("Body cannot be blank")
        return v


class CannedOut(LookupOut):
    body: str


class PriorityIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    rank: int = Field(ge=1, le=99)
    first_response_minutes: int | None = Field(default=None, ge=1)
    resolution_minutes: int | None = Field(default=None, ge=1)
    is_default: bool = False


class PriorityPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    rank: int | None = Field(default=None, ge=1, le=99)
    first_response_minutes: int | None = Field(default=None, ge=1)
    resolution_minutes: int | None = Field(default=None, ge=1)
    is_default: bool | None = None


class PriorityOut(LookupOut):
    rank: int
    first_response_minutes: int | None
    resolution_minutes: int | None
    is_default: bool


class TicketStatusIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    behavior: TicketStatus  # fixed once created: it decides SLA pausing and reopening
    position: int | None = Field(default=None, ge=0, le=10_000)


class TicketStatusPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    position: int | None = Field(default=None, ge=0, le=10_000)


class TicketStatusOut(LookupOut):
    behavior: TicketStatus
    position: int


CustomFieldType = Literal["text", "number", "date", "dropdown", "checkbox"]


class CustomFieldIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    field_type: CustomFieldType  # fixed once created
    options: list[str] | None = None  # dropdown only
    required: bool = False
    client_visible: bool = False  # shown to the client in the portal
    position: int | None = Field(default=None, ge=0, le=10_000)


class CustomFieldPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    options: list[str] | None = None
    required: bool | None = None
    client_visible: bool | None = None
    position: int | None = Field(default=None, ge=0, le=10_000)


class CustomFieldOut(LookupOut):
    ticket_type_id: int
    field_type: CustomFieldType
    options: list[str] | None
    required: bool
    client_visible: bool
    position: int


class TicketFieldOut(BaseModel):
    field_id: int
    name: str
    field_type: CustomFieldType
    options: list[str] | None
    required: bool
    client_visible: bool
    value: Any = None


class TicketLinkIn(BaseModel):
    relation: LinkRelation  # what the OTHER ticket is to this one
    other_number: int = Field(ge=1)  # the other ticket's number


class TicketLinkOut(BaseModel):
    id: int
    relation: LinkRelation
    ticket_id: int
    number: int
    subject: str
    status: TicketStatus
    status_name: str
    created_at: datetime


class CloseDuplicateIn(BaseModel):
    original_number: int = Field(ge=1)


class CsatRespondIn(BaseModel):
    token: str = Field(min_length=10, max_length=200)
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=2000)


class CsatRespondOut(BaseModel):
    ticket_number: int


class CsatOut(BaseModel):
    sent_to: str
    requested_at: datetime
    rating: int | None
    comment: str | None
    responded_at: datetime | None


class CsatSummaryOut(BaseModel):
    days: int
    requested: int
    responses: int
    average: float | None
    distribution: dict[str, int]  # "1".."5" -> count


class HolidayIn(BaseModel):
    on_date: date
    name: str = Field(min_length=1, max_length=100)
    # Both null = closed all day. Both set = shortened hours (minutes from midnight).
    open_minute: int | None = Field(default=None, ge=0, le=1439)
    close_minute: int | None = Field(default=None, ge=1, le=1440)

    @model_validator(mode="after")
    def _hours(self):
        if not self.name.strip():
            raise ValueError("Name cannot be blank")
        if (self.open_minute is None) != (self.close_minute is None):
            raise ValueError("Give both opening and closing minutes, or neither (closed all day)")
        if self.open_minute is not None and self.open_minute >= self.close_minute:
            raise ValueError("Opening must be before closing")
        return self


class HolidayOut(ORM):
    id: int
    on_date: date
    name: str
    open_minute: int | None
    close_minute: int | None


class BusinessHoursIn(BaseModel):
    """One client's own hours. Same shape and rules as the company hours in settings."""

    timezone: str = Field(min_length=1, max_length=64)
    business_days: list[int] = Field(min_length=1, max_length=7, description="0 = Monday")
    business_start_minute: int = Field(ge=0, le=1439)
    business_end_minute: int = Field(ge=1, le=1440)
    observe_holidays: bool = Field(default=True, description="Stop the clock on our holidays")


class BusinessHoursOut(ORM):
    timezone: str
    business_days: list[int]
    business_start_minute: int
    business_end_minute: int
    observe_holidays: bool
    created_at: datetime


class SettingsOut(ORM):
    auto_ack_enabled: bool
    auto_ack_subject: str
    auto_ack_body: str
    escalation_email: str | None
    accounting_mailbox: str | None
    escalation_bump_priority: bool
    renewal_reminder_days: list[int]
    renewal_email: str | None
    csat_alert_email: str | None
    warranty_alert_email: str | None
    warranty_alert_days: list[int]
    support_email: str | None
    support_phone: str | None
    csat_enabled: bool
    mileage_rate_cents: int
    portal_enabled: bool
    notify_staff: bool
    timesheet_reminders_enabled: bool
    statement_subject: str
    statement_body: str
    invoice_email_subject: str
    invoice_email_body: str
    auto_prepare_invoice_emails: bool
    auto_prepare_reminders: bool
    auto_prepare_statements: bool
    auto_send_billing_emails: bool
    auto_send_delay_hours: int
    reminder_min_gap_days: int
    late_fee_percent_bp: int
    late_fee_flat_cents: int
    late_fee_grace_days: int
    late_fee_max_per_invoice: int
    outlook_sync_enabled: bool
    appointment_emails_enabled: bool
    company_name: str | None
    company_address: str | None
    logo_id: int | None  # changes with the logo; the picture is at /settings/logo
    invoice_footer: str | None
    timezone: str
    business_days: list[int]
    business_start_minute: int
    business_end_minute: int
    billing_increment_minutes: int
    sla_at_risk_percent: int
    default_markup_bp: int


class InvoiceNumberingIn(BaseModel):
    format: str = Field(min_length=1, max_length=40, description="For example INV-{YYYY}-{NNNN}")
    next_number: int | None = Field(
        default=None, ge=1, le=99_999_999, description="Leave out to carry on counting"
    )


class InvoiceNumberingOut(BaseModel):
    format: str
    next_number: int
    example: str  # the next invoice's number, if it is dated this year


class SettingsPatch(BaseModel):
    auto_ack_enabled: bool | None = None
    auto_ack_subject: str | None = Field(default=None, min_length=1, max_length=500)
    auto_ack_body: str | None = Field(default=None, min_length=1, max_length=10_000)
    # An empty string clears the address (None means "leave unchanged", like every other field).
    escalation_email: str | None = Field(default=None, max_length=320)
    # Billing notices are sent from this mailbox. An empty string clears it (back to support).
    accounting_mailbox: str | None = Field(default=None, max_length=320)
    escalation_bump_priority: bool | None = None
    # Days before an agreement ends to remind (1..365 each, 1..5 unique values).
    renewal_reminder_days: list[int] | None = None
    # An empty string clears the address.
    renewal_email: str | None = Field(default=None, max_length=320)
    # Staff address told about a rating of 1 or 2. An empty string turns the alert off.
    csat_alert_email: str | None = Field(default=None, max_length=320)
    # Staff address told about warranties ending soon. An empty string turns the alert off.
    warranty_alert_email: str | None = Field(default=None, max_length=320)
    # Days before a warranty ends to alert (1..365 each, 1..5 unique values).
    warranty_alert_days: list[int] | None = None
    # Shown to clients on the portal. An empty string clears either.
    support_email: str | None = Field(default=None, max_length=254)
    support_phone: str | None = Field(default=None, max_length=50)
    csat_enabled: bool | None = None
    mileage_rate_cents: int | None = Field(default=None, ge=0, le=10_000)
    portal_enabled: bool | None = None
    notify_staff: bool | None = None
    timesheet_reminders_enabled: bool | None = None  # weekly email to staff, never to clients
    statement_subject: str | None = Field(default=None, min_length=1, max_length=500)
    statement_body: str | None = Field(default=None, min_length=1, max_length=10_000)
    invoice_email_subject: str | None = Field(default=None, min_length=1, max_length=500)
    invoice_email_body: str | None = Field(default=None, min_length=1, max_length=10_000)
    auto_prepare_invoice_emails: bool | None = None
    auto_prepare_reminders: bool | None = None
    auto_prepare_statements: bool | None = None
    auto_send_billing_emails: bool | None = Field(
        default=None,
        description="true = send prepared billing emails to opted-in clients after the delay",
    )
    auto_send_delay_hours: int | None = Field(default=None, ge=1, le=168)
    reminder_min_gap_days: int | None = Field(default=None, ge=0, le=90)
    late_fee_percent_bp: int | None = Field(default=None, ge=0, le=10_000, description="150 = 1.5%")
    late_fee_flat_cents: int | None = Field(default=None, ge=0, le=1_000_000_00)
    late_fee_grace_days: int | None = Field(default=None, ge=0, le=365)
    late_fee_max_per_invoice: int | None = Field(default=None, ge=1, le=12)
    outlook_sync_enabled: bool | None = None
    appointment_emails_enabled: bool | None = None
    company_name: str | None = Field(default=None, max_length=200)
    company_address: str | None = Field(default=None, max_length=1000)
    invoice_footer: str | None = Field(default=None, max_length=2000)
    timezone: str | None = None
    business_days: list[int] | None = None
    business_start_minute: int | None = None
    business_end_minute: int | None = None
    billing_increment_minutes: int | None = Field(default=None, ge=1, le=240)
    sla_at_risk_percent: int | None = Field(default=None, ge=0, le=100)
    default_markup_bp: int | None = Field(default=None, ge=0, le=100_000, description="1500 = 15%")

    @field_validator("renewal_reminder_days", "warranty_alert_days")
    @classmethod
    def _lead_days(cls, v: list[int] | None) -> list[int] | None:
        if v is None:
            return v
        if not 1 <= len(v) <= 5:
            raise ValueError("Give between 1 and 5 reminder times")
        if any(not 1 <= n <= 365 for n in v):
            raise ValueError("Each reminder time must be between 1 and 365 days")
        if len(set(v)) != len(v):
            raise ValueError("Reminder times must be different")
        return sorted(v, reverse=True)

    @field_validator(
        "escalation_email",
        "renewal_email",
        "support_email",
        "csat_alert_email",
        "warranty_alert_email",
    )
    @classmethod
    def _email(cls, v: str | None) -> str | None:
        if v is None or v == "":
            return v
        v = v.strip()
        if not _EMAIL_RE.fullmatch(v):
            raise ValueError("Enter a valid email address")
        return v

    @field_validator("accounting_mailbox")
    @classmethod
    def _accounting_mailbox(cls, v: str | None) -> str | None:
        # "" is kept so the settings service sees an explicit clear; Settings stores it as NULL.
        return cls._email(v.strip().lower() if v else v)


class DashboardOut(BaseModel):
    my_open: list[TicketOut]
    unassigned: list[TicketOut]
    sla_at_risk: list[TicketOut]
    counts: dict[str, int]


class MailStatusOut(BaseModel):
    configured: bool
    mailbox: str | None
    worker_seen_at: datetime | None
    last_poll_at: datetime | None
    last_success_at: datetime | None
    last_error: str | None
    last_error_at: datetime | None
    accounting_mailbox: str | None
    last_send_error: str | None
    last_send_error_at: datetime | None
    messages_ingested: int
    outbound_pending: int
    outbound_failed: int
    tickets_needing_triage: int
    scanner_enabled: bool
    scanner_checked_at: datetime | None
    scanner_error: str | None
    inbound_set_aside: int  # emails the worker gave up on, waiting for an admin


class SetAsideMailOut(ORM):
    id: int
    status: str  # quarantined | retry_requested
    from_email: str | None
    subject: str | None
    received_at: datetime | None
    error: str
    attempts: int
    first_failed_at: datetime
    last_failed_at: datetime


class NamePatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)


# ---------------------------------------------------------------------------------------
# Phase 3: contracts and invoicing (money is integer cents; quantities are Decimal strings)
# ---------------------------------------------------------------------------------------
from decimal import Decimal  # noqa: E402

AgreementType = Literal["per_user", "per_device", "flat", "block"]
# Included minutes on a block agreement: at most a month of round-the-clock hours (31 x 24 h)
BLOCK_MINUTES_MAX = 44_640
ROLLOVER_CAP_MAX = 12 * BLOCK_MINUTES_MAX  # a year of round-the-clock months
Rollover = Literal["expire", "roll"]
InvoiceStatus = Literal["draft", "final", "void"]
RunStatus = Literal["draft", "reviewed", "finalized", "cancelled"]
LineKind = Literal["time", "product", "agreement", "manual", "proration", "project"]
Cents = int


class WorkTypeBillingOut(ORM):
    id: int
    name: str
    rate_cents: int | None
    taxable: bool
    block_covered: bool  # false = "Not covered by blocks"
    archived_at: datetime | None


class WorkTypeBillingPatch(BaseModel):
    rate_cents: int | None = Field(default=None, ge=0, le=100_000_00)
    taxable: bool | None = None
    block_covered: bool | None = None


class OrgRateIn(BaseModel):
    rate_cents: int = Field(ge=0, le=100_000_00)


class OrgRateOut(ORM):
    work_type_id: int
    rate_cents: int


class OrgBillingOut(BaseModel):
    payment_terms_days: int
    tax_rate_bp: int
    product_tax_rate_bp: int | None  # null = products use tax_rate_bp too
    do_not_remind: bool
    late_fees_enabled: bool
    auto_send_billing_emails: bool
    rates: list[OrgRateOut]


class OrgBillingPatch(BaseModel):
    payment_terms_days: int | None = Field(default=None, ge=0, le=365)
    tax_rate_bp: int | None = Field(default=None, ge=0, le=10000, description="825 = 8.25%")
    product_tax_rate_bp: int | None = Field(
        default=None,
        ge=0,
        le=10000,
        description="Rate for products and billed expenses; null = the same as tax_rate_bp",
    )
    do_not_remind: bool | None = Field(
        default=None, description="true = never prepare or send payment reminders for this client"
    )
    late_fees_enabled: bool | None = Field(
        default=None, description="true = this client may be proposed late fees (off by default)"
    )
    auto_send_billing_emails: bool | None = Field(
        default=None,
        description="true = prepared emails to this client go out by themselves after the delay in "
        "Settings, if it is on there too (off by default; turning on needs billing:finalize)",
    )


class LateFeeRow(BaseModel):
    invoice_id: int
    invoice_number: str
    organization_id: int
    organization_name: str
    due_date: date
    days_overdue: int
    balance_cents: int
    base_cents: int  # balance excluding earlier late-fee lines: fees never compound
    percent_bp: int
    percent_fee_cents: int
    flat_fee_cents: int
    fee_cents: int
    fees_so_far: int


class LateFeePreviewOut(BaseModel):
    configured: bool  # a percent or flat fee is set in Settings
    percent_bp: int
    flat_cents: int
    grace_days: int
    max_per_invoice: int
    rows: list[LateFeeRow]


class LateFeeApplyIn(BaseModel):
    invoice_ids: list[int] = Field(min_length=1, max_length=200)


class LateFeeAppliedOut(ORM):
    id: int
    organization_id: int
    invoice_id: int
    charge_id: int
    days_overdue: int
    base_cents: int
    percent_bp: int
    flat_cents: int
    fee_cents: int
    applied_at: datetime


class ProductIn(BaseModel):
    sku: str | None = Field(default=None, max_length=64)
    name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    unit_price_cents: int = Field(ge=0, le=1_000_000_00)
    cost_cents: int | None = Field(default=None, ge=0, le=1_000_000_00)
    taxable: bool = True
    category: Literal["hardware", "software", "license", "other"] | None = None


class ProductPatch(BaseModel):
    sku: str | None = Field(default=None, max_length=64)
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    unit_price_cents: int | None = Field(default=None, ge=0, le=1_000_000_00)
    cost_cents: int | None = Field(default=None, ge=0, le=1_000_000_00)
    taxable: bool | None = None
    category: Literal["hardware", "software", "license", "other"] | None = None


class ProductOut(ORM):
    id: int
    sku: str | None
    name: str
    description: str | None
    unit_price_cents: int
    cost_cents: int | None
    taxable: bool
    archived_at: datetime | None
    category: str | None = None


class AgreementIn(BaseModel):
    organization_id: int
    name: str = Field(min_length=1, max_length=200)
    type: AgreementType
    unit_price_cents: int = Field(ge=0, le=1_000_000_00)
    quantity: int = Field(default=1, ge=0, le=100_000)
    taxable: bool = False
    start_date: date
    end_date: date | None = None
    notes: str | None = None
    block_minutes: int | None = Field(
        default=None,
        le=BLOCK_MINUTES_MAX,
        description="Included minutes per month; required for (and only for) type block",
    )
    all_inclusive: bool = Field(
        default=False, description="Flat only: attached time is covered by the fee"
    )
    rollover: Rollover = Field(default="expire", description="Block only: unused minutes")
    rollover_cap_minutes: int | None = Field(
        default=None, ge=1, le=ROLLOVER_CAP_MAX, description="Block only: most minutes carried"
    )


class AgreementPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    type: AgreementType | None = None
    unit_price_cents: int | None = Field(default=None, ge=0, le=1_000_000_00)
    quantity: int | None = Field(default=None, ge=0, le=100_000)
    taxable: bool | None = None
    start_date: date | None = None
    end_date: date | None = None
    notes: str | None = None
    block_minutes: int | None = Field(
        default=None,
        le=BLOCK_MINUTES_MAX,
        description="Included minutes per month (block only); cleared when the type changes",
    )
    all_inclusive: bool | None = Field(
        default=None, description="Flat only; reset when the type changes"
    )
    rollover: Rollover | None = Field(
        default=None, description="Block only; reset when the type changes"
    )
    rollover_cap_minutes: int | None = Field(
        default=None, ge=1, le=ROLLOVER_CAP_MAX, description="Block only; null clears the cap"
    )
    reason: str | None = Field(default=None, max_length=500, description="Why the quantity changed")


class AgreementOut(ORM):
    id: int
    organization_id: int
    organization_name: str
    name: str
    type: AgreementType
    unit_price_cents: int | None = Field(
        description="Withheld (null) for people without invoice:read"
    )
    quantity: int
    taxable: bool
    start_date: date
    end_date: date | None
    notes: str | None
    block_minutes: int | None
    all_inclusive: bool
    rollover: Rollover
    rollover_cap_minutes: int | None
    monthly_amount_cents: int | None = Field(
        description="Unit price x quantity (block: the price), before tax."
        " Null without invoice:read",
    )


class QuantityLogOut(ORM):
    id: int
    old_quantity: int | None
    new_quantity: int
    reason: str | None
    changed_by: int | None
    changed_at: datetime


class DeviceCountOut(BaseModel):
    rmm_devices: int
    agreement_quantity: int
    differs: bool


class ChargeIn(BaseModel):
    organization_id: int
    product_id: int | None = None
    ticket_id: int | None = None
    description: str | None = Field(default=None, max_length=500)
    quantity: Decimal = Field(default=Decimal(1), gt=0, le=Decimal(100000), decimal_places=4)
    unit_price_cents: int | None = Field(default=None, ge=0, le=1_000_000_00)
    taxable: bool | None = None
    charged_on: date | None = None


class ChargeOut(ORM):
    id: int
    organization_id: int
    product_id: int | None
    ticket_id: int | None
    description: str
    quantity: Decimal
    unit_price_cents: int
    taxable: bool
    charged_on: date
    invoice_line_id: int | None
    voided_at: datetime | None


class LineOut(ORM):
    id: int
    invoice_id: int
    position: int
    kind: LineKind
    description: str
    quantity: Decimal
    unit_price_cents: int
    amount_cents: int
    tax_rate_bp: int
    tax_cents: int
    agreement_id: int | None
    period_start: date | None


TaxAs = Literal["services", "products"]


class LineIn(BaseModel):
    description: str = Field(min_length=1, max_length=1000)
    quantity: Decimal = Field(
        default=Decimal(1), decimal_places=4, ge=Decimal(-100000), le=Decimal(100000)
    )
    unit_price_cents: int = Field(
        ge=-1_000_000_00, le=1_000_000_00, description="Negative = credit"
    )
    taxable: bool = False
    tax_as: TaxAs | None = Field(
        default=None, description="Which of the client's rates a taxable line gets"
    )


class LinePatch(BaseModel):
    description: str | None = Field(default=None, min_length=1, max_length=1000)
    quantity: Decimal | None = Field(
        default=None, decimal_places=4, ge=Decimal(-100000), le=Decimal(100000)
    )
    unit_price_cents: int | None = Field(default=None, ge=-1_000_000_00, le=1_000_000_00)
    taxable: bool | None = Field(default=None, description="Taxed at the client's rate when true")
    tax_as: TaxAs | None = Field(
        default=None, description="Which of the client's rates a taxable line gets"
    )


class InvoiceOut(BaseModel):
    id: int
    number: str | None
    organization_id: int
    organization_name: str
    status: InvoiceStatus
    billing_run_id: int | None
    period_start: date | None
    period_end: date | None
    invoice_date: date | None
    due_date: date | None
    terms_days: int | None
    subtotal_cents: int
    tax_cents: int
    total_cents: int
    memo: str | None
    warnings: list[str]
    void_reason: str | None
    created_at: datetime
    finalized_at: datetime | None
    voided_at: datetime | None
    # payment state: only meaningful for finalized invoices (None otherwise)
    paid_cents: int | None = None
    written_off_cents: int | None = None
    credited_cents: int | None = None
    balance_cents: int | None = None
    payment_status: "PaymentStatus | None" = None
    is_overdue: bool = False
    days_past_due: int = 0


class InvoiceDetailOut(InvoiceOut):
    lines: list[LineOut]
    payments: "list[InvoicePaymentLine]" = Field(default_factory=list)
    write_offs: "list[WriteOffOut]" = Field(default_factory=list)


class InvoiceIn(BaseModel):
    organization_id: int
    memo: str | None = None
    include_unbilled: bool = True  # pull in uninvoiced billable time and product charges


class InvoicePatch(BaseModel):
    memo: str | None = None


class FinalizeIn(BaseModel):
    invoice_date: date | None = Field(default=None, description="Defaults to today")


class VoidIn(BaseModel):
    reason: str | None = Field(default=None, max_length=1000)


class RunIn(BaseModel):
    period: str = Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$", description="YYYY-MM")


class RunOut(BaseModel):
    id: int
    period_start: date
    period_end: date
    status: RunStatus
    created_at: datetime
    reviewed_at: datetime | None
    finalized_at: datetime | None
    invoice_count: int
    total_cents: int
    warnings: list[str]


class RunDetailOut(RunOut):
    invoices: list[InvoiceOut]


# ---------------------------------------------------------------------------------------
# Payment tracking
# ---------------------------------------------------------------------------------------
PaymentMethod = Literal["check", "ach", "card", "cash", "other"]
PaymentStatus = Literal["unpaid", "partial", "paid", "written_off"]


class ApplyIn(BaseModel):
    invoice_id: int
    amount_cents: int = Field(gt=0, le=1_000_000_000_00)


class PaymentIn(BaseModel):
    organization_id: int
    amount_cents: int = Field(gt=0, le=1_000_000_000_00)
    received_on: date | None = Field(default=None, description="Defaults to today")
    method: PaymentMethod
    reference: str | None = Field(
        default=None, max_length=200, description="Check number, ACH id..."
    )
    notes: str | None = None
    applications: list[ApplyIn] = Field(default_factory=list, description="Invoices this pays")


class ReasonIn(BaseModel):
    reason: str = Field(min_length=3, max_length=1000)


class ApplicationOut(ORM):
    id: int
    payment_id: int
    invoice_id: int
    amount_cents: int
    created_at: datetime
    voided_at: datetime | None
    void_reason: str | None


class PaymentOut(BaseModel):
    id: int
    organization_id: int
    organization_name: str
    amount_cents: int
    received_on: date
    method: PaymentMethod
    reference: str | None
    notes: str | None
    status: Literal["active", "void"]
    applied_cents: int
    refunded_cents: int = 0
    unapplied_cents: int  # credit still available to apply or refund (0 for voided payments)
    void_reason: str | None
    voided_at: datetime | None
    created_at: datetime


class RefundIn(BaseModel):
    amount_cents: int = Field(gt=0, le=1_000_000_000_00)
    refunded_on: date | None = Field(default=None, description="Defaults to today")
    application_id: int | None = Field(
        default=None,
        description="Refund money that paid an invoice: the invoice owes this amount again",
    )
    method: PaymentMethod
    reference: str | None = Field(default=None, max_length=200)
    reason: str = Field(min_length=3, max_length=1000)


class RefundOut(ORM):
    id: int
    payment_id: int
    organization_id: int
    amount_cents: int
    refunded_on: date
    method: PaymentMethod
    reference: str | None
    reason: str
    created_at: datetime
    voided_at: datetime | None
    void_reason: str | None


class PaymentDetailOut(PaymentOut):
    applications: list[ApplicationOut]
    refunds: list[RefundOut] = []


class CreditMemoLineIn(BaseModel):
    description: str = Field(min_length=1, max_length=1000)
    quantity: Decimal = Field(default=Decimal(1), gt=0, le=Decimal("100000"))
    unit_price_cents: int = Field(gt=0, le=1_000_000_00)
    taxable: bool = False
    tax_as: TaxAs | None = Field(
        default=None,
        description="Which of the client's rates a taxable line gets, when no invoice is named",
    )
    tax_rate_bp: int | None = Field(
        default=None,
        ge=1,
        le=10000,
        description="Which of the named invoice's rates a taxable line gets; "
        "needed only when that invoice has more than one",
    )


class CreditMemoIn(BaseModel):
    organization_id: int
    reason: str = Field(min_length=3, max_length=1000)
    memo_date: date | None = Field(default=None, description="Defaults to today")
    invoice_id: int | None = Field(default=None, description="The invoice this corrects")
    lines: list[CreditMemoLineIn] = Field(min_length=1, max_length=100)
    applications: list[ApplyIn] = Field(
        default_factory=list, description="Invoices to apply it to right away"
    )


class CreditMemoLineOut(ORM):
    position: int
    description: str
    quantity: Decimal
    unit_price_cents: int
    amount_cents: int
    tax_rate_bp: int
    tax_cents: int


class MemoApplicationOut(ORM):
    id: int
    memo_id: int
    invoice_id: int
    amount_cents: int
    created_at: datetime
    voided_at: datetime | None
    void_reason: str | None


class CreditMemoOut(BaseModel):
    id: int
    number: str
    organization_id: int
    organization_name: str
    memo_date: date
    reason: str
    invoice_id: int | None
    subtotal_cents: int
    tax_cents: int
    total_cents: int
    status: Literal["active", "void"]
    applied_cents: int
    unapplied_cents: int  # client credit still available (0 for voided memos)
    void_reason: str | None
    voided_at: datetime | None
    created_at: datetime


class CreditMemoDetailOut(CreditMemoOut):
    lines: list[CreditMemoLineOut]
    applications: list[MemoApplicationOut]


class WriteOffIn(BaseModel):
    amount_cents: int | None = Field(
        default=None, gt=0, description="Defaults to the whole balance"
    )
    reason: str = Field(min_length=3, max_length=1000)


class WriteOffOut(ORM):
    id: int
    invoice_id: int
    amount_cents: int
    reason: str
    created_at: datetime
    voided_at: datetime | None
    void_reason: str | None


class InvoicePaymentLine(BaseModel):
    application_id: int
    payment_id: int
    amount_cents: int
    received_on: date
    method: PaymentMethod
    reference: str | None
    voided_at: datetime | None
    void_reason: str | None


class AgingRow(BaseModel):
    organization_id: int
    organization_name: str
    current_cents: int  # not yet due
    d1_30_cents: int
    d31_60_cents: int
    d61_90_cents: int
    d90_plus_cents: int
    total_open_cents: int
    credit_cents: int  # unapplied payments on account
    open_invoice_count: int
    overdue_invoice_count: int
    oldest_days_past_due: int


class ReceivablesOut(BaseModel):
    as_of: date
    rows: list[AgingRow]
    totals: AgingRow


# resolve the forward references used by the invoice models above
InvoiceOut.model_rebuild()
InvoiceDetailOut.model_rebuild()
RunDetailOut.model_rebuild()


# ---------------------------------------------------------------------------------------
# Statements and payment reminders
# ---------------------------------------------------------------------------------------
NoticeStatus = Literal["pending", "sent", "dismissed", "expired"]


class ReminderStageOut(ORM):
    id: int
    position: int
    name: str
    days_past_due: int
    subject: str
    body: str
    enabled: bool


class ReminderStagePatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    days_past_due: int | None = Field(default=None, ge=0, le=365)
    subject: str | None = Field(default=None, min_length=1, max_length=500)
    body: str | None = Field(default=None, min_length=1, max_length=10_000)
    enabled: bool | None = None


class StatementOut(BaseModel):
    id: int
    organization_id: int
    as_of: date
    created_at: datetime
    total_due_cents: int
    overdue_cents: int
    credit_cents: int
    invoice_count: int
    snapshot: dict


class NoticeInvoiceOut(BaseModel):
    invoice_id: int
    number: str | None
    due_date: date | None
    balance_cents: int
    days_past_due: int
    new_stage: bool  # this invoice reaches a reminder stage with this notice


class NoticeOut(BaseModel):
    id: int
    kind: Literal["reminder", "statement", "invoice"]
    organization_id: int
    organization_name: str
    status: NoticeStatus
    manual: bool
    stage_name: str | None
    subject: str
    body_text: str
    to_emails: list[str]
    blocked_reason: str | None
    statement_id: int | None
    stale: bool  # numbers changed since it was prepared: refresh before sending
    total_due_cents: int
    created_at: datetime
    decided_at: datetime | None
    dismiss_reason: str | None
    email_status: str | None  # pending | sent | failed once approved
    auto_send_at: datetime | None  # when it goes out by itself; null = waits for a person
    auto_sent: bool  # went out by itself, with nobody approving it
    invoices: list[NoticeInvoiceOut]


class NoticePatch(BaseModel):
    subject: str | None = Field(default=None, max_length=998)
    body_text: str | None = Field(default=None, max_length=20_000)


class NoticeSendIn(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=200)


class SendResult(BaseModel):
    id: int
    ok: bool
    error: str | None = None


class PrepareOut(BaseModel):
    created: int
    notice_ids: list[int]


class ReminderIn(BaseModel):
    invoice_ids: list[int] | None = Field(
        default=None, description="Default: all of the client's overdue invoices"
    )


class EmailStatementIn(BaseModel):
    send: bool = Field(default=False, description="true = approve and queue it immediately")


# ---- reports ----
class RevenueRow(BaseModel):
    invoices: int
    time_cents: int
    product_cents: int
    agreement_cents: int
    manual_cents: int
    project_cents: int
    subtotal_cents: int
    tax_cents: int
    total_cents: int


class RevenueClient(RevenueRow):
    organization_id: int
    organization_name: str


class RevenueMonth(RevenueRow):
    month: date


class RevenueOut(BaseModel):
    start: date
    end: date
    clients: list[RevenueClient]
    months: list[RevenueMonth]
    totals: RevenueRow


class UnbilledRow(BaseModel):
    organization_id: int
    organization_name: str
    time_entries: int
    billable_minutes: int
    time_value_cents: int
    unpriced_minutes: int
    oldest_work_date: date | None
    charges: int
    charges_cents: int
    expenses: int
    expenses_cents: int
    total_cents: int


class UnbilledTotals(BaseModel):
    time_entries: int
    billable_minutes: int
    time_value_cents: int
    unpriced_minutes: int
    charges: int
    charges_cents: int
    expenses: int
    expenses_cents: int
    total_cents: int


class UnbilledOut(BaseModel):
    through: date
    rows: list[UnbilledRow]
    totals: UnbilledTotals


class RecurringMonth(BaseModel):
    month: date
    contracted_cents: int
    agreements: int
    clients: int
    invoiced_cents: int


class RecurringOut(BaseModel):
    months: list[RecurringMonth]


# ---- client portal ----
class PortalLinkIn(BaseModel):
    email: EmailStr


class PortalVerifyIn(BaseModel):
    token: str = Field(min_length=20, max_length=200)


class PortalMeOut(BaseModel):
    contact_name: str
    email: str | None
    organization_name: str
    company_name: str | None
    can_see_billing: bool
    can_see_all_tickets: bool
    can_see_devices: bool = False
    can_sign_quotes: bool = False
    can_see_security: bool = False
    phone: str | None = None
    title: str | None = None
    timezone: str
    support_email: str | None = None
    support_phone: str | None = None


class PortalNoticeOut(BaseModel):
    detail: str


class PortalInvoiceOut(BaseModel):
    id: int
    number: str
    invoice_date: date
    due_date: date
    total_cents: int
    paid_cents: int
    balance_cents: int
    status: Literal["paid", "partial", "unpaid", "written_off"]
    is_overdue: bool
    days_past_due: int


class PortalLineOut(BaseModel):
    description: str
    quantity: str
    unit_price_cents: int
    amount_cents: int
    tax_cents: int


class PortalPaymentOut(BaseModel):
    received_on: date
    amount_cents: int


class PortalInvoiceDetail(PortalInvoiceOut):
    subtotal_cents: int
    tax_cents: int
    lines: list[PortalLineOut]
    payments: list[PortalPaymentOut]


class PortalCreditUse(BaseModel):
    invoice_id: int
    invoice_number: str
    amount_cents: int


class PortalCreditMemoOut(BaseModel):
    id: int
    number: str
    memo_date: date
    total_cents: int
    remaining_cents: int  # credit not yet applied to an invoice
    applied_to: list[PortalCreditUse]


class PortalTicketOut(BaseModel):
    id: int
    number: int
    subject: str
    status: str
    status_name: str
    created_at: datetime
    updated_at: datetime
    mine: bool
    requested_by: str | None = None


class PortalNoteOut(BaseModel):
    id: int
    author: str
    from_you: bool
    from_support: bool
    body: str
    created_at: datetime


class PortalFieldOut(BaseModel):
    name: str
    value: Any


class PortalTicketDetail(PortalTicketOut):
    description: str | None
    custom_fields: list[PortalFieldOut]
    notes: list[PortalNoteOut]


class PortalTicketIn(BaseModel):
    subject: str = Field(min_length=3, max_length=200)
    description: str = Field(min_length=1, max_length=10_000)
    type_id: int | None = None  # one of GET /portal/ticket-types
    custom_values: dict[str, Any] = Field(default_factory=dict)  # keys are custom field ids


class PortalTypeFieldOut(ORM):
    id: int
    name: str
    field_type: CustomFieldType
    options: list[str] | None
    required: bool


class PortalTicketTypeOut(BaseModel):
    id: int
    name: str
    fields: list[PortalTypeFieldOut]


class PortalReplyIn(BaseModel):
    body: str = Field(min_length=1, max_length=10_000)


class WeekSubmitIn(BaseModel):
    week_start: date
    user_id: int | None = None  # admin only; defaults to the caller


class WeekUserIn(BaseModel):
    user_id: int
    week_start: date


class WeekReturnIn(WeekUserIn):
    reason: str = Field(min_length=1, max_length=1000)

    @field_validator("reason")
    @classmethod
    def _reason(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Say why the week is being returned")
        return v


class TimesheetStatusOut(ORM):
    user_id: int
    week_start: date
    status: Literal["submitted", "approved", "returned"]
    submitted_at: datetime | None
    approved_at: datetime | None
    return_reason: str | None


class TimesheetQueueRow(BaseModel):
    id: int
    user_id: int
    user_name: str
    week_start: date
    status: Literal["submitted", "approved", "returned"]
    submitted_at: datetime | None
    approved_at: datetime | None
    return_reason: str | None
    total_minutes: int


# ---- expenses ----
class ExpenseIn(BaseModel):
    kind: Literal["expense", "mileage"] = "expense"
    expense_date: date | None = None
    category_id: int | None = None  # required for kind=expense
    description: str = Field(min_length=1, max_length=2000)
    amount_cents: int | None = Field(default=None, gt=0, le=100_000_000)  # expense only
    miles: Decimal | None = Field(default=None, gt=0, le=10_000, decimal_places=2)  # mileage only
    reimbursable: bool = False
    billable: bool = False
    taxable: bool = False
    markup_bp: int = Field(default=0, ge=0, le=100_000)
    organization_id: int | None = None
    ticket_id: int | None = None
    user_id: int | None = None  # admin only; defaults to the caller


class ExpensePatch(BaseModel):
    expense_date: date | None = None
    category_id: int | None = None
    description: str | None = Field(default=None, min_length=1, max_length=2000)
    amount_cents: int | None = Field(default=None, gt=0, le=100_000_000)
    miles: Decimal | None = Field(default=None, gt=0, le=10_000, decimal_places=2)
    reimbursable: bool | None = None
    billable: bool | None = None
    taxable: bool | None = None
    markup_bp: int | None = Field(default=None, ge=0, le=100_000)
    organization_id: int | None = None
    ticket_id: int | None = None
    clear_client: bool = False  # explicitly remove the client (and ticket)


class ReceiptOut(ORM):
    id: int
    filename: str
    content_type: str
    size_bytes: int
    created_at: datetime


class ExpenseOut(BaseModel):
    id: int
    user_id: int
    user_name: str
    expense_date: date
    kind: Literal["expense", "mileage"]
    category_id: int | None
    category_name: str | None
    description: str
    miles: Decimal | None
    mileage_rate_cents: int | None
    amount_cents: int
    reimbursable: bool
    billable: bool
    taxable: bool
    markup_bp: int
    client_price_cents: int
    organization_id: int | None
    organization_name: str | None
    ticket_id: int | None
    invoiced: bool
    voided_at: datetime | None
    reimbursed_on: date | None
    reimbursement_reference: str | None
    receipts: list[ReceiptOut]


class ReimbursementIn(BaseModel):
    expense_ids: list[int] = Field(min_length=1, max_length=500)
    reimbursed_on: date | None = None  # defaults to today
    reference: str | None = Field(default=None, max_length=100)


class ReimbursementUndoIn(BaseModel):
    expense_ids: list[int] = Field(min_length=1, max_length=500)


class ReimbursementListOut(BaseModel):
    items: list[ExpenseOut]
    count: int  # everything that matches, even when `items` is cut at 500
    total_cents: int


class ReimbursementResultOut(BaseModel):
    count: int
    total_cents: int


# ---- api keys ----
class ApiKeyCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    permissions: list[str]
    expires_in_days: int = Field(365, ge=1, le=730)


class ApiKeyOut(BaseModel):
    id: int
    name: str
    prefix: str
    permissions: list[str]
    owner_id: int
    owner_name: str
    expires_at: datetime | None
    revoked_at: datetime | None
    last_used_at: datetime | None
    created_at: datetime
    state: Literal["active", "expired", "revoked"]


class ApiKeyCreated(BaseModel):
    key: ApiKeyOut
    token: str


# ---- webhooks ----
class WebhookCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    kind: str
    url: str = Field(min_length=1, max_length=2000)
    events: list[str]


class WebhookPatch(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=100)
    url: str | None = Field(None, min_length=1, max_length=2000)
    events: list[str] | None = None
    enabled: bool | None = None


class WebhookOut(BaseModel):
    id: int
    name: str
    kind: Literal["generic", "teams"]
    url_host: str
    url_preview: str
    events: list[str]
    enabled: bool
    consecutive_failures: int
    last_success_at: datetime | None
    last_failure_at: datetime | None
    created_at: datetime


class WebhookCreated(BaseModel):
    endpoint: WebhookOut
    secret: str


class WebhookDeliveryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    endpoint_id: int
    event_id: uuid.UUID
    event_type: str
    status: Literal["pending", "delivered", "failed"]
    attempts: int
    next_attempt_at: datetime
    last_status_code: int | None
    last_error: str | None
    delivered_at: datetime | None
    created_at: datetime


class WebhookTestOut(BaseModel):
    queued: int


# ---- automation ----
class RuleIn(BaseModel):
    name: str
    trigger: str
    enabled: bool = True
    conditions: list[dict[str, Any]] = Field(default_factory=list)
    actions: list[dict[str, Any]] = Field(default_factory=list)
    position: int = 0


class RulePatch(BaseModel):
    name: str | None = None
    trigger: str | None = None
    enabled: bool | None = None
    conditions: list[dict[str, Any]] | None = None
    actions: list[dict[str, Any]] | None = None
    position: int | None = None


class RuleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    enabled: bool
    trigger: str
    conditions: list[dict[str, Any]]
    actions: list[dict[str, Any]]
    position: int
    disabled_reason: str | None
    fire_count: int
    last_fired_at: datetime | None
    archived_at: datetime | None
    created_at: datetime
    updated_at: datetime


class RuleTest(BaseModel):
    rule_id: int | None = None
    rule: RuleIn | None = None
    ticket_id: int


class TraceCondition(BaseModel):
    field: str | None
    op: str | None
    value: Any = None
    actual: Any = None
    matched: bool


class TraceAction(BaseModel):
    type: str
    params: dict[str, Any]
    status: str
    detail: str


class RunTrace(BaseModel):
    conditions: list[TraceCondition]
    actions: list[TraceAction]


class RuleRunOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    rule_id: int
    event_id: uuid.UUID
    event_type: str
    ticket_id: int | None
    matched: bool
    trace: RunTrace
    created_at: datetime


class RuleTestOut(BaseModel):
    matched: bool
    trigger: str
    conditions: list[TraceCondition]
    actions: list[TraceAction]


class HuduArticleOut(BaseModel):
    """A link to a Hudu article. The article content never leaves the server."""

    id: str
    title: str
    url: str
    updated_at: datetime | None
    scope: Literal["client", "global"]


class HuduArticlesOut(BaseModel):
    configured: bool
    articles: list[HuduArticleOut]
    error: str | None = None
    hudu_url: str | None = None  # the Hudu base URL whenever it is configured


# ---- setup wizard (onboarding) ----
# No response here ever carries a client secret or token.
_APP_ID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


def _wizard_mailbox(v: str) -> str:
    v = v.strip().lower()
    # The address is pasted into PowerShell inside '...': refuse quote, backtick and $ too.
    if not _EMAIL_RE.fullmatch(v) or any(c in v for c in "'`$"):
        raise ValueError("Enter a valid email address")
    return v


WizardMailbox = Annotated[str, AfterValidator(_wizard_mailbox)]


class OnboardingMailAppIn(BaseModel):
    mailbox: WizardMailbox


class OnboardingConnectIn(BaseModel):
    kind: Literal["portal", "mail"]
    app_id: str
    mailbox: WizardMailbox | None = None  # mail only: fills the PowerShell and mail-mailbox

    @field_validator("app_id")
    @classmethod
    def _app_id(cls, v: str) -> str:
        v = v.strip().lower()
        if not _APP_ID.fullmatch(v):
            raise ValueError("Enter the Application (client) ID, a GUID")
        return v


class OnboardingAppExistsOut(BaseModel):
    detail: str
    app_id: str


class OnboardingPortalAppOut(BaseModel):
    app_id: str
    created: bool


class OnboardingMailAppOut(BaseModel):
    app_id: str
    service_principal_object_id: str
    created: bool
    powershell: str


class OnboardingConnectOut(BaseModel):
    kind: Literal["portal", "mail"]
    app_id: str
    connected: bool
    secret_created: bool
    differences: list[str]
    service_principal_object_id: str | None
    powershell: str | None


class OnboardingStepOut(BaseModel):
    step: Literal["staff_sso", "portal_sso", "mail", "calendar"]
    status: Literal["ok", "missing", "error", "restart_needed"]
    message: str


class OnboardingStatusOut(BaseModel):
    steps: list[OnboardingStepOut]


class OnboardingFinishOut(BaseModel):
    removed_scopes: list[str]
