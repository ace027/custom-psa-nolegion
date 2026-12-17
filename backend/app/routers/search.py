import re

from fastapi import APIRouter, Query
from sqlalchemy import or_, select

from app import permissions as P
from app.deps import Ctx, require
from app.models import Asset, Contact, Organization, Ticket, User
from app.search_schemas import SearchHit, SearchOut

router = APIRouter(tags=["search"])
PER_KIND = 6


def _names(ctx: Ctx, model, col, ids: set) -> dict[int, str]:
    """id -> name in one IN query (no per-hit lookups)."""
    ids.discard(None)
    if not ids:
        return {}
    return dict(ctx.db.execute(select(model.id, col).where(model.id.in_(ids))).all())


def _cap(capped: dict[str, bool], kind: str, rows: list) -> list:
    """Queries fetch PER_KIND + 1 rows so a kind with exactly PER_KIND matches is not 'capped'."""
    capped[kind] = len(rows) > PER_KIND
    return rows[:PER_KIND]


def _like(q: str) -> str:
    escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


@router.get(
    "/search",
    response_model=SearchOut,
    summary="Search tickets, clients, contacts and devices in one box",
)
def search(q: str = Query(min_length=2, max_length=100), ctx: Ctx = require(P.TICKET_READ)):
    """Everything goes through the caller's scope (and RLS behind it). Client, contact and device
    results need the same permission as browsing them."""
    q = q.strip()
    like = _like(q)
    capped = dict.fromkeys(("ticket", "organization", "contact", "asset"), False)

    stmt = ctx.scope.apply(select(Ticket), Ticket.organization_id)
    if re.fullmatch(r"#?\d{1,9}", q, re.ASCII):
        stmt = stmt.where(Ticket.number == int(q.lstrip("#")))
    else:
        stmt = stmt.where(
            or_(
                Ticket.subject.ilike(like, escape="\\"),
                Ticket.requester_email.ilike(like, escape="\\"),
            )
        )
    tickets = _cap(
        capped,
        "ticket",
        list(
            ctx.db.execute(stmt.order_by(Ticket.updated_at.desc()).limit(PER_KIND + 1))
            .unique()
            .scalars()
        ),
    )
    orgs: list[Organization] = []
    contacts: list[Contact] = []
    assets: list[Asset] = []

    if ctx.user is not None and P.has_permission(ctx.user.role, P.ORG_READ):
        org_stmt = ctx.scope.apply(select(Organization), Organization.id).where(
            Organization.archived_at.is_(None), Organization.name.ilike(like, escape="\\")
        )
        orgs = _cap(
            capped,
            "organization",
            list(
                ctx.db.execute(org_stmt.order_by(Organization.name).limit(PER_KIND + 1)).scalars()
            ),
        )

        contact_stmt = ctx.scope.apply(select(Contact), Contact.organization_id).where(
            Contact.archived_at.is_(None),
            or_(Contact.name.ilike(like, escape="\\"), Contact.email.ilike(like, escape="\\")),
        )
        contacts = _cap(
            capped,
            "contact",
            list(ctx.db.execute(contact_stmt.order_by(Contact.name).limit(PER_KIND + 1)).scalars()),
        )

        asset_stmt = ctx.scope.apply(select(Asset), Asset.organization_id).where(
            Asset.retired_at.is_(None),
            or_(
                Asset.name.ilike(like, escape="\\"),
                Asset.serial.ilike(like, escape="\\"),
                Asset.model.ilike(like, escape="\\"),
            ),
        )
        assets = _cap(
            capped,
            "asset",
            list(
                ctx.db.execute(asset_stmt.order_by(Asset.name).limit(PER_KIND + 1))
                .unique()
                .scalars()
            ),
        )

    clients = _names(
        ctx,
        Organization,
        Organization.name,
        {r.organization_id for r in (*tickets, *contacts, *assets)},
    )
    assignees = _names(ctx, User, User.display_name, {t.assignee_id for t in tickets})

    hits = [
        SearchHit(
            kind="ticket",
            id=t.id,
            title=f"#{t.number} {t.subject}",
            subtitle=t.status.replace("_", " "),
            organization_id=t.organization_id,
            status=t.status,
            client_name=clients.get(t.organization_id),
            assignee_name=assignees.get(t.assignee_id),
        )
        for t in tickets
    ]
    hits += [
        SearchHit(kind="organization", id=o.id, title=o.name, subtitle=None, organization_id=o.id)
        for o in orgs
    ]
    hits += [
        SearchHit(
            kind="contact",
            id=c.id,
            title=c.name,
            subtitle=c.email,
            organization_id=c.organization_id,
            client_name=clients.get(c.organization_id),
        )
        for c in contacts
    ]
    hits += [
        SearchHit(
            kind="asset",
            id=a.id,
            title=a.name,
            subtitle=" ".join(x for x in (a.manufacturer, a.model, a.serial) if x) or None,
            organization_id=a.organization_id,
            client_name=clients.get(a.organization_id),
            detail=a.kind,
        )
        for a in assets
    ]
    return SearchOut(q=q, hits=hits, capped=capped)
