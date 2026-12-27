"""Schemas for the Phase 14 client-portal additions (SSO, attachments, self-service, exports)."""

from datetime import datetime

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
