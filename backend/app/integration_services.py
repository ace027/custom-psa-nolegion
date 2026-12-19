"""Settings > Integrations: connect a vendor, store its credentials (write-only), test it, and map
its clients to PSA clients. Credentials are never returned or logged."""

import re
from datetime import timedelta
from urllib.parse import urlsplit

from sqlalchemy import select
from sqlalchemy import update as sa_update
from sqlalchemy.orm import object_session, selectinload

from app import asset_sync as sync
from app import audit, crypto, rmm_push, rmm_webhooks
from app.deps import Ctx
from app.errors import Conflict, NotFound
from app.integrations import registry
from app.integrations.base import SEVERITIES, VendorError
from app.integrations.hudu import validate_config as validate_hudu
from app.models import (
    Integration,
    IntegrationClientMap,
    Organization,
    RmmAlert,
    RmmPushJob,
    SyncRun,
)
from app.rmm_alerts import CLEAR_RULES
from app.rmm_alerts import settings as alert_settings

GUID = re.compile(r"[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}")
ALERT_KEYS = ("alerts_enabled", "alert_min_severity", "alert_clear_rule", "alert_poll_minutes")
# The worker sends the stored client secret to base_url, so NinjaOne may only point at NinjaOne's
# own regional hosts (app., eu., oc., ca., us2. ...). Hudu is self-hosted and keeps any host.
NINJAONE_DOMAINS = ("ninjarmm.com", "ninjaone.com")
# Kept by the server in an rmm integration's config: a client can neither drop nor set them.
RMM_INTERNAL_CONFIG = (
    "rmm_reconciled_at",
    "webhook_secret_previous_until",
    "rmm_alerts_checked_at",
)
# Set only through set_rmm_webhook_secret; replacing the app credentials keeps them.
WEBHOOK_SECRET_KEYS = ("webhook_secret", "webhook_secret_previous")
WEBHOOK_OVERLAP = timedelta(hours=24)


def _get(ctx: Ctx, integration_id: int) -> Integration:
    i = ctx.db.get(Integration, integration_id)
    if i is None:
        raise NotFound("Integration not found")
    return i


def view(i: Integration) -> dict:
    out = {
        "id": i.id,
        "kind": i.kind,
        "name": i.name,
        "base_url": i.base_url,
        "config": i.config,
        "credentials_set": bool(i.credentials),
        "credentials_set_at": i.credentials_set_at,
        "enabled": i.enabled,
        "status": i.status,
        "last_error": i.last_error,
        "last_sync_at": i.last_sync_at,
        "sync_requested": i.sync_requested_at is not None,
        "alerts_polled_at": i.alerts_polled_at,
        "alerts_requested": i.alerts_requested_at is not None,
        "alerts_last_error": i.alerts_last_error,
    }
    if i.kind == "rmm":
        out["rmm_push"] = rmm_push.status(object_session(i), i.id)
        out["webhook_secret_set"] = bool(_creds(i).get("webhook_secret"))
        out["webhook_path"] = f"/api/v1/rmm/webhooks/{i.id}"
    return out


def _creds(i: Integration) -> dict:
    """Decrypted credentials, or {} when none are stored or the key cannot decrypt them."""
    try:
        return crypto.decrypt_credentials(i.credentials) if i.credentials else {}
    except crypto.CredentialsKeyError:
        return {}


def _validate_alert_config(kind: str, config: dict) -> None:
    keys = [k for k in config if k.startswith("alert")]
    if kind not in registry.ALERT_KINDS:
        if keys:
            raise Conflict("Alert polling is not available for this integration")
        return
    unknown = [k for k in keys if k not in ALERT_KEYS]
    if unknown:
        raise Conflict(f"Unknown alert setting: {', '.join(sorted(unknown))}")
    if "alerts_enabled" in config and not isinstance(config["alerts_enabled"], bool):
        raise Conflict("alerts_enabled must be true or false")
    if "alert_min_severity" in config and config["alert_min_severity"] not in SEVERITIES:
        raise Conflict(f"alert_min_severity must be one of: {', '.join(SEVERITIES)}")
    if "alert_clear_rule" in config and config["alert_clear_rule"] not in CLEAR_RULES:
        raise Conflict(f"alert_clear_rule must be one of: {', '.join(CLEAR_RULES)}")
    if "alert_poll_minutes" in config:
        m = config["alert_poll_minutes"]
        if isinstance(m, bool) or not isinstance(m, int) or not 1 <= m <= 60:
            raise Conflict("alert_poll_minutes must be a whole number from 1 to 60")


def _clean_url(kind: str, raw: str) -> str:
    """A bare https origin (no credentials, query or fragment); NinjaOne hosts allowlisted.

    Any port is accepted only for kind rmm. Private and loopback hosts are accepted on purpose:
    the custom RMM is self-hosted and admin-configured (accepted SSRF trade-off)."""
    url = raw.strip().rstrip("/")
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError as exc:
        raise Conflict("Base URL is not a valid URL") from exc
    host = (parts.hostname or "").lower()
    if (
        parts.scheme != "https"
        or not host
        or parts.username is not None
        or parts.password is not None
        or (port not in (None, 443) and (kind != "rmm" or port == 0))
        or parts.query
        or parts.fragment
    ):
        raise Conflict("Base URL must be a plain https:// address")
    if kind == "ninjaone" and not any(
        host == d or host.endswith("." + d) for d in NINJAONE_DOMAINS
    ):
        raise Conflict("NinjaOne base URL must be a ninjarmm.com or ninjaone.com address")
    return url


def _validate_rmm_config(config: dict) -> None:
    uri = config.get("app_id_uri")
    if not isinstance(uri, str) or not uri.startswith(("api://", "https://")) or len(uri) > 200:
        raise Conflict("app_id_uri must start with api:// or https:// (200 characters at most)")
    extra = [k for k in config if k not in ("app_id_uri", *ALERT_KEYS, *RMM_INTERNAL_CONFIG)]
    if extra:
        raise Conflict(f"Unknown RMM setting: {', '.join(sorted(extra))}")


def _validate(kind: str, config: dict, creds: dict | None, required: bool) -> None:
    _validate_alert_config(kind, config)
    if kind == "hudu":
        try:
            validate_hudu(config)
        except ValueError as exc:
            raise Conflict(str(exc)) from exc
    if kind == "rmm":
        _validate_rmm_config(config)
    if creds is not None or required:
        need = registry.CREDENTIAL_FIELDS[kind]
        missing = [f for f in need if not (creds or {}).get(f, "").strip()]
        if missing:
            raise Conflict(f"Credentials need: {', '.join(need)}")
        if kind == "rmm":
            for f in ("tenant_id", "client_id"):
                if not GUID.fullmatch(creds[f].strip()):
                    raise Conflict(f"{f} must be a GUID")


def _store(i: Integration, creds: dict) -> None:
    keep = {f: creds[f].strip() for f in registry.CREDENTIAL_FIELDS[i.kind]}
    old = _creds(i)
    keep.update({k: old[k] for k in WEBHOOK_SECRET_KEYS if k in old})
    try:
        i.credentials = crypto.encrypt_credentials(keep)
    except crypto.CredentialsKeyError as exc:
        raise Conflict(str(exc)) from exc
    i.credentials_set_at = sync.now()


def list_integrations(ctx: Ctx) -> list[dict]:
    return [view(i) for i in ctx.db.scalars(select(Integration).order_by(Integration.id))]


def create(ctx: Ctx, data: dict) -> dict:
    _validate(data["kind"], data.get("config") or {}, data["credentials"], required=True)
    i = Integration(
        kind=data["kind"],
        name=data["name"].strip(),
        base_url=_clean_url(data["kind"], data["base_url"]),
        config=data.get("config") or {},
    )
    _store(i, data["credentials"])
    ctx.db.add(i)
    ctx.db.flush()
    audit.record(ctx.db, ctx.user, "integration.created", i, after=audit.snapshot(i))
    return view(i)


def update(ctx: Ctx, integration_id: int, data: dict) -> dict:
    i = _get(ctx, integration_id)
    before = audit.snapshot(i)
    creds = data.pop("credentials", None)
    if "config" in data:
        _validate(i.kind, data["config"], None, required=False)
        if i.kind == "rmm":
            kept = {k: v for k, v in (i.config or {}).items() if k in RMM_INTERNAL_CONFIG}
            given = {k: v for k, v in data["config"].items() if k not in RMM_INTERNAL_CONFIG}
            data["config"] = {**given, **kept}
    if "base_url" in data:
        data["base_url"] = _clean_url(i.kind, data["base_url"])
        if creds is None and urlsplit(data["base_url"]).hostname != urlsplit(i.base_url).hostname:
            # The stored secret must never be sent to a host it was not entered for.
            raise Conflict("Enter the credentials again when changing the base URL host")
    for key in ("name", "base_url", "config", "enabled"):
        if key in data:
            setattr(i, key, data[key])
    if creds is not None:
        _validate(i.kind, i.config, creds, required=True)
        _store(i, creds)
    ctx.db.flush()
    audit.record(
        ctx.db,
        ctx.user,
        "integration.credentials_changed" if creds is not None else "integration.updated",
        i,
        before=before,
        after=audit.snapshot(i),
    )
    return view(i)


def test(ctx: Ctx, integration_id: int) -> dict:
    i = _get(ctx, integration_id)
    try:
        registry.build_adapter(i).test_connection()
    except VendorError as exc:
        i.status, i.last_error = "error", str(exc)
        result = {"ok": False, "error": str(exc)}
    except Exception as exc:  # noqa: BLE001
        i.status, i.last_error = "error", type(exc).__name__
        result = {"ok": False, "error": type(exc).__name__}
    else:
        i.status, i.last_error = "ok", None
        result = {"ok": True, "error": None}
    audit.record(ctx.db, ctx.user, "integration.tested", i, detail={"ok": result["ok"]})
    return result


def request_sync(ctx: Ctx, integration_id: int) -> dict:
    i = _get(ctx, integration_id)
    if i.kind not in registry.SYNC_KINDS:
        raise Conflict("Syncing is not available for this integration")
    if not i.enabled:
        raise Conflict("This integration is turned off")
    i.sync_requested_at = sync.now()
    audit.record(ctx.db, ctx.user, "integration.sync_requested", i)
    return view(i)


def request_alert_poll(ctx: Ctx, integration_id: int) -> dict:
    i = _get(ctx, integration_id)
    if i.kind not in registry.ALERT_POLL_KINDS:
        raise Conflict("Alert polling is not available for this integration")
    if not alert_settings(i)["alerts_enabled"]:
        raise Conflict("Alerts are turned off for this integration")
    i.alerts_requested_at = sync.now()
    audit.record(ctx.db, ctx.user, "integration.alerts_poll_requested", i)
    return view(i)


def retry_rmm_push(ctx: Ctx, integration_id: int) -> int:
    i = _get(ctx, integration_id)
    if i.kind != "rmm":
        raise Conflict("Pushing is only available for the custom RMM")
    n = ctx.db.execute(
        sa_update(RmmPushJob)
        .where(RmmPushJob.integration_id == i.id, RmmPushJob.status == "failed")
        .values(status="pending", attempts=0, next_attempt_at=sync.now(), updated_at=sync.now())
    ).rowcount
    audit.record(ctx.db, ctx.user, "integration.rmm_push_retry", i, detail={"count": n})
    return n


def set_rmm_webhook_secret(ctx: Ctx, integration_id: int, secret: str) -> None:
    """Set or rotate the webhook signing secret. The old one stays valid for WEBHOOK_OVERLAP so
    the RMM can switch over; the value is stored encrypted and never returned or audited.
    A badly formatted secret raises ValueError."""
    i = _get(ctx, integration_id)
    if i.kind != "rmm":
        raise Conflict("A webhook secret is only used by the custom RMM")
    secret = secret.strip()
    rmm_webhooks.decode_secret(secret)
    try:
        creds = crypto.decrypt_credentials(i.credentials) if i.credentials else {}
        current = creds.pop("webhook_secret", None)
        creds.pop("webhook_secret_previous", None)
        config = {k: v for k, v in (i.config or {}).items() if k != "webhook_secret_previous_until"}
        if current:
            creds["webhook_secret_previous"] = current
            config["webhook_secret_previous_until"] = (sync.now() + WEBHOOK_OVERLAP).isoformat()
        creds["webhook_secret"] = secret
        i.credentials = crypto.encrypt_credentials(creds)
    except crypto.CredentialsKeyError as exc:
        raise Conflict(str(exc)) from exc
    i.config = config  # a new dict, so the JSONB change is saved
    audit.record(
        ctx.db, ctx.user, "integration.rmm_webhook_secret_set", i, detail={"rotated": bool(current)}
    )


def list_alerts(ctx: Ctx, integration_id: int, state: str = "open", limit: int = 200) -> list[dict]:
    _get(ctx, integration_id)
    if state not in ("open", "cleared", "all"):
        raise Conflict("state must be open, cleared or all")
    if not 1 <= limit <= 500:
        raise Conflict("limit must be from 1 to 500")
    stmt = select(RmmAlert).where(RmmAlert.integration_id == integration_id)
    if state != "all":
        stmt = stmt.where(RmmAlert.state == state)
    rows = list(
        ctx.db.scalars(
            stmt.options(selectinload(RmmAlert.asset), selectinload(RmmAlert.ticket))
            .order_by(RmmAlert.id.desc())
            .limit(limit)
        )
    )
    org_ids = {a.organization_id for a in rows}
    orgs = (
        {
            o.id: o.name
            for o in ctx.db.scalars(select(Organization).where(Organization.id.in_(org_ids)))
        }
        if org_ids
        else {}
    )
    return [
        {
            "id": a.id,
            "organization_id": a.organization_id,
            "organization_name": orgs.get(a.organization_id, ""),
            "asset_id": a.asset_id,
            "asset_name": a.asset.name,
            "ticket_id": a.ticket_id,
            "ticket_number": a.ticket.number if a.ticket else None,
            "severity": a.severity,
            "message": a.message,
            "state": a.state,
            "occurrences": a.occurrences,
            "first_seen_at": a.first_seen_at,
            "last_seen_at": a.last_seen_at,
            "cleared_at": a.cleared_at,
            "resolution": a.resolution,
        }
        for a in rows
    ]


def runs(ctx: Ctx, integration_id: int, limit: int = 20) -> list[SyncRun]:
    _get(ctx, integration_id)
    return list(
        ctx.db.scalars(
            select(SyncRun)
            .where(SyncRun.integration_id == integration_id)
            .order_by(SyncRun.id.desc())
            .limit(limit)
        )
    )


def _suggestions(ctx: Ctx) -> dict[str, int]:
    return {o.name.strip().lower(): o.id for o in ctx.db.scalars(select(Organization))}


def clients(ctx: Ctx, integration_id: int) -> list[dict]:
    _get(ctx, integration_id)
    names = _suggestions(ctx)
    out = []
    for m in ctx.db.scalars(
        select(IntegrationClientMap)
        .where(IntegrationClientMap.integration_id == integration_id)
        .order_by(IntegrationClientMap.external_name)
    ):
        unmapped = m.psa_organization_id is None and not m.ignored
        out.append(
            {
                "id": m.id,
                "external_id": m.external_id,
                "external_name": m.external_name,
                "organization_id": m.psa_organization_id,
                "ignored": m.ignored,
                "needs_mapping": unmapped,
                "suggested_organization_id": names.get(m.external_name.strip().lower())
                if unmapped
                else None,
                "first_seen_at": m.first_seen_at,
            }
        )
    return out


def refresh_clients(ctx: Ctx, integration_id: int) -> list[dict]:
    i = _get(ctx, integration_id)
    try:
        sync.refresh_clients(ctx, i, registry.build_adapter(i))
    except VendorError as exc:
        raise Conflict(str(exc)) from exc
    return clients(ctx, integration_id)


def map_client(
    ctx: Ctx, integration_id: int, map_id: int, organization_id: int | None, ignored: bool
) -> dict:
    _get(ctx, integration_id)
    m = ctx.db.get(IntegrationClientMap, map_id)
    if m is None or m.integration_id != integration_id:
        raise NotFound("Vendor client not found")
    if ignored and organization_id is not None:
        raise Conflict("A vendor client is either mapped or ignored, not both")
    if organization_id is not None and ctx.db.get(Organization, organization_id) is None:
        raise NotFound("Organization not found")
    before = {"organization_id": m.psa_organization_id, "ignored": m.ignored}
    m.psa_organization_id, m.ignored = organization_id, ignored
    ctx.db.flush()
    audit.record(
        ctx.db,
        ctx.user,
        "integration.client_mapped",
        m,
        organization_id=organization_id,
        before=before,
        after={"organization_id": organization_id, "ignored": ignored},
        detail={"integration_id": integration_id, "external_name": m.external_name},
    )
    return next(c for c in clients(ctx, integration_id) if c["id"] == m.id)
