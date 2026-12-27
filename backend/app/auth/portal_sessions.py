"""Client-portal sign-in: one-time emailed links and portal sessions.

Separate from staff sessions on purpose: a different cookie, different tables, and a principal
(a contact) that can only ever be scoped to its own organization."""

import hashlib
import hmac
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Contact, Organization, PortalLoginToken, PortalSession

MAX_LINKS_PER_CONTACT_PER_HOUR = 3
MAX_LINKS_PER_IP_PER_HOUR = 20


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def new_browser_secret() -> tuple[str, str]:
    """(raw secret for the confirm cookie, its hash for the token row)."""
    secret = secrets.token_urlsafe(32)
    return secret, _hash(secret)


def browser_matches(secret: str | None, expected_hash: str | None) -> bool:
    if not secret or not expected_hash:
        return False
    return hmac.compare_digest(_hash(secret), expected_hash)


def find_contact_by_email(db: Session, email: str) -> Contact | None:
    """The one active, portal-enabled contact for this address (the unique index guarantees one)."""
    return db.execute(
        select(Contact)
        .join(Organization, Organization.id == Contact.organization_id)
        .where(
            func.lower(Contact.email) == email.strip().lower(),
            Contact.portal_access.is_(True),
            Contact.archived_at.is_(None),
            Organization.archived_at.is_(None),
        )
    ).scalar_one_or_none()


def may_issue_link(db: Session, contact: Contact, ip: str | None) -> bool:
    since = datetime.now(UTC) - timedelta(hours=1)
    per_contact = db.execute(
        select(func.count()).where(
            PortalLoginToken.contact_id == contact.id, PortalLoginToken.created_at > since
        )
    ).scalar_one()
    if per_contact >= MAX_LINKS_PER_CONTACT_PER_HOUR:
        return False
    if ip:
        per_ip = db.execute(
            select(func.count()).where(
                PortalLoginToken.requested_ip == ip, PortalLoginToken.created_at > since
            )
        ).scalar_one()
        if per_ip >= MAX_LINKS_PER_IP_PER_HOUR:
            return False
    return True


def issue_link_token(
    db: Session,
    contact: Contact,
    ip: str | None,
    *,
    bind_entra_oid: str | None = None,
    bind_entra_tenant_id: str | None = None,
    bind_browser_hash: str | None = None,
) -> str:
    """A one-time link. With bind_* set it also confirms a pending Microsoft sign-in: redeeming
    it proves the person controls the contact's mailbox, which the SSO email claim cannot."""
    token = secrets.token_urlsafe(32)
    db.add(
        PortalLoginToken(
            token_hash=_hash(token),
            contact_id=contact.id,
            expires_at=datetime.now(UTC) + timedelta(minutes=get_settings().portal_link_minutes),
            requested_ip=ip,
            bind_entra_oid=bind_entra_oid,
            bind_entra_tenant_id=bind_entra_tenant_id,
            bind_browser_hash=bind_browser_hash,
        )
    )
    db.flush()
    return token


@dataclass
class RedeemedLink:
    contact: Contact
    bind_entra_oid: str | None
    bind_entra_tenant_id: str | None
    bind_browser_hash: str | None


def consume_link_token(db: Session, token: str) -> RedeemedLink | None:
    """Single use, atomically: two clicks race on one UPDATE and only one wins."""
    row = db.execute(
        update(PortalLoginToken)
        .where(
            PortalLoginToken.token_hash == _hash(token),
            PortalLoginToken.used_at.is_(None),
            PortalLoginToken.expires_at > datetime.now(UTC),
        )
        .values(used_at=datetime.now(UTC))
        .returning(
            PortalLoginToken.contact_id,
            PortalLoginToken.bind_entra_oid,
            PortalLoginToken.bind_entra_tenant_id,
            PortalLoginToken.bind_browser_hash,
        )
    ).one_or_none()
    if row is None:
        return None
    contact = db.get(Contact, row.contact_id)
    if not _active(db, contact):
        return None
    return RedeemedLink(
        contact, row.bind_entra_oid, row.bind_entra_tenant_id, row.bind_browser_hash
    )


def _active(db: Session, contact: Contact | None) -> bool:
    if contact is None or not contact.portal_access or contact.archived_at is not None:
        return False
    org = db.get(Organization, contact.organization_id)
    return org is not None and org.archived_at is None


def create_session(db: Session, contact: Contact, ip: str | None, user_agent: str | None) -> str:
    token = secrets.token_urlsafe(32)
    db.add(
        PortalSession(
            token_hash=_hash(token),
            contact_id=contact.id,
            expires_at=datetime.now(UTC) + timedelta(hours=get_settings().portal_session_hours),
            ip=ip,
            user_agent=(user_agent or "")[:300] or None,
        )
    )
    return token


def get_contact_for_token(db: Session, token: str | None) -> Contact | None:
    """The signed-in contact, provided access has not been revoked since the session began."""
    if not token:
        return None
    contact = db.execute(
        select(Contact)
        .join(PortalSession, PortalSession.contact_id == Contact.id)
        .where(
            PortalSession.token_hash == _hash(token), PortalSession.expires_at > datetime.now(UTC)
        )
    ).scalar_one_or_none()
    return contact if _active(db, contact) else None


def delete_session(db: Session, token: str) -> None:
    db.execute(delete(PortalSession).where(PortalSession.token_hash == _hash(token)))


def revoke_contact_sessions(db: Session, contact_id: int) -> None:
    """End their sessions, and cancel sign-in links they have not used yet."""
    db.execute(
        update(PortalLoginToken)
        .where(PortalLoginToken.contact_id == contact_id, PortalLoginToken.used_at.is_(None))
        .values(used_at=datetime.now(UTC))
    )
    db.execute(delete(PortalSession).where(PortalSession.contact_id == contact_id))
