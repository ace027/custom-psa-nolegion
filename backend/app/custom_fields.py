"""Custom fields on tickets: definitions per ticket type, values validated on the way in.

Values are stored on the ticket as JSON keyed by the field id (as a string), so renaming a field
never loses data. Fields that are archived, or that belong to a different type than the ticket's
current one, keep their stored values but are neither shown nor validated."""

import math
import re
from datetime import date
from typing import Any

from sqlalchemy import ColumnElement, and_, or_, select

from app.deps import Ctx
from app.errors import Conflict
from app.models import CustomField, Ticket, TicketType

MAX_TEXT = 2000
MAX_OPTIONS = 50
_ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def active_fields(ctx: Ctx, type_id: int | None) -> list[CustomField]:
    if type_id is None:
        return []
    return list(
        ctx.db.execute(
            select(CustomField)
            .where(CustomField.ticket_type_id == type_id, CustomField.archived_at.is_(None))
            .order_by(CustomField.position, CustomField.id)
        ).scalars()
    )


def validate_options(field_type: str, options: list[str] | None) -> list[str] | None:
    if field_type != "dropdown":
        if options:
            raise Conflict("Only dropdown fields have options")
        return None
    cleaned = [o.strip() for o in (options or []) if o and o.strip()]
    if not cleaned:
        raise Conflict("A dropdown needs at least one option")
    if len(cleaned) > MAX_OPTIONS or len({o.lower() for o in cleaned}) != len(cleaned):
        raise Conflict(f"Options must be unique, at most {MAX_OPTIONS}")
    if any(len(o) > 100 for o in cleaned):
        raise Conflict("Options are limited to 100 characters")
    return cleaned


def _finite(value: int | float) -> bool:
    """False for NaN, infinities and whole numbers too large to be a float."""
    try:
        return math.isfinite(value)
    except OverflowError:
        return False


def _check(field: CustomField, value: Any) -> Any:
    t = field.field_type
    bad = Conflict(f"'{field.name}' has an invalid value")
    if t == "text":
        if not isinstance(value, str) or len(value) > MAX_TEXT:
            raise Conflict(f"'{field.name}' must be text up to {MAX_TEXT} characters")
        if "\x00" in value:  # the database cannot store it
            raise Conflict(f"'{field.name}' contains a character that cannot be saved")
        return value.strip()
    if t == "number":
        if isinstance(value, bool) or not isinstance(value, int | float) or not _finite(value):
            raise Conflict(f"'{field.name}' must be a number")
        return value
    if t == "date":
        if not isinstance(value, str) or not _ISO_DATE.match(value):
            raise Conflict(f"'{field.name}' must be a date (YYYY-MM-DD)")
        try:
            date.fromisoformat(value)
        except ValueError:
            raise Conflict(f"'{field.name}' is not a real date") from None
        return value
    if t == "dropdown":
        if value not in (field.options or []):
            raise Conflict(f"'{field.name}' must be one of: {', '.join(field.options or [])}")
        return value
    if t == "checkbox":
        if not isinstance(value, bool):
            raise Conflict(f"'{field.name}' must be true or false")
        return value
    raise bad


def _empty(value: Any) -> bool:
    return value is None or (isinstance(value, str) and not value.strip())


def merge_values(
    ctx: Ctx,
    type_id: int | None,
    existing: dict,
    incoming: dict | None,
    *,
    enforce_required: bool,
    client_only: bool = False,
) -> dict:
    """Return the new stored dict. `incoming` keys are field ids; a null/blank value clears.
    `client_only`: a client is filling the form, so fields not shown to clients are unknown to
    them: they can neither set one nor be stopped by a required one."""
    fields = {
        str(f.id): f for f in active_fields(ctx, type_id) if f.client_visible or not client_only
    }
    merged = dict(existing or {})
    for key, value in (incoming or {}).items():
        field = fields.get(str(key))
        if field is None:
            raise Conflict(f"Unknown field {key} for this ticket type")
        if _empty(value):
            merged.pop(str(key), None)
        else:
            merged[str(key)] = _check(field, value)
    if enforce_required:
        for key, field in fields.items():
            value = merged.get(key)
            missing = _empty(value) or (field.field_type == "checkbox" and value is not True)
            if field.required and missing:
                what = "must be ticked" if field.field_type == "checkbox" else "is required"
                raise Conflict(f"'{field.name}' {what}")
    return merged


def definitions_with_values(ctx: Ctx, type_id: int | None, values: dict) -> list[dict]:
    return [
        dict(
            field_id=f.id,
            name=f.name,
            field_type=f.field_type,
            options=f.options,
            required=f.required,
            client_visible=f.client_visible,
            value=(values or {}).get(str(f.id)),
        )
        for f in active_fields(ctx, type_id)
    ]


def client_types(ctx: Ctx) -> list[dict]:
    """What a client may choose on the portal's new-ticket form: active types that have at least
    one active field shown to clients, with only those fields."""
    rows = ctx.db.execute(
        select(TicketType, CustomField)
        .join(CustomField, CustomField.ticket_type_id == TicketType.id)
        .where(
            TicketType.archived_at.is_(None),
            CustomField.archived_at.is_(None),
            CustomField.client_visible.is_(True),
        )
        .order_by(TicketType.name, TicketType.id, CustomField.position, CustomField.id)
    )
    types: dict[int, dict] = {}
    for t, f in rows:
        types.setdefault(t.id, dict(id=t.id, name=t.name, fields=[]))["fields"].append(f)
    return list(types.values())


_FILTER = re.compile(r"^(\d{1,18}):(.+)$", re.DOTALL)


def list_filter(ctx: Ctx, raw: str) -> ColumnElement[bool]:
    """Turn '<field id>:<value>' into a ticket condition. Text matches part of the value, the
    other types match exactly; an unticked checkbox includes tickets where it was never set.
    Only tickets of the field's own type match: others may hold an old, hidden value."""
    m = _FILTER.match(raw)
    if m is None or "\x00" in raw:
        raise Conflict("A custom field filter looks like <field id>:<value>")
    field = ctx.db.get(CustomField, int(m[1]))
    if field is None or field.archived_at is not None:
        raise Conflict("That custom field does not exist or is archived")
    key, text, t = str(field.id), m[2].strip(), field.field_type
    stored = Ticket.custom_values
    if t == "text":
        match = stored[key].astext.icontains(text, autoescape=True)
    elif t == "checkbox":
        if text not in ("true", "false"):
            raise Conflict(f"'{field.name}' must be true or false")
        ticked = stored.contains({key: True})
        match = ticked if text == "true" else or_(~stored.has_key(key), ~ticked)
    elif t == "number":
        try:
            number = float(text)
        except ValueError:
            number = math.nan
        if not math.isfinite(number):
            raise Conflict(f"'{field.name}' must be a number")
        match = stored.contains({key: number})
    else:  # date, dropdown (including an option that has since been removed)
        match = stored.contains({key: text})
    return and_(Ticket.type_id == field.ticket_type_id, match)
