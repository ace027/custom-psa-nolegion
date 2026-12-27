"""A client contact signs or declines a sent proposal in the portal (docs/QUOTING.md).

Signing records the client's yes and freezes a signed PDF. It does not start an agreement: staff
still accept the quote, choosing the contract start date, so nothing bills without them."""

import hashlib
import json

from sqlalchemy import or_, select

from app import audit
from app import repositories as repo
from app.config import get_settings
from app.context import client_ip_var
from app.errors import Conflict, NotFound
from app.models import EmailMessage, Quote, QuoteSignature, User
from app.portal_deps import PortalCtx
from app.quote_pdf import render_quote_pdf, undrawable
from app.quoting import get_quote, is_expired, proposal, today
from app.ticket_services import now

VISIBLE = ("sent", "accepted", "declined")


def consent_text(company: str | None) -> str:
    return (
        "I am authorized to sign for my company. I agree to this proposal and to signing it "
        f"electronically with {company or 'the provider named in it'}."
    )


def signed_terms(terms: dict, consent: str) -> tuple[str, str]:
    """The exact text a signature covers, and its SHA-256."""
    raw = json.dumps([terms, consent], sort_keys=True, separators=(",", ":"))
    return raw, hashlib.sha256(raw.encode()).hexdigest()


def _status(ctx: PortalCtx, q: Quote) -> str:
    if q.status == "sent":
        if q.signature:
            return "signed"
        if is_expired(ctx, q):
            return "expired"
        # a price change can only be accepted before it starts, so don't collect a signature later
        late = q.kind == "reprice" and (q.effective_date is None or q.effective_date <= today(ctx))
        return "expired" if late else "open"
    # staff cancelled or revised it: the signer still keeps the copy they signed
    return "withdrawn" if q.status == "cancelled" else q.status


def _visible(ctx: PortalCtx, quote_id: int, *, lock: bool = False) -> Quote:
    q = get_quote(ctx, quote_id, lock=lock)
    if q.status not in VISIBLE and not q.signature:
        raise NotFound("Quote not found")
    return q


def _row(ctx: PortalCtx, q: Quote) -> dict:
    return dict(
        id=q.id,
        number=f"Q-{q.id}",
        version=q.version,
        kind=q.kind,
        status=_status(ctx, q),
        price_cents=q.final_price_cents,
        term_months=q.term_months,
        effective_date=q.effective_date,
        valid_until=q.valid_until,
    )


def list_quotes(ctx: PortalCtx) -> list[dict]:
    signed = select(QuoteSignature.id).where(QuoteSignature.quote_id == Quote.id).exists()
    stmt = ctx.scope.apply(select(Quote), Quote.organization_id)
    stmt = stmt.where(or_(Quote.status.in_(VISIBLE), signed)).order_by(Quote.id.desc())
    return [_row(ctx, q) for q in ctx.db.execute(stmt).unique().scalars()]


def detail(ctx: PortalCtx, quote_id: int) -> dict:
    q = _visible(ctx, quote_id)
    terms = proposal(ctx, q)
    consent = consent_text(terms["seller_name"])
    keep = ("client_name", "client_address", "seller_name", "seller_address", "prepared")
    keep += ("intro_text", "base_lines", "base_cents", "factors", "adjustment_cents")
    keep += ("included", "found", "price_note")
    sig = q.signature
    return {
        **_row(ctx, q),
        **{k: terms[k] for k in keep},
        "consent_text": consent,
        "terms_sha256": signed_terms(terms, consent)[1],
        "signed_by": sig.signer_name if sig else None,
        "signed_at": sig.signed_at if sig else None,
    }


def pdf(ctx: PortalCtx, quote_id: int) -> tuple[str, bytes]:
    from app.quoting import quote_pdf

    return quote_pdf(ctx, _visible(ctx, quote_id).id)


def _open(ctx: PortalCtx, quote_id: int) -> Quote:
    q = _visible(ctx, quote_id, lock=True)
    status = _status(ctx, q)
    if status == "expired":
        raise Conflict("This proposal has expired. Ask us for a current one")
    if status != "open":
        raise Conflict(f"This proposal is already {status}")
    return q


def sign(ctx: PortalCtx, quote_id: int, data: dict, user_agent: str | None) -> dict:
    q = _open(ctx, quote_id)
    terms = proposal(ctx, q)
    consent = consent_text(terms["seller_name"])
    raw, digest = signed_terms(terms, consent)
    if data["terms_sha256"] != digest:
        raise Conflict("This proposal changed after you opened it. Reload the page and read it")
    if bad := undrawable(data["name"] + (data["title"] or "")):
        raise Conflict(
            f"The signed copy cannot show these characters: {bad} Type your name and title in "
            "Latin, Greek or Cyrillic letters"
        )
    at = now()
    fields = dict(
        signer_name=data["name"],
        signer_title=data["title"],
        signer_email=ctx.contact.email,
        consent_text=consent,
        terms_sha256=digest,
        ip_address=client_ip_var.get(),
        user_agent=(user_agent or "")[:400] or None,
    )
    signature = QuoteSignature(
        organization_id=q.organization_id,
        quote_id=q.id,
        contact_id=ctx.contact.id,
        signed_at=at,
        signed_terms=raw,
        document=render_quote_pdf(terms, {**fields, "signed_at": at}),
        **fields,
    )
    ctx.db.add(signature)
    ctx.db.flush()
    ctx.db.refresh(q)
    audit.record(
        ctx.db,
        None,
        "portal.quote_sign",
        q,
        after={**fields, "signed_at": at.isoformat()},
        organization_id=q.organization_id,
        detail={"contact_id": ctx.contact.id},
    )
    _tell_staff(ctx, q, "signed", data["name"], "Accept it to start the agreement.")
    return detail(ctx, q.id)


def decline(ctx: PortalCtx, quote_id: int, note: str | None) -> dict:
    q = _open(ctx, quote_id)
    before = audit.snapshot(q)
    q.status = "declined"
    q.decision_note = f"Declined in the portal by {ctx.contact.name}" + (
        f": {note}" if note else ""
    )
    q.decided_at = now()
    ctx.db.flush()
    ctx.db.refresh(q)
    audit.record(
        ctx.db,
        None,
        "portal.quote_decline",
        q,
        before=before,
        after=audit.snapshot(q),
        organization_id=q.organization_id,
        detail={"contact_id": ctx.contact.id},
    )
    _tell_staff(ctx, q, "declined", ctx.contact.name, "Any reason given is on the quote.")
    return detail(ctx, q.id)


def _tell_staff(ctx: PortalCtx, q: Quote, event: str, who: str, then: str) -> None:
    """Email the person who made the quote, under the same switch as other staff emails."""
    row = repo.get_settings_row(ctx.db)
    user = ctx.db.get(User, q.created_by) if q.created_by else None
    if not row.notify_staff or repo.get_mailbox_status(ctx.db).mailbox is None:
        return
    if user is None or not user.is_active:
        return
    url = f"{get_settings().public_url.rstrip('/')}/quotes/{q.id}"
    client = q.organization.name
    ctx.db.add(
        EmailMessage(
            direction="out",
            organization_id=q.organization_id,
            to_emails=[user.email],
            subject=f"PSA: quote Q-{q.id} was {event}",
            body_text=(
                f"Quote Q-{q.id} for {client} was {event} by {' '.join(who.split())}.\n\n"
                f"{then}\n\nOpen it: {url}"
            ),
            send_status="pending",
        )
    )
    ctx.db.flush()
