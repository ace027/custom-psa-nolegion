"""Push PSA clients and sites to the custom RMM through an outbox (rmm_push_jobs).

enqueue() is called from the services in the caller's transaction; the worker's deliver_due()
builds each payload from current database state, so coalesced jobs always send the latest data.
"""

import logging
import uuid
from datetime import datetime, timedelta

import httpx
from sqlalchemy import case, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app import db as dbmod
from app.integrations import registry
from app.integrations.base import VendorError
from app.integrations.custom_rmm import RmmHttpError
from app.models import Integration, Organization, RmmPushJob, Site, User
from app.webhooks import BACKOFF, MAX_ATTEMPTS

log = logging.getLogger("psa.rmm_push")
BATCH = 100
# Clients go before sites and technicians, so a technician pushed with a just-restored client
# finds it active in the RMM.
_KIND_ORDER = case((RmmPushJob.kind == "client", 0), (RmmPushJob.kind == "site", 1), else_=2)
TECH_ROLES = ("admin", "manager", "tech")
RECONCILE_EVERY = timedelta(hours=24)
WAIT_SECONDS = 60  # a site waits this long for its client to be linked


def enqueue(db: Session, kind: str, key: str | int) -> None:
    """Queue (or re-queue, coalescing) a push for every enabled rmm integration with credentials."""
    ids = db.scalars(
        select(Integration.id).where(
            Integration.kind == "rmm",
            Integration.enabled.is_(True),
            Integration.credentials.is_not(None),
        )
    ).all()
    for integration_id in ids:
        _upsert(db, integration_id, kind, key)


def _upsert(db: Session, integration_id: int, kind: str, key: str | int) -> None:
    stmt = insert(RmmPushJob).values(integration_id=integration_id, kind=kind, key=str(key))
    db.execute(
        stmt.on_conflict_do_update(
            constraint="uq_rmm_push_jobs_key",
            set_={
                "status": "pending",
                "attempts": 0,
                "next_attempt_at": func.now(),
                "last_error": None,
                "updated_at": func.now(),
            },
        )
    )


def enqueue_all_technicians(db: Session) -> None:
    for uid in db.scalars(select(User.id).where(User.entra_oid.is_not(None))).all():
        enqueue(db, "technician", uid)


def _rmm_id(resp, what: str) -> str:
    """The RMM's id from a put response; a 2xx without a valid UUID id is a failed attempt."""
    try:
        return str(uuid.UUID(str(resp["id"])))
    except (KeyError, TypeError, ValueError) as exc:
        raise VendorError(f"RMM returned no valid {what} id") from exc


def _send(db: Session, adapter, job: RmmPushJob, now: datetime) -> bool:
    """Do one push from current state. False means 'not yet': leave pending without an attempt."""
    if job.kind == "technician":
        user = db.get(User, int(job.key))
        if user is None or user.entra_oid is None:
            return True
        ids: list[int] = []
        if user.is_active and user.role in TECH_ROLES:  # fail closed: anyone else gets []
            ids = sorted(
                db.scalars(
                    select(Organization.id).where(
                        Organization.archived_at.is_(None),
                        Organization.rmm_client_id.is_not(None),
                    )
                ).all()
            )
        adapter.put_technician_clients(user.entra_oid, user.display_name, ids)
        return True
    if job.kind == "site":
        site = db.get(Site, int(job.key))
        org = db.get(Organization, site.organization_id) if site else None
        if site is None or site.archived_at is not None or org is None or org.archived_at:
            return True
        if org.rmm_client_id is None:
            job.next_attempt_at = now + timedelta(seconds=WAIT_SECONDS)
            return False
        resp = adapter.put_site(org.id, site.id, site.name)
        rmm_id = _rmm_id(resp, "site")
        if site.rmm_site_id != rmm_id:
            site.rmm_site_id = rmm_id
        return True
    org = db.get(Organization, int(job.key))
    if org is None:
        return True
    if job.kind == "offboard":
        if org.archived_at is None:  # restored since; the 'client' job handles it
            return True
        try:
            adapter.offboard_client(org.id)
        except RmmHttpError as exc:
            if exc.status != 404:
                raise
        enqueue_all_technicians(db)
        return True
    if org.archived_at is not None:  # archived since; the 'offboard' job handles it
        return True
    rmm_id = _rmm_id(adapter.put_client(org.id, org.name, "active"), "client")
    if org.rmm_client_id != rmm_id:
        org.rmm_client_id = rmm_id
        for site_id in db.scalars(
            select(Site.id).where(Site.organization_id == org.id, Site.archived_at.is_(None))
        ).all():
            enqueue(db, "site", site_id)
        enqueue_all_technicians(db)
    return True


def deliver_due(db: Session, now: datetime) -> int:
    """Send due jobs; returns how many were settled (done or failed)."""
    dbmod.set_org_scope(db, "all")
    ids = db.scalars(
        select(RmmPushJob.id)
        .where(RmmPushJob.status == "pending", RmmPushJob.next_attempt_at <= now)
        .order_by(_KIND_ORDER, RmmPushJob.id)
        .limit(BATCH)
    ).all()
    db.rollback()
    adapters: dict[int, object] = {}
    settled = 0
    for job_id in ids:
        dbmod.set_org_scope(db, "all")
        job = db.scalar(
            select(RmmPushJob)
            .where(RmmPushJob.id == job_id, RmmPushJob.status == "pending")
            .with_for_update(skip_locked=True)
        )
        if job is None:
            db.rollback()
            continue
        try:
            if job.integration_id not in adapters:
                try:
                    adapters[job.integration_id] = registry.build_adapter(
                        db.get(Integration, job.integration_id)
                    )
                except VendorError as exc:
                    adapters[job.integration_id] = exc
            adapter = adapters[job.integration_id]
            if isinstance(adapter, Exception):
                raise adapter
            if not _send(db, adapter, job, now):
                db.commit()
                continue
            job.status, job.last_error = "done", None
            settled += 1
        except Exception as exc:
            db.rollback()
            if not isinstance(exc, (VendorError, httpx.HTTPError)):
                log.exception("rmm push job %s crashed", job_id)
            job = db.get(RmmPushJob, job_id)
            job.attempts += 1
            job.last_error = (
                str(exc) if isinstance(exc, (VendorError, httpx.HTTPError)) else type(exc).__name__
            )[:500]
            if job.attempts >= MAX_ATTEMPTS:
                job.status = "failed"
                settled += 1
            else:
                job.next_attempt_at = now + timedelta(
                    seconds=BACKOFF[min(job.attempts - 1, len(BACKOFF) - 1)]
                )
        job.updated_at = now
        db.commit()
    return settled


def status(db: Session, integration_id: int) -> dict:
    counts = dict(
        db.execute(
            select(RmmPushJob.status, func.count())
            .where(RmmPushJob.integration_id == integration_id)
            .group_by(RmmPushJob.status)
        ).all()
    )
    last = db.scalar(
        select(RmmPushJob.last_error)
        .where(RmmPushJob.integration_id == integration_id, RmmPushJob.status == "failed")
        .order_by(RmmPushJob.updated_at.desc(), RmmPushJob.id.desc())
        .limit(1)
    )
    return {
        "pending": counts.get("pending", 0),
        "failed": counts.get("failed", 0),
        "last_error": last,
    }


def reconcile_due(db: Session, now: datetime) -> None:
    """Once per 24 h per enabled rmm integration, re-enqueue every client, site and technician."""
    dbmod.set_org_scope(db, "all")
    for i in db.scalars(
        select(Integration).where(
            Integration.kind == "rmm",
            Integration.enabled.is_(True),
            Integration.credentials.is_not(None),
        )
    ).all():
        last = (i.config or {}).get("rmm_reconciled_at")
        if last and datetime.fromisoformat(last) > now - RECONCILE_EVERY:
            continue
        orgs = db.scalars(select(Organization.id).where(Organization.archived_at.is_(None))).all()
        for oid in orgs:
            _upsert(db, i.id, "client", oid)
        sites = db.scalars(
            select(Site.id)
            .join(Organization, Organization.id == Site.organization_id)
            .where(
                Site.archived_at.is_(None),
                Organization.archived_at.is_(None),
                Organization.rmm_client_id.is_not(None),
            )
        ).all()
        for sid in sites:
            _upsert(db, i.id, "site", sid)
        for uid in db.scalars(select(User.id).where(User.entra_oid.is_not(None))).all():
            _upsert(db, i.id, "technician", uid)
        i.config = {**i.config, "rmm_reconciled_at": now.isoformat()}
        db.commit()
        dbmod.set_org_scope(db, "all")


def run(db: Session, now: datetime) -> int:
    reconcile_due(db, now)
    return deliver_due(db, now)
