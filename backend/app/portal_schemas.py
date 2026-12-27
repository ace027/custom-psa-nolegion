"""Schemas for the Phase 14 client-portal additions (SSO, attachments, self-service, exports)."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class PortalLoginOptionsOut(BaseModel):
    sso: bool  # "Sign in with Microsoft" is configured and the portal is turned on
    company_name: str | None
    support_email: str | None
    support_phone: str | None
    link_minutes: int  # how long an emailed sign-in link works


class PortalAttachmentIn(BaseModel):
    filename: str = Field(min_length=1, max_length=300)
    # The size cap comes from settings.max_attachment_bytes: the request body is bounded before it
    # is parsed (portal_files.SizeLimitedRoute) and the decoded size is re-checked in _decode.
    content_base64: str = Field(min_length=1)


class PortalAttachmentOut(BaseModel):
    id: int
    filename: str
    size_bytes: int
    created_at: datetime
    scan_status: str  # not_scanned | pending | clean | infected | failed


class PortalContactPatch(BaseModel):
    """What a contact may change about themselves. Email is deliberately absent (extra=forbid).

    PATCH semantics: only the fields sent are changed (model_fields_set). `name` may be left out
    but not cleared; phone and title are cleared with null or a blank string.
    """

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=200)
    phone: str | None = Field(default=None, max_length=50)
    title: str | None = Field(default=None, max_length=100)

    @field_validator("name", mode="before")
    @classmethod
    def _strip_name(cls, v):
        if v is None:
            raise ValueError("name cannot be cleared")
        return v.strip() if isinstance(v, str) else v

    @field_validator("phone", "title", mode="before")
    @classmethod
    def _blank_to_none(cls, v):
        if isinstance(v, str):
            v = v.strip()
            return v or None
        return v


# ---- proposals ----
def _one_line(v):
    """Trim, and turn control characters (which Postgres or a PDF cannot hold) into spaces."""
    return " ".join("".join(c if c.isprintable() else " " for c in v).split())


class PortalQuoteOut(BaseModel):
    id: int
    number: str
    version: int
    kind: str  # new | reprice
    status: Literal["open", "expired", "signed", "accepted", "declined", "withdrawn"]
    price_cents: int  # per month
    term_months: int
    effective_date: date | None  # reprice: when the new price starts
    valid_until: date | None


class PortalQuoteLine(BaseModel):
    description: str
    quantity: int
    unit_cents: int
    amount_cents: int


class PortalQuoteFactor(BaseModel):
    label: str
    reason: str
    bp: int  # basis points added to the base price


class PortalQuoteDetail(PortalQuoteOut):
    client_name: str
    client_address: str | None
    seller_name: str | None
    seller_address: str | None
    prepared: date
    included: str
    found: str  # what the price is based on
    price_note: str
    intro_text: str | None
    base_lines: list[PortalQuoteLine]
    base_cents: int
    factors: list[PortalQuoteFactor]
    adjustment_cents: int
    consent_text: str
    terms_sha256: str  # send back when signing: proves which terms were on screen
    signed_by: str | None
    signed_at: datetime | None


class PortalQuoteSignIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    title: str | None = Field(default=None, max_length=100)
    agree: Literal[True]
    terms_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")

    @field_validator("name", "title", mode="before")
    @classmethod
    def _clean(cls, v):
        return (_one_line(v) or None) if isinstance(v, str) else v


class PortalQuoteDeclineIn(BaseModel):
    note: str | None = Field(default=None, max_length=1000)

    @field_validator("note", mode="before")
    @classmethod
    def _clean(cls, v):
        return (_one_line(v) or None) if isinstance(v, str) else v


class PortalSecurityCheckOut(BaseModel):
    check: str
    label: str
    problems: int | None  # None = not measured, which is not the same as no problems
    accepted: int  # known problems that are accepted for now; not in problems
    not_measured: int | None  # devices that could not be checked for this


class PortalSecurityOut(BaseModel):
    """Counts only: the client's portal never lists which devices are weak."""

    as_of: datetime | None
    out_of_date: bool
    devices: int
    score: int | None  # 0 to 100; None when less than min_coverage percent was measured
    coverage: int | None
    min_coverage: int
    checks: list[PortalSecurityCheckOut]
    not_measured: list[str]


class PortalSecurityReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime
    score: int | None
