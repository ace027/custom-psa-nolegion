"""Sync one vendor into the asset inventory. Read-only toward the vendor.

Guarantees (each covered by tests):
- Repeating a sync changes nothing.
- A failed or partial sync never deletes or blanks data. A client whose fetch failed is left alone.
- Assets are never deleted: ones the vendor stops reporting are marked retired after N days.
- Manual overrides live in their own table, so a sync cannot overwrite them.
- Unmapped vendor clients are never guessed; they are skipped and listed as a to-do.
"""

import hashlib
import json
import logging
from datetime import datetime, timedelta

from sqlalchemy import select

from app import assets as asvc
from app import audit
from app.deps import Ctx
from app.integrations import registry
from app.integrations.base import SEPARATE_FIELDS, RemoteAsset, RemoteClient, VendorError
from app.models import (
    Asset,
    AssetSource,
    Integration,
    IntegrationClientMap,
    Organization,
    SyncRun,
)

log = logging.getLogger("psa.sync")
DEFAULT_RETIRE_DAYS = 30


def now() -> datetime:
    return datetime.now().astimezone()


def refresh_clients(ctx: Ctx, integration: Integration, adapter) -> list[IntegrationClientMap]:
    """Record the vendor's clients. New ones start unmapped; existing mappings are untouched."""
    remote = list(adapter.list_clients())
    auto: dict[str, int | None] = {}  # custom RMM: rmm_client_id -> PSA org id (None = archived)
    if integration.kind == "rmm":
        known = {rc.external_id for rc in remote}
        for org in ctx.db.scalars(
            select(Organization).where(Organization.rmm_client_id.isnot(None))
        ):
            auto[org.rmm_client_id] = None if org.archived_at else org.id
            if org.archived_at is None and org.rmm_client_id not in known:
                remote.append(RemoteClient(org.rmm_client_id, org.name))
    maps = {
        m.external_id: m
        for m in ctx.db.scalars(
            select(IntegrationClientMap).where(
                IntegrationClientMap.integration_id == integration.id
            )
        )
    }
    stamp = now()
    for rc in remote:
        m = maps.get(rc.external_id)
        if m is None:
            m = IntegrationClientMap(
                integration_id=integration.id, external_id=rc.external_id, external_name=rc.name
            )
            ctx.db.add(m)
            maps[rc.external_id] = m
        m.external_name, m.last_seen_at = rc.name, stamp
    for ext, org_id in auto.items():  # archived orgs stay in the list but unmapped, so they retire
        if ext in maps:
            maps[ext].psa_organization_id = org_id
    ctx.db.flush()
    return list(maps.values())


def _hash(data: dict) -> str:
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


def _match(ctx: Ctx, org_id: int, ra: RemoteAsset, integration_id: int) -> Asset | None:
    """Find the asset this vendor record describes: normalized serial first, then (only when a
    serial is missing on either side) the hostname within the same client."""
    serial = asvc.normalize_serial(ra.serial)
    candidates = list(ctx.db.scalars(select(Asset).where(Asset.organization_id == org_id)))
    if serial:
        hits = [a for a in candidates if a.serial_norm == serial]
        if hits:
            return hits[0]
    name = ra.name.strip().lower()
    for a in candidates:
        if a.name.strip().lower() != name:
            continue
        if serial and a.serial_norm:
            continue  # both have serials and they differ: different devices
        if any(s.integration_id == integration_id for s in a.sources):
            continue  # that vendor already reports a different record under this name
        return a
    return None


REMOVED = ("merged", "archived")  # custom-RMM statuses of a device that was merged away or removed
HIDDEN = ("rejected", *REMOVED)  # statuses the RMM leaves out of its plain device list


def _gone(ra: RemoteAsset) -> bool:
    """A custom-RMM device whose agent is revoked or missing, or that was rejected or removed."""
    x = ra.extra
    return "agent_status" in x and (
        x["agent_status"] in (None, "revoked") or x.get("status") in HIDDEN
    )


def _remerge(ctx: Ctx, integration: Integration, asset: Asset, kinds: dict[int, str]) -> None:
    ctx.db.flush()
    ctx.db.refresh(asset)
    old_end = asset.warranty_end
    asvc.merge(asset, kinds)
    new_end = asset.warranty_end
    if old_end != new_end and old_end is not None:
        audit.record(
            ctx.db,
            None,
            "asset.warranty_changed",
            asset,
            organization_id=asset.organization_id,
            before={"warranty_end": old_end.isoformat()},
            after={
                "warranty_end": new_end.isoformat() if new_end else None,
                "source": integration.name,
            },
        )


def _move_to_original(
    ctx: Ctx,
    integration: Integration,
    duplicate: Asset,
    ra: RemoteAsset,
    merged_into: dict[str, str],
    kinds: dict[int, str],
) -> None:
    """Give the original device's asset the other vendors' records of a merged duplicate.

    A vendor that already has a record on the original keeps it, and nothing moves for it."""
    original, seen = ra.external_id, set()
    while original in merged_into and original not in seen:  # the original may be merged too
        seen.add(original)
        original = merged_into[original]
    target = ctx.db.scalar(
        select(Asset)
        .join(AssetSource, AssetSource.asset_id == Asset.id)
        .where(
            AssetSource.integration_id == integration.id,
            AssetSource.external_id == original,
            AssetSource.organization_id == duplicate.organization_id,
        )
    )
    if target is None or target.id == duplicate.id:
        return
    taken = {s.integration_id for s in target.sources}  # always holds the RMM itself
    moved = [s for s in duplicate.sources if s.integration_id not in taken]
    if not moved:
        return
    for s in moved:
        s.asset_id = target.id
    _remerge(ctx, integration, target, kinds)


def _apply_client(
    ctx: Ctx,
    integration: Integration,
    org_id: int,
    assets: list[RemoteAsset],
    kinds: dict[int, str],
) -> tuple[int, int]:
    added = changed = 0
    stamp = now()
    # one record per device (a later listing is newer), live ones first so their sources exist
    records = sorted({ra.external_id: ra for ra in assets}.values(), key=_gone)
    alive = {ra.external_id for ra in records if not _gone(ra)}
    merged_into = {
        ra.external_id: str(ra.extra["merged_into"])
        for ra in records
        if ra.extra.get("status") == "merged" and ra.extra.get("merged_into")
    }
    for ra in records:
        data = ra.as_data()
        if _gone(ra):
            data["gone"] = True  # kept, so another vendor's sync knows the RMM retired the asset
        source = ctx.db.scalar(
            select(AssetSource).where(
                AssetSource.integration_id == integration.id,
                AssetSource.external_id == ra.external_id,
            )
        )
        if source is not None and source.organization_id != org_id:
            ctx.db.delete(source)  # the vendor client was re-mapped to a different PSA client
            ctx.db.flush()
            source = None
        if source is not None and not _gone(ra):  # a call that failed this time blanks nothing
            data |= {k: source.data[k] for k in SEPARATE_FIELDS if k in source.data.keys() - data}
        digest = _hash(data)
        if source is not None:
            asset = ctx.db.get(Asset, source.asset_id)
            if source.data_hash != digest:
                source.data, source.data_hash = data, digest
                changed += 1
            source.last_seen_at = stamp
        elif ra.extra.get("status") in HIDDEN:
            continue  # never synced before it was removed: nothing to create or match
        else:
            asset = _match(ctx, org_id, ra, integration.id)
            if asset is None:
                asset = Asset(
                    organization_id=org_id,
                    kind=ra.kind,
                    source="rmm" if integration.kind in registry.RMM_KINDS else "import",
                    name=ra.name,
                    first_seen_at=stamp,
                    last_seen_at=stamp,
                )
                ctx.db.add(asset)
                ctx.db.flush()
                added += 1
            else:
                changed += 1
            source = AssetSource(
                organization_id=org_id,
                integration_id=integration.id,
                external_id=ra.external_id,
                data=data,
                data_hash=digest,
                first_seen_at=stamp,
                last_seen_at=stamp,
            )
            asset.sources.append(source)
        if not _gone(ra):
            # the RMM decides: another vendor still listing the device does not bring it back
            if "agent_status" in ra.extra or not any(s.data.get("gone") for s in asset.sources):
                asset.retired_at = None
        elif any(
            s.integration_id == integration.id and s.external_id in alive for s in asset.sources
        ):
            ctx.db.delete(source)  # a live record holds this asset: drop only the gone one
        else:
            asset.retired_at = asset.retired_at or stamp
            if ra.external_id in merged_into:
                _move_to_original(ctx, integration, asset, ra, merged_into, kinds)
        _remerge(ctx, integration, asset, kinds)
    return added, changed


def _retire(ctx: Ctx, org_ids: set[int], days: int) -> int:
    if not org_ids:
        return 0
    cutoff = now() - timedelta(days=days)
    n = 0
    for a in ctx.db.scalars(
        select(Asset).where(Asset.organization_id.in_(org_ids), Asset.retired_at.is_(None))
    ):
        if a.sources and max(s.last_seen_at for s in a.sources) < cutoff:
            a.retired_at = now()
            n += 1
    return n


def _kinds(ctx: Ctx) -> dict[int, str]:
    return {i.id: i.kind for i in ctx.db.scalars(select(Integration))}


def sync_integration(ctx: Ctx, integration: Integration, adapter=None) -> SyncRun:
    """Run one sync. Never raises for a vendor problem: the outcome is on the returned run."""
    run = SyncRun(integration_id=integration.id)
    ctx.db.add(run)
    integration.sync_requested_at = None
    ctx.db.flush()
    try:
        adapter = adapter or registry.build_adapter(integration)
        maps = refresh_clients(ctx, integration, adapter)
    except Exception as exc:  # noqa: BLE001 - any adapter/key failure is a failed run, not a crash
        return _finish(ctx, integration, run, "failed", safe_error(exc))

    kinds = _kinds(ctx)
    days = int(integration.config.get("retire_after_days", DEFAULT_RETIRE_DAYS))
    synced_orgs: set[int] = set()
    failures: list[str] = []
    for m in maps:
        if m.ignored or m.psa_organization_id is None:
            continue
        try:
            remote = adapter.list_assets(m.external_id)  # fetch fully BEFORE touching any data
        except Exception as exc:  # noqa: BLE001
            run.clients_failed += 1
            failures.append(f"{m.external_name}: {safe_error(exc)}")
            continue
        try:
            with ctx.db.begin_nested():
                added, changed = _apply_client(
                    ctx, integration, m.psa_organization_id, remote, kinds
                )
        except Exception as exc:  # noqa: BLE001
            log.exception("applying %s failed", m.external_name)
            run.clients_failed += 1
            failures.append(f"{m.external_name}: could not be saved ({type(exc).__name__})")
            continue
        run.added += added
        run.changed += changed
        run.clients_synced += 1
        synced_orgs.add(m.psa_organization_id)
    run.retired = _retire(ctx, synced_orgs, days)
    if failures:
        status = "failed" if run.clients_synced == 0 else "partial"
        return _finish(ctx, integration, run, status, "; ".join(failures)[:2000])
    return _finish(ctx, integration, run, "ok", None)


def safe_error(exc: Exception) -> str:
    """Only vendor errors (already free of secrets) show their message; anything else shows just
    its type, so an unexpected exception can never carry a credential into the UI or audit log."""
    return str(exc) if isinstance(exc, VendorError) else type(exc).__name__


def _finish(
    ctx: Ctx, integration: Integration, run: SyncRun, status: str, error: str | None
) -> SyncRun:
    run.status, run.error, run.finished_at = status, error, now()
    integration.status = "error" if status == "failed" else "ok"
    integration.last_error = error
    if status != "failed":
        integration.last_sync_at = run.finished_at
    if status != "ok":
        audit.record(
            ctx.db,
            None,
            "integration.sync_failed" if status == "failed" else "integration.sync_partial",
            integration,
            detail={"integration": integration.name, "error": error},
        )
    ctx.db.flush()
    return run


def due(ctx: Ctx) -> list[Integration]:
    """Enabled integrations that were asked to sync now or are past their interval."""
    out = []
    t = now()
    for i in ctx.db.scalars(
        select(Integration).where(
            Integration.enabled.is_(True), Integration.kind.in_(registry.SYNC_KINDS)
        )
    ):
        hours = float(i.config.get("sync_hours", 6))
        if (
            i.sync_requested_at
            or i.last_sync_at is None
            or t - i.last_sync_at >= timedelta(hours=hours)
        ):
            # a failing integration backs off to the same interval (last attempt = latest run)
            last = ctx.db.scalar(
                select(SyncRun.started_at)
                .where(SyncRun.integration_id == i.id)
                .order_by(SyncRun.id.desc())
                .limit(1)
            )
            if i.sync_requested_at or last is None or t - last >= timedelta(hours=hours):
                out.append(i)
    return out
