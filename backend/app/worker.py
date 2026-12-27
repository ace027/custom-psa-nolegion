"""Background worker: polls the support mailbox and sends queued outbound mail.

python -m app.worker           # loop forever
python -m app.worker --once    # a single cycle (cron / debugging)
"""

import logging
import os
import signal
import sys
import time

from app.config import get_settings
from app.mail.graph import GraphClient
from app.mail.ingest import heartbeat, run_cycle

log = logging.getLogger("psa.worker")
_stop = False
BUSY_EVERY = 300  # seconds between free/busy refreshes
_last_busy: float | None = None
RETENTION_EVERY = 86400  # seconds between retention purges
_last_retention: float | None = None
SECURITY_EVERY = 3600  # seconds between updates of today's security counts
_last_security: float | None = None
WEAKNESSES_EVERY = 3600  # seconds between looks at whether the public list is a day old
_last_weaknesses: float | None = None
WARRANTY_EVERY = 3600  # seconds between warranty scans
_last_warranty: float | None = None
TIMESHEET_EVERY = 900  # seconds between checks for unsubmitted timesheets
_last_timesheet: float | None = None


def _handle(*_):
    global _stop
    _stop = True


def billing_jobs() -> None:
    """Prepare due reminders and the monthly statement batch (idempotent), then send what is due
    for clients opted in to automatic billing emails (nobody is by default)."""
    from app import db as dbmod
    from app.deps import Ctx
    from app.notices import run_auto_send, run_scheduled
    from app.scope import Scope

    try:
        with dbmod.new_session() as db:
            dbmod.set_org_scope(db, "all")
            result = run_scheduled(Ctx(db=db, user=None, scope=Scope.all()))
            db.commit()
        if any(result.values()):
            log.info("prepared billing notices for review: %s", result)
    except Exception:
        log.exception("billing jobs failed")

    try:
        with dbmod.new_session() as db:
            dbmod.set_org_scope(db, "all")
            sent = run_auto_send(Ctx(db=db, user=None, scope=Scope.all()))
            db.commit()
        if sent:
            log.info("queued %d automatic billing email(s)", sent)
    except Exception:
        log.exception("automatic billing emails failed")

    try:
        from app import renewals
        from app.billing import today

        with dbmod.new_session() as db:
            dbmod.set_org_scope(db, "all")
            ctx = Ctx(db=db, user=None, scope=Scope.all())
            counts = renewals.scan(ctx, today(ctx))
            db.commit()
        if any(counts.values()):
            log.info("renewal reminders: %s", counts)
    except Exception:
        log.exception("renewal reminder jobs failed")


def warranty_jobs() -> None:
    """Email staff about warranties ending soon (once per device and lead time), at most once every
    WARRANTY_EVERY seconds. Off until an address is set. A failure never raises."""
    global _last_warranty
    from app import db as dbmod
    from app import warranty_alerts
    from app.billing import today
    from app.deps import Ctx
    from app.scope import Scope

    mono = time.monotonic()
    if _last_warranty is not None and mono - _last_warranty < WARRANTY_EVERY:
        return
    _last_warranty = mono
    try:
        with dbmod.new_session() as db:
            dbmod.set_org_scope(db, "all")
            ctx = Ctx(db=db, user=None, scope=Scope.all())
            n = warranty_alerts.scan(ctx, today(ctx))
            db.commit()
        if n:
            log.info("queued a warranty email covering %d device(s)", n)
    except Exception:
        log.exception("warranty alert jobs failed")


def timesheet_jobs() -> None:
    """Remind staff who have not submitted last week's timesheet (once per person and week), at
    most once every TIMESHEET_EVERY seconds. Off until switched on. A failure never raises."""
    global _last_timesheet
    from datetime import UTC, datetime

    from app import db as dbmod
    from app import timesheet_reminders
    from app.deps import Ctx
    from app.scope import Scope

    mono = time.monotonic()
    if _last_timesheet is not None and mono - _last_timesheet < TIMESHEET_EVERY:
        return
    _last_timesheet = mono
    try:
        with dbmod.new_session() as db:
            dbmod.set_org_scope(db, "all")
            ctx = Ctx(db=db, user=None, scope=Scope.all())
            n = timesheet_reminders.scan(ctx, datetime.now(UTC))
            db.commit()
        if n:
            log.info("queued %d timesheet reminder(s)", n)
    except Exception:
        log.exception("timesheet reminder jobs failed")


def report_jobs() -> None:
    """Email scheduled reports that are due, once per schedule and period (idempotent)."""
    from app import db as dbmod
    from app import report_schedules
    from app.billing import today
    from app.deps import Ctx
    from app.scope import Scope

    try:
        with dbmod.new_session() as db:
            dbmod.set_org_scope(db, "all")
            ctx = Ctx(db=db, user=None, scope=Scope.all())
            counts = report_schedules.run_due(ctx, today(ctx))
            db.commit()
        if any(counts.values()):
            log.info("scheduled reports: %s", counts)
    except Exception:
        log.exception("report jobs failed")


def notify_jobs() -> None:
    """Email assignees whose tickets reached SLA at-risk or breached (once per state)."""
    from app import db as dbmod
    from app.deps import Ctx
    from app.notifications import scan_sla
    from app.scope import Scope

    try:
        with dbmod.new_session() as db:
            dbmod.set_org_scope(db, "all")
            queued = scan_sla(Ctx(db=db, user=None, scope=Scope.all()))
            db.commit()
        if queued:
            log.info("queued %d SLA notification(s)", queued)
    except Exception:
        log.exception("notification jobs failed")


def client_notice_jobs() -> None:
    """Turn due appointment notices into outbound client emails (before send_pending runs)."""
    from datetime import UTC, datetime

    from app import client_notices
    from app import db as dbmod

    try:
        with dbmod.new_session() as db:
            n = client_notices.send_due(db, datetime.now(UTC))
        if n:
            log.info("queued %d client appointment email(s)", n)
    except Exception:
        log.exception("client notice jobs failed")


def integration_jobs() -> None:
    """Sync vendor integrations that are due (or were asked to sync now). Read-only toward vendors;
    a failure is recorded on the run and never raises."""
    from app import db as dbmod
    from app.asset_sync import due, sync_integration
    from app.deps import Ctx
    from app.scope import Scope

    try:
        with dbmod.new_session() as db:
            dbmod.set_org_scope(db, "all")
            ctx = Ctx(db=db, user=None, scope=Scope.all())
            for integration in due(ctx):
                run = sync_integration(ctx, integration)
                db.commit()  # one commit per vendor so a later failure keeps earlier runs
                log.info(
                    "synced %s: %s (+%d ~%d -%d, %d client(s) failed)",
                    integration.name,
                    run.status,
                    run.added,
                    run.changed,
                    run.retired,
                    run.clients_failed,
                )
    except Exception:
        log.exception("integration jobs failed")


def rmm_push_jobs() -> None:
    """Push queued client/site changes to the custom RMM (retries with backoff; never raises)."""
    from datetime import UTC, datetime

    from app import db as dbmod
    from app import rmm_push

    try:
        with dbmod.new_session() as db:
            n = rmm_push.run(db, datetime.now(UTC))
        if n:
            log.info("settled %d RMM push job(s)", n)
    except Exception:
        log.exception("rmm push jobs failed")


def alert_jobs() -> None:
    """Re-check the custom RMM's alerts (it pushes them by webhook) so cleared ones close their
    tickets. A failure is logged and never raises."""
    from datetime import UTC, datetime

    from app import db as dbmod
    from app.deps import Ctx
    from app.rmm_webhooks import recheck_due
    from app.scope import Scope

    try:
        with dbmod.new_session() as db:
            dbmod.set_org_scope(db, "all")
            ctx = Ctx(db=db, user=None, scope=Scope.all())
            try:
                recheck_due(ctx, datetime.now(UTC))
                db.commit()
            except Exception:
                db.rollback()
                log.exception("rmm alert re-check failed")
    except Exception:
        log.exception("rmm alert re-check failed")


def rmm_run_jobs() -> None:
    """Finish ticket-linked RMM runs whose webhook never arrived. A failure never raises."""
    from datetime import UTC, datetime

    from app import db as dbmod
    from app.rmm_runs import refresh_due

    try:
        with dbmod.new_session() as db:
            dbmod.set_org_scope(db, "all")
            n = refresh_due(db, datetime.now(UTC))
            db.commit()
        if n:
            log.info("finished %d RMM run(s) without a webhook", n)
    except Exception:
        log.exception("rmm run jobs failed")


def webhook_jobs() -> None:
    """Send due webhook deliveries (signed, with retries). A failure never raises."""
    from app import db as dbmod
    from app.webhooks import deliver_due

    try:
        with dbmod.new_session() as db:
            dbmod.set_org_scope(db, "all")
            counts = deliver_due(db)
        if any(counts.values()):
            log.info("webhook deliveries: %s", counts)
    except Exception:
        log.exception("webhook jobs failed")


def scan_jobs() -> None:
    """Have new attachments checked for malware. A failure never raises."""
    from app import malware

    try:
        counts = malware.run_cycle()
        if counts:
            log.info("attachment malware scan: %s", counts)
    except Exception:
        log.exception("attachment malware scan failed")


def retention_jobs() -> None:
    """Purge old automation runs and webhook deliveries, at most once every RETENTION_EVERY
    seconds. Windows come from AUTOMATION_RUNS_RETENTION_DAYS (30) and
    WEBHOOK_DELIVERIES_RETENTION_DAYS (90). A failure never raises."""
    global _last_retention
    from app import automation
    from app import db as dbmod
    from app.deps import Ctx
    from app.scope import Scope

    mono = time.monotonic()
    if _last_retention is not None and mono - _last_retention < RETENTION_EVERY:
        return
    _last_retention = mono
    try:
        runs_days = int(os.environ.get("AUTOMATION_RUNS_RETENTION_DAYS", "30"))
        deliveries_days = int(os.environ.get("WEBHOOK_DELIVERIES_RETENTION_DAYS", "90"))
        with dbmod.new_session() as db:
            dbmod.set_org_scope(db, "all")
            runs, deliveries = automation.purge_old(
                Ctx(db=db, user=None, scope=Scope.all()), runs_days, deliveries_days
            )
            db.commit()
        log.info(
            "retention purge: %d automation run(s), %d webhook delivery(ies)", runs, deliveries
        )
    except Exception:
        log.exception("retention jobs failed")


def security_jobs() -> None:
    """Save today's security counts per client, make the reports that are due and follow up on
    tickets, at most once every SECURITY_EVERY seconds, so the day ends with its latest numbers. A
    failure never raises."""
    global _last_security
    from app import db as dbmod
    from app.deps import Ctx
    from app.scope import Scope
    from app.security_records import record_day
    from app.security_report import make_quarterly
    from app.security_tickets import follow_up

    mono = time.monotonic()
    if _last_security is not None and mono - _last_security < SECURITY_EVERY:
        return
    _last_security = mono
    try:
        with dbmod.new_session() as db:
            dbmod.set_org_scope(db, "all")
            record_day(Ctx(db=db, user=None, scope=Scope.all()))
            db.commit()
    except Exception:
        log.exception("security history failed")
    try:
        with dbmod.new_session() as db:
            dbmod.set_org_scope(db, "all")
            if made := make_quarterly(Ctx(db=db, user=None, scope=Scope.all())):
                log.info("made %d quarterly security reports", made)
            db.commit()
    except Exception:
        log.exception("quarterly security reports failed")
    try:
        with dbmod.new_session() as db:
            dbmod.set_org_scope(db, "all")
            follow_up(Ctx(db=db, user=None, scope=Scope.all()))
            db.commit()
    except Exception:
        log.exception("following up on security tickets failed")


def weakness_jobs() -> None:
    """Refresh the public list of known weaknesses once a day. After a failure the last copy stays
    in use and the next try is an hour later. Never raises."""
    global _last_weaknesses
    from datetime import UTC, datetime

    from app import db as dbmod
    from app import known_weaknesses

    url = get_settings().known_weaknesses_url
    mono = time.monotonic()
    if not url or (_last_weaknesses is not None and mono - _last_weaknesses < WEAKNESSES_EVERY):
        return
    _last_weaknesses = mono
    try:
        with dbmod.new_session() as db:
            n = known_weaknesses.refresh(db, url, datetime.now(UTC))
            db.commit()
        if n:
            log.info("downloaded the public weakness list: %d entries", n)
    except Exception:
        log.exception("refreshing the public weakness list failed")


def calendar_jobs(client) -> None:
    """Push pending appointment changes to Outlook (idempotent; a failure never raises)."""
    from datetime import UTC, datetime

    from app import db as dbmod
    from app.calendar_sync import push_pending

    try:
        with dbmod.new_session() as db:
            dbmod.set_org_scope(db, "all")
            n = push_pending(db, client, now=datetime.now(UTC))
        if n:
            log.info("processed %d calendar sync row(s)", n)
    except Exception:
        log.exception("calendar jobs failed")
    busy_job(client)


def busy_job(client) -> None:
    """Refresh the Outlook free/busy cache, at most once every BUSY_EVERY seconds."""
    global _last_busy
    from datetime import UTC, datetime

    from app import db as dbmod
    from app.calendar_sync import refresh_busy

    mono = time.monotonic()
    if _last_busy is not None and mono - _last_busy < BUSY_EVERY:
        return
    _last_busy = mono
    try:
        with dbmod.new_session() as db:
            n = refresh_busy(db, client, now=datetime.now(UTC))
        if n:
            log.info("refreshed Outlook busy time for %d user(s)", n)
    except Exception:
        log.exception("busy refresh failed")


def build_client() -> GraphClient:
    s = get_settings()
    return GraphClient(
        s.graph_tenant_id,
        s.graph_client_id,
        s.graph_client_secret,
        s.mail_mailbox,
        base_url=s.graph_base_url,
        login_url=s.graph_login_url,
    )


def main(argv: list[str]) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    s = get_settings()
    logging.getLogger("httpx").setLevel(logging.WARNING)  # one INFO line per request is noise
    signal.signal(signal.SIGTERM, _handle)
    signal.signal(signal.SIGINT, _handle)
    if not s.mail_configured:
        log.warning(
            "Mail is not configured (GRAPH_* / MAIL_MAILBOX); worker is idle. "
            "See docs/MAIL_SETUP.md"
        )
        while not _stop:
            heartbeat(None)
            scan_jobs()
            billing_jobs()
            report_jobs()
            warranty_jobs()
            timesheet_jobs()
            notify_jobs()
            integration_jobs()
            rmm_push_jobs()
            alert_jobs()
            rmm_run_jobs()
            webhook_jobs()
            retention_jobs()
            security_jobs()
            weakness_jobs()
            if "--once" in argv:
                break
            for _ in range(60):
                if _stop:
                    break
                time.sleep(1)
        return 0
    client = build_client()
    log.info("mail worker started for %s (every %ss)", s.mail_mailbox, s.mail_poll_seconds)
    while not _stop:
        client_notice_jobs()
        run_cycle(client, s.mail_mailbox)
        scan_jobs()
        calendar_jobs(client)
        billing_jobs()
        report_jobs()
        warranty_jobs()
        timesheet_jobs()
        notify_jobs()
        integration_jobs()
        rmm_push_jobs()
        alert_jobs()
        rmm_run_jobs()
        webhook_jobs()
        retention_jobs()
        security_jobs()
        weakness_jobs()
        if "--once" in argv:
            break
        for _ in range(s.mail_poll_seconds):
            if _stop:
                break
            time.sleep(1)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
