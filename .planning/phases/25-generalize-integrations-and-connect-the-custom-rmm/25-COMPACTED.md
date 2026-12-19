---
phase: 25-generalize-integrations-and-connect-the-custom-rmm
compacted: 2026-12-19
original_summaries: [25-01-SUMMARY.md, 25-02-SUMMARY.md, 25-03-SUMMARY.md]
requirements_satisfied: [REQ-15]
---

# Phase 25: Generalize integrations and connect the custom RMM — Compacted Summary

## Deliverables
- 25-01 'rmm' integration kind with Entra app-token adapter (Complete)
- 25-02 Generalize NinjaOne-only paths per integration kind (Complete)
- 25-03 Integrations UI: Custom RMM and device-count banner (Complete)

## Decisions
- 25-02: none (the existing code matches the plan's interfaces exactly)

## Conventions and Open Questions
- 25-01 convention: registry.RMM_KINDS and ALERT_POLL_KINDS are the kind sets later phases should use.
- 25-01 convention: RmmClient.list_clients and list_assets raise VendorError until the sync phase.
- 25-01 convention: Migration head is now 0045.
- 25-02 convention: billing_repo.rmm_device_count(db, scope, org_id) replaces ninjaone_device_count
- 25-02 convention: DeviceCountOut.ninjaone_devices is a deprecated alias of rmm_devices
- 25-03 convention: The api.ts Integration.kind union is "rmm" | "hudu" | "ninjaone". The device-count response is { rmm_devices, agreement_quantity, differs }. The test mocks also

## Files Modified
| File | Change |
|------|--------|

## Verification
- 25-01 (REQ-15): 7/7 verification commands passed
- 25-02 (REQ-15): 6/6 verification commands passed
- 25-03 (REQ-15): 5/5 verification commands passed

## Agents
- 25-01: engineering-backend-architect
- 25-02: engineering-backend-architect
- 25-03: engineering-frontend-developer

## Also Covered
- backend/alembic/versions/0045_rmm_integration_kind.py
- backend/app/asset_schemas.py
- backend/app/integrations/registry.py
- backend/app/integrations/custom_rmm.py
- backend/app/config.py
- backend/app/integration_services.py
- docker-compose.yml
- .env.example
- backend/tests/test_custom_rmm_adapter.py
- backend/tests/test_integrations.py
- backend/tests/test_seed_and_migrations.py
- backend/app/asset_sync.py
- backend/app/assets.py
- backend/app/rmm_alerts.py
- backend/app/billing_repo.py
- backend/app/routers/billing.py
- backend/app/schemas.py
- backend/app/worker.py
- backend/app/integrations/base.py
- backend/tests/test_asset_sync.py
- backend/tests/test_rmm_alerts.py
- backend/tests/test_agreement_billing.py
- docs/api/openapi.json
- backend/tests/test_proration.py
- backend/tests/test_rmm_alerts_api.py
- frontend/src/pages/Integrations.tsx
- frontend/src/api.ts
- frontend/src/Integrations.test.tsx
- frontend/src/pages/billing/Agreements.tsx
- frontend/src/pages/OrgAssetsCard.tsx
- frontend/src/BillingSetup.test.tsx
- frontend/src/Phase3A.test.tsx
