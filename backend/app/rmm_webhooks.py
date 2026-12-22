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
from datetime import UTC, datetime, timedelta
from urllib.parse import urlparse

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app import crypto, live, rmm_alerts, rmm_runs
from app import db as dbmod
from app.asset_sync import safe_error
from app.deps import Ctx
from app.integrations import registry
from app.integrations.base import RemoteAlert, VendorError
from app.models import Integration, Organization, RmmAlert, RmmWebhookEvent, TicketRmmRun
from app.scope import Scope

log = logging.getLogger("psa.rmm_webhooks")

TOLERANCE_SECONDS = 300
SECRET_PREFIX = "whsec_"
DEVICE_PATH = re.compile(r"^/api/v1/devices/([0-9a-f-]{36})$")
RUN_PATH = re.compile(r"^/api/v1/action-runs/([0-9a-f-]{36})$")
LIVE_TYPE = re.compile(r"(device|action_run)\.[a-z_]{1,40}")
EVENT_RETENTION = timedelta(days=7)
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
    if not isinstance(device, dict) or device.get("status") in ("merged", "archived"):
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


def handle_event(ctx: Ctx, integration: Integration, event: dict, now: datetime) -> str:
    """Act on a verified, first-seen event: 'opened', 'repeated', 'finished' or 'ignored'. A
    VendorError from the RMM propagates so the receiver answers 503 and the RMM retries."""
    data = event.get("data")
    url = data.get("url") if isinstance(data, dict) else None
    if event.get("type") == "action_run.finished":
        return _run_finished(ctx, integration, url, now)
    if event.get("type") != "ticket.requested":
        return "ignored"
    m = DEVICE_PATH.match(urlparse(url).path) if isinstance(url, str) else None
    s = rmm_alerts.settings(integration)
    if m is None or s["alerts_enabled"] is not True:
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
    res = rmm_alerts.PollResult()
    minimum = rmm_alerts.SEVERITY_ORDER.get(
        s["alert_min_severity"], rmm_alerts.SEVERITY_ORDER["MODERATE"]
    )
    rmm_alerts._apply_alert(ctx, integration, alert, now, minimum, res)
    return "opened" if res.created else "repeated" if res.repeated else "ignored"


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


def recheck_due(ctx: Ctx, now: datetime) -> None:
    """Worker: clear open alerts of devices that are back online, then prune old event rows."""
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
        rule = (
            s["alert_clear_rule"]
            if s["alert_clear_rule"] in rmm_alerts.CLEAR_RULES
            else rmm_alerts.DEFAULTS["alert_clear_rule"]
        )
        rows = ctx.db.scalars(
            select(RmmAlert)
            .where(RmmAlert.integration_id == i.id, RmmAlert.state == "open")
            .order_by(RmmAlert.id)
        ).all()
        try:
            if rows:
                adapter = registry.build_adapter(i)
                for row in rows:
                    if _offline_since(adapter.get_device(row.device_external_id)) is None:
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
