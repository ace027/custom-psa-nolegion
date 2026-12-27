"""Signed webhooks from the custom RMM (Standard Webhooks, HMAC-SHA256).

Every authentication failure raises the same BadSignature, so the public receiver cannot be used
to probe integration ids or learn why a request was refused. A verified event id is recorded once
per integration (rmm_webhook_events) in the same transaction that processes it, so a replay or a
retry after success is a no-op, and a retry after a failure (rolled back) is processed again.
"""

import base64
import binascii
import hashlib
import hmac
import json
import logging
import re
import uuid
from collections.abc import Mapping
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from urllib.parse import urlparse

from sqlalchemy import delete, func, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app import crypto, live, rmm_alerts, rmm_runs
from app import db as dbmod
from app.asset_sync import REMOVED, safe_error
from app.deps import Ctx
from app.integrations import registry
from app.integrations.base import RemoteAlert, VendorError
from app.models import (
    Integration,
    Organization,
    RmmAlert,
    RmmWebhookEvent,
    Ticket,
    TicketRmmRun,
)
from app.scope import Scope

log = logging.getLogger("psa.rmm_webhooks")

TOLERANCE_SECONDS = 300
SECRET_PREFIX = "whsec_"
DEVICE_PATH = re.compile(r"^/api/v1/devices/([0-9a-f-]{36})$")
RUN_PATH = re.compile(r"^/api/v1/action-runs/([0-9a-f-]{36})$")
PATCH_RUN_PATH = re.compile(r"^/api/v1/patch-runs/([0-9a-f-]{36})$")
LIVE_TYPE = re.compile(r"(device|action_run)\.[a-z_]{1,40}")
EVENT_RETENTION = timedelta(days=7)
ACTION_PREFIX = "action:"  # condition key of a failed action; offline devices use "offline:"
PATCH_PREFIX = "patch:"  # condition key of a failed installation of updates
MAX_ID = 2**63 - 1  # BIGINT: a larger path id must look unknown, not fail in the database


class BadSignature(Exception):
    """Any authentication failure. Deliberately carries no detail."""


class BadPayload(Exception):
    """Correctly signed, but the body is not a JSON event object with a type."""


def decode_secret(s: str) -> bytes:
    """'whsec_' + base64 of 24 to 64 key bytes; anything else raises ValueError."""
    if not isinstance(s, str) or not s.startswith(SECRET_PREFIX):
        raise ValueError("secret must start with whsec_")
    try:
        key = base64.b64decode(s[len(SECRET_PREFIX) :], validate=True)
    except binascii.Error as exc:
        raise ValueError("secret is not valid base64") from exc
    if not 24 <= len(key) <= 64:
        raise ValueError("secret must decode to 24 to 64 bytes")
    return key


def verify(headers: Mapping[str, str], body: bytes, secrets: list[bytes], now: datetime) -> str:
    """Return the webhook-id when any v1 signature matches any secret; else raise BadSignature."""
    h = {k.lower(): v for k, v in headers.items()}
    msg_id = h.get("webhook-id")
    ts = h.get("webhook-timestamp")
    sigs = h.get("webhook-signature")
    if not msg_id or not ts or not sigs or not secrets:
        raise BadSignature
    # len cap: int() raises ValueError on 4301+ digits, which would surface as a 500
    if (
        not (ts.isascii() and ts.isdigit() and len(ts) <= 12)
        or abs(now.timestamp() - int(ts)) > TOLERANCE_SECONDS
    ):
        raise BadSignature
    content = f"{msg_id}.{ts}.".encode() + body
    expected = [hmac.new(s, content, hashlib.sha256).digest() for s in secrets]
    for entry in sigs.split(" "):
        version, _, b64 = entry.partition(",")
        if version != "v1":
            continue
        try:
            got = base64.b64decode(b64, validate=True)
        except ValueError:  # binascii.Error, or plain ValueError for non-ASCII
            continue
        if any(hmac.compare_digest(got, e) for e in expected):
            return msg_id
    raise BadSignature


def secrets_for(integration: Integration, now: datetime) -> list[bytes]:
    """The current secret, plus the previous one until config['webhook_secret_previous_until']."""
    if not integration.credentials:
        return []
    creds = crypto.decrypt_credentials(integration.credentials)
    out = []
    if creds.get("webhook_secret"):
        out.append(decode_secret(creds["webhook_secret"]))
    until = (integration.config or {}).get("webhook_secret_previous_until")
    if creds.get("webhook_secret_previous") and until and datetime.fromisoformat(until) > now:
        out.append(decode_secret(creds["webhook_secret_previous"]))
    return out


def _offline_since(device: dict | None) -> datetime | None:
    """When the device went offline, or None when it is gone, merged, archived or online."""
    if not isinstance(device, dict) or device.get("status") in REMOVED:
        return None
    value = device.get("offline_since")
    if not isinstance(value, str):
        return None
    try:
        since = datetime.fromisoformat(value)
    except ValueError:
        return None
    return since if since.tzinfo else since.replace(tzinfo=UTC)


def _run_finished(ctx: Ctx, integration: Integration, url, now: datetime) -> str:
    """action_run.finished: finalize the ticket-linked run, if any, from the app-token read."""
    m = RUN_PATH.match(urlparse(url).path) if isinstance(url, str) else None
    if m is None:
        return "ignored"
    row = ctx.db.scalars(
        select(TicketRmmRun).where(TicketRmmRun.cmd_id == m.group(1)).with_for_update()
    ).one_or_none()
    if row is None:
        return "ignored"
    run = registry.build_adapter(integration).get_action_run(row.cmd_id)
    return "finished" if run is not None and rmm_runs.finalize(ctx.db, row, run, now) else "ignored"


@contextmanager
def _short_wait(ctx: Ctx, busy: str):
    """Wait at most 2 s for a lock (the RMM gives up on a delivery after 5 s); past that a 503
    makes the RMM deliver the event again."""
    try:
        ctx.db.execute(text("SET LOCAL lock_timeout = '2s'"))
        yield
        ctx.db.execute(text("SET LOCAL lock_timeout = DEFAULT"))
    except OperationalError as exc:
        raise VendorError(busy) from exc


def _request_sync(ctx: Ctx, integration: Integration, now: datetime) -> str:
    """device.created: have the worker sync the assets on its next cycle. A sync that is running
    holds the row; a 503 then makes the RMM retry, so the new device is not missed."""
    with _short_wait(ctx, "An asset sync is running"):
        integration.sync_requested_at = now
        ctx.db.flush()
    return "requested"


def _open_alert(
    ctx: Ctx, integration: Integration, alert: RemoteAlert, minimum: str, now: datetime
) -> str:
    res = rmm_alerts.PollResult()
    order = rmm_alerts.SEVERITY_ORDER
    rmm_alerts._apply_alert(
        ctx, integration, alert, now, order.get(minimum, order["MODERATE"]), res
    )
    return "opened" if res.created else "repeated" if res.repeated else "ignored"


def _too_many(ctx: Ctx, integration: Integration, prefix: str, now: datetime) -> bool:
    """Whether this kind of failure opened its share of tickets in the last hour."""
    recent = ctx.db.scalar(
        select(func.count())
        .select_from(RmmAlert)
        .where(
            RmmAlert.integration_id == integration.id,
            RmmAlert.condition_key.startswith(prefix),
            RmmAlert.first_seen_at > now - timedelta(hours=1),
        )
    )
    return recent >= rmm_alerts.MAX_NEW_TICKETS_PER_POLL


def _clear_rule(s: dict) -> str:
    rule = s["alert_clear_rule"]
    return rule if rule in rmm_alerts.CLEAR_RULES else rmm_alerts.DEFAULTS["alert_clear_rule"]


def _patch_message(run: dict, updates: list) -> str:
    failed = [u for u in updates if isinstance(u, dict) and u.get("outcome") == "failed"]
    names = [
        f"{u.get('title') or u.get('key')}" + (f" ({u['error']})" if u.get("error") else "")
        for u in failed[:5]
    ]
    if len(failed) > 5:
        names.append(f"{len(failed) - 5} more")
    count = f" for {len(failed)} of {len(updates)}" if failed else ""
    details = [d for d in ("; ".join(names), run.get("error")) if d]
    return ": ".join([f"Installing updates failed{count}", *(str(d) for d in details)])


def _patch_run_finished(
    ctx: Ctx, integration: Integration, run_id: str, s: dict, now: datetime
) -> str:
    """patch_run.finished: one ticket per device while installing its updates fails. A later run
    that installs everything clears it. Updates left for lack of time are no failure: the next
    window takes them."""
    body = registry.build_adapter(integration).get_patch_run(run_id)
    if body is None:
        return "ignored"
    run, updates = body["run"], body.get("updates") or []
    device_id = _uuid(run.get("device_id"))
    if device_id is None:
        return "ignored"
    key = f"{PATCH_PREFIX}{device_id}"
    if run.get("status") == "succeeded":
        row = ctx.db.scalar(
            select(RmmAlert).where(
                RmmAlert.integration_id == integration.id,
                RmmAlert.condition_key == key,
                RmmAlert.state == "open",
            )
        )
        if row is None:
            return "ignored"
        rmm_alerts._clear(ctx, row, _clear_rule(s), now, rmm_alerts.PollResult())
        return "cleared"
    stopped = run.get("status") == "partial" and (run.get("failed_count") or run.get("error"))
    if run.get("status") != "failed" and not stopped:
        return "ignored"
    if _too_many(ctx, integration, PATCH_PREFIX, now):
        log.warning("too many failed-update tickets this hour; none opened for run %s", run_id)
        return "ignored"
    alert = RemoteAlert(
        external_id=run_id,  # the RMM may report the end of one run twice
        device_external_id=device_id,
        condition_key=key,
        severity="MODERATE",
        message=_patch_message(run, updates),
        created_at=now,
    )
    return _open_alert(ctx, integration, alert, s["alert_min_severity"], now)


def _action_failed(
    ctx: Ctx, integration: Integration, event: dict, cmd_id: str, minimum: str, now: datetime
) -> str:
    """ticket.requested for a failed action run: one ticket per device and action. A run started
    from a ticket is reported on that ticket instead (see _run_finished), and one that installs
    updates by _patch_run_finished."""
    adapter = registry.build_adapter(integration)
    run = adapter.get_action_run(cmd_id)
    if run is None or run.get("status") not in ("failed", "rolled_back"):
        return "ignored"
    device_id, content_id = _uuid(run.get("device_id")), run.get("definition_content_id")
    if device_id is None or not isinstance(content_id, str):
        return "ignored"  # an older RMM that does not name the device
    # An action can fail before the ticket that started it has saved the run: wait for that.
    with _short_wait(ctx, "An action is being started on this device"):
        rmm_runs.lock_device_runs(ctx.db, device_id)
    if ctx.db.scalar(select(TicketRmmRun.id).where(TicketRmmRun.cmd_id == cmd_id)) is not None:
        return "ignored"
    if _too_many(ctx, integration, ACTION_PREFIX, now):  # a bulk action failing everywhere
        log.warning("too many failed-action tickets this hour; none opened for run %s", cmd_id)
        return "ignored"
    item = adapter.catalog_item(content_id) or {}
    if item.get("capability") == "patch":
        return "ignored"
    title = item.get("title") or "RMM action"
    outcome = rmm_runs.OUTCOME[run["status"]]
    reason = f": {run['reason']}" if run.get("reason") else ""
    alert = RemoteAlert(
        external_id=str(event.get("id") or cmd_id),
        device_external_id=device_id,
        condition_key=f"{ACTION_PREFIX}{device_id}:{content_id}",
        severity="MODERATE",
        message=f"Action {title} {outcome}{reason}",
        created_at=now,
    )
    return _open_alert(ctx, integration, alert, minimum, now)


def handle_event(ctx: Ctx, integration: Integration, event: dict, now: datetime) -> str:
    """Act on a verified, first-seen event: 'opened', 'repeated', 'cleared', 'finished',
    'requested' or 'ignored'. A VendorError propagates so the receiver answers 503 and the RMM
    retries."""
    data = event.get("data")
    url = data.get("url") if isinstance(data, dict) else None
    if event.get("type") == "action_run.finished":
        return _run_finished(ctx, integration, url, now)
    if event.get("type") == "device.created":
        return _request_sync(ctx, integration, now)
    if event.get("type") not in ("ticket.requested", "patch_run.finished"):
        return "ignored"
    s = rmm_alerts.settings(integration)
    if s["alerts_enabled"] is not True or not isinstance(url, str):
        return "ignored"
    path = urlparse(url).path
    if event.get("type") == "patch_run.finished":
        m = PATCH_RUN_PATH.match(path)
        return _patch_run_finished(ctx, integration, m.group(1), s, now) if m else "ignored"
    if m := RUN_PATH.match(path):
        return _action_failed(ctx, integration, event, m.group(1), s["alert_min_severity"], now)
    m = DEVICE_PATH.match(path)
    if m is None:
        return "ignored"
    device_id = m.group(1)
    device = registry.build_adapter(integration).get_device(device_id)
    since = _offline_since(device)
    if since is None:
        return "ignored"
    alert = RemoteAlert(
        external_id=str(event.get("id") or ""),
        device_external_id=device_id,
        condition_key=f"offline:{device_id}",
        severity="MAJOR",
        message=f"Device offline since {device['offline_since']}",
        created_at=since,
    )
    return _open_alert(ctx, integration, alert, s["alert_min_severity"], now)


def _uuid(value) -> str | None:
    try:
        return str(uuid.UUID(value)) if isinstance(value, str) else None
    except ValueError:
        return None


def _publish(db: Session, event: dict) -> None:
    """Tell open pages about a device or run change, if its RMM client is linked to a PSA client."""
    m = LIVE_TYPE.fullmatch(event["type"])
    data = event.get("data")
    if m is None or not isinstance(data, dict):
        return
    resource_id, client_id = _uuid(data.get("id")), _uuid(data.get("client_id"))
    if resource_id is None or client_id is None:
        return
    org_id = db.scalar(select(Organization.id).where(Organization.rmm_client_id == client_id))
    if org_id is not None:
        live.publish(db, event["type"], m.group(1), resource_id, org_id)


def _over(ctx: Ctx, adapter, row: RmmAlert) -> bool:
    """Whether an open alert no longer holds: its device is back, or, for a failed action or
    installation (whose state cannot be asked for), its ticket is done."""
    if row.condition_key.startswith((ACTION_PREFIX, PATCH_PREFIX)):
        ticket = ctx.db.get(Ticket, row.ticket_id) if row.ticket_id else None
        return ticket is None or ticket.status in rmm_alerts.DONE
    return _offline_since(adapter.get_device(row.device_external_id)) is None


def recheck_due(ctx: Ctx, now: datetime) -> None:
    """Worker: clear open alerts that are over (see _over), then prune old event rows."""
    for i in ctx.db.scalars(
        select(Integration)
        .where(Integration.kind == "rmm", Integration.enabled.is_(True))
        .order_by(Integration.id)
    ):
        s = rmm_alerts.settings(i)
        if s["alerts_enabled"] is not True or not i.credentials:
            continue
        minutes = s["alert_poll_minutes"]
        if isinstance(minutes, bool) or not isinstance(minutes, int) or not 1 <= minutes <= 60:
            minutes = rmm_alerts.DEFAULTS["alert_poll_minutes"]
        checked = s.get("rmm_alerts_checked_at")
        if checked and datetime.fromisoformat(checked) > now - timedelta(minutes=minutes):
            continue
        rule = _clear_rule(s)
        rows = ctx.db.scalars(
            select(RmmAlert)
            .where(RmmAlert.integration_id == i.id, RmmAlert.state == "open")
            .order_by(RmmAlert.id)
        ).all()
        try:
            if rows:
                adapter = registry.build_adapter(i)
                for row in rows:
                    if _over(ctx, adapter, row):
                        rmm_alerts._clear(ctx, row, rule, now, rmm_alerts.PollResult())
        except VendorError as exc:
            i.alerts_last_error = safe_error(exc)[:2000]
        else:
            i.config = {**(i.config or {}), "rmm_alerts_checked_at": now.isoformat()}
            i.alerts_last_error = None
        i.alerts_polled_at = now
    try:
        with ctx.db.begin_nested():
            ctx.db.execute(
                delete(RmmWebhookEvent).where(RmmWebhookEvent.received_at < now - EVENT_RETENTION)
            )
    except Exception:  # noqa: BLE001 - e.g. missing DELETE grant must not undo the clears
        log.exception("pruning rmm_webhook_events failed")


def receive(
    db: Session, integration_id: int, headers: Mapping[str, str], body: bytes, now: datetime
) -> dict:
    """Authenticate, record and process one delivery. The caller commits (or rolls back)."""
    dbmod.set_org_scope(db, "all")
    i = db.get(Integration, integration_id) if 0 < integration_id <= MAX_ID else None
    if i is None or not i.enabled or i.kind != "rmm":
        raise BadSignature
    secrets = secrets_for(i, now)
    if not secrets:
        raise BadSignature
    event_id = verify(headers, body, secrets, now)
    try:
        event = json.loads(body)
    except ValueError as exc:
        raise BadPayload from exc
    if not isinstance(event, dict) or not isinstance(event.get("type"), str):
        raise BadPayload
    inserted = db.execute(
        insert(RmmWebhookEvent)
        .values(integration_id=i.id, event_id=event_id, event_type=event["type"])
        .on_conflict_do_nothing(constraint="uq_rmm_webhook_events_event")
        .returning(RmmWebhookEvent.id)
    ).scalar_one_or_none()
    if inserted is None:
        return {"status": "duplicate"}
    ctx = Ctx(db=db, user=None, scope=Scope.all())
    outcome = handle_event(ctx, i, event, now)
    _publish(db, event)
    return {"status": "ignored" if outcome == "ignored" else "ok"}  # the router's public contract
