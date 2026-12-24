# Phase 33: Remove NinjaOne and push sites on client link -- Context

## Phase Goal
NinjaOne is fully removed from the PSA, and linking a client to the RMM pushes its sites too.

## Requirements Covered
- REQ-24

## What Already Exists (from prior phases)
- NinjaOne adapter backend/app/integrations/ninjaone.py; registry.py:11,15-18,28
- Alert polling for NinjaOne: worker.py:161, rmm_alerts.py:80 and 348
- URL allowlist entries: integration_services.py:34 and 129-132
- Billing field ninjaone_devices (schemas.py:1147, routers/billing.py:282), documented as deprecated alias of rmm_devices
- assets.py:71-72 _OWNER_ORDER/_DEFAULT_ORDER include ninjaone; asset_schemas.py:8 IntegrationKind Literal
- DB CHECK ck_integrations_kind = ninjaone,hudu,rmm (0045_rmm_integration_kind.py); alembic head 0050
- Frontend: api.ts:902; pages/Integrations.tsx SYSTEMS/DEPRECATED/CRED_FIELDS/ALERT_KINDS (NinjaOne already shown as deprecated since PR #44)
- tests/vendorfakes.py FakeVendor is kind-agnostic; NINJA dict at :109 used by many tests
- rmm_push.py client job sets rmm_client_id at :122-124 then calls enqueue_all_technicians; sites are not queued then

## Key Design Decisions
- Remove NinjaOne completely: adapter, registry entry, alert polling, URL allowlist, UI, docs. No feature flag.
- Drop the deprecated billing field ninjaone_devices from the API schema and the frontend (rmm_devices stays).
- Migration 0051: delete asset_sources rows whose integration is kind ninjaone, then those integrations rows (assets themselves keep their data; asset_sync already retires assets with no source), and narrow ck_integrations_kind to ('hudu','rmm'). Downgrade restores the three-value constraint only (deleted rows are not restored).
- Tests that used NinjaOne as a generic vendor switch to the rmm-kind fake (or hudu where the test is about documentation sync); no test is deleted unless it only tested NinjaOne-specific behaviour.
- When the client push job first sets rmm_client_id it also enqueues a site job for each of the client's sites (the same function the site-create path uses), so sites appear in the RMM without a manual resync.
- Board, domain and spec steps were skipped (removal plus one small fix).

## Plan Structure
- **Plan 33-01 (Wave 1)**: Remove NinjaOne from the backend -- Delete the NinjaOne adapter and every backend path that uses it, narrow the DB constraint, and update the directly related tests.
- **Plan 33-02 (Wave 2)**: Migrate remaining tests and push sites on client link -- Move the remaining tests off NinjaOne, and queue site pushes when a client is first linked to the RMM.
- **Plan 33-03 (Wave 1)**: Remove NinjaOne from the frontend and docs -- Remove NinjaOne from the Integrations page, the API client, the billing field usage and the docs.
