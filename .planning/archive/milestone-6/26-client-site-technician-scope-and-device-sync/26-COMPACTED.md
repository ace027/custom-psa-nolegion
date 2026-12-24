---
phase: 26-client-site-technician-scope-and-device-sync
compacted: 2026-12-19
original_summaries: [26-01-SUMMARY.md, 26-02-SUMMARY.md, 26-03-SUMMARY.md]
requirements_satisfied: [REQ-16, REQ-17]
---

# Phase 26: Client, site, technician-scope and device sync — Compacted Summary

## Deliverables
- 26-01 RMM push outbox with client and site push (Complete): backend/alembic/versions/0046_rmm_push_jobs.py, backend/app/integrations/custom_rmm.py, backend/app/models.py, backend/app/rmm_push.py, backend/app/services.py, backend/app/worker.py, backend/tests/conftest.py, backend/tests/test_custom_rmm_adapter.py, backend/tests/test_rmm_push.py, backend/tests/test_seed_and_migrations.py
- 26-02 Technician scoping push, reconcile and failure display (Complete): backend/app/auth/oidc.py, backend/app/integration_services.py, backend/app/rmm_push.py, backend/app/routers/integrations.py, backend/app/services.py, backend/tests/test_rmm_scoping.py, docs/api/openapi.json, frontend/src/Integrations.test.tsx, frontend/src/api.ts, frontend/src/pages/Integrations.tsx
- 26-03 RMM devices into PSA assets (Complete): backend/app/asset_sync.py, backend/app/integrations/custom_rmm.py, backend/tests/test_custom_rmm_adapter.py, backend/tests/test_rmm_device_sync.py

## Decisions
- 26-01: RMM paths come from 26-CONTEXT: PUT /api/v1/integration/clients/{id}, PUT .../clients/{id}/sites/{sid}, POST .../clients/{id}/offboard, PUT /api/v1/integration/
- 26-01: RmmHttpError subclasses VendorError and carries .status, so callers can treat a 404 on offboard as done without parsing text.
- 26-01: Jobs check current state at send time. A client job for an archived org is marked done, and an offboard job for an org that is no longer archived is marked done
- 26-02: The existing IntegrationOut in asset_schemas.py is not in my file list. I subclassed it as IntegrationView in routers/integrations.py so rmm_push is not strippe
- 26-02: view() reads the db through object_session(i), so existing callers are unchanged.
- 26-02: reconcile_due commits per integration and re-sets the "all" org scope afterwards, and stores rmm_reconciled_at as an ISO string in config.
- 26-03: refresh_clients still calls adapter.list_clients() for kind 'rmm'. It then merges in clients built from the PSA orgs, deduplicated by external_id. This keeps re
- 26-03: Auto-mapping overwrites psa_organization_id for any map whose external_id is an org's rmm_client_id. It leaves `ignored` alone, and sync skips ignored maps.
- 26-03: I assumed the device list response is {"items": [...], "next_cursor": ...}. The plan doesn't give the shape, so check it against the real RMM.

## Conventions and Open Questions
- 26-01 convention: rmm_push._send returns True for 'technician' jobs without doing anything. Plan 26-02 fills that in and adds the daily reconcile inside rmm_push.run.
- 26-01 convention: RmmClient._write returns the JSON dict ({} when the body is empty or not an object) and raises RmmHttpError on non-2xx.
- 26-01 convention: Tests monkeypatch registry.build_adapter with FakeRmm, defined in tests/test_rmm_push.py. Create an RMM integration with the RMM dict there
- 26-02 convention: retry_rmm_push in integration_services.py returns the requeued count, and the route wraps it as {requeued: n}.
- 26-02 convention: rmm_push.status() feeds the view.
- 26-02 convention: Tests extend FakeRmm with put_technician_clients (the TechRmm class in tests/test_rmm_scoping.py).
- 26-03 convention: Not changed: registry.SYNC_KINDS still excludes "rmm", so the worker never schedules RMM sync. test_asset_sync.py asserts that, and registry.py isn't in my writ
- 26-03 convention: registry.build_adapter doesn't pass `organizations` to RmmClient. That is fine, because asset_sync builds the org clients itself.
- 26-03 convention: Archived orgs are never in synced_orgs, so _retire skips them and their existing assets are not retired. Only syncing stops. I left this as the plan said ("reti

## Files Modified
| File | Change |
|------|--------|
| `backend/alembic/versions/0046_rmm_push_jobs.py` | 26-01: RMM push outbox with client and site push |
| `backend/app/integrations/custom_rmm.py` | 26-01: RMM push outbox with client and site push |
| `backend/app/models.py` | 26-01: RMM push outbox with client and site push |
| `backend/app/rmm_push.py` | 26-01: RMM push outbox with client and site push |
| `backend/app/services.py` | 26-01: RMM push outbox with client and site push |
| `backend/app/worker.py` | 26-01: RMM push outbox with client and site push |
| `backend/tests/conftest.py` | 26-01: RMM push outbox with client and site push |
| `backend/tests/test_custom_rmm_adapter.py` | 26-01: RMM push outbox with client and site push |
| `backend/tests/test_rmm_push.py` | 26-01: RMM push outbox with client and site push |
| `backend/tests/test_seed_and_migrations.py` | 26-01: RMM push outbox with client and site push |
| `backend/app/auth/oidc.py` | 26-02: Technician scoping push, reconcile and failure display |
| `backend/app/integration_services.py` | 26-02: Technician scoping push, reconcile and failure display |
| `backend/app/rmm_push.py` | 26-02: Technician scoping push, reconcile and failure display |
| `backend/app/routers/integrations.py` | 26-02: Technician scoping push, reconcile and failure display |
| `backend/app/services.py` | 26-02: Technician scoping push, reconcile and failure display |
| `backend/tests/test_rmm_scoping.py` | 26-02: Technician scoping push, reconcile and failure display |
| `docs/api/openapi.json` | 26-02: Technician scoping push, reconcile and failure display |
| `frontend/src/Integrations.test.tsx` | 26-02: Technician scoping push, reconcile and failure display |
| `frontend/src/api.ts` | 26-02: Technician scoping push, reconcile and failure display |
| `frontend/src/pages/Integrations.tsx` | 26-02: Technician scoping push, reconcile and failure display |
| `backend/app/asset_sync.py` | 26-03: RMM devices into PSA assets |
| `backend/app/integrations/custom_rmm.py` | 26-03: RMM devices into PSA assets |
| `backend/tests/test_custom_rmm_adapter.py` | 26-03: RMM devices into PSA assets |
| `backend/tests/test_rmm_device_sync.py` | 26-03: RMM devices into PSA assets |

## Verification
- 26-01 (REQ-16): 5/5 verification commands passed
- 26-02 (REQ-16): 7/7 verification commands passed
- 26-03 (REQ-17): 5/5 verification commands passed

## Agents
- 26-01: engineering-backend-architect
- 26-02: engineering-backend-architect
- 26-03: engineering-backend-architect
