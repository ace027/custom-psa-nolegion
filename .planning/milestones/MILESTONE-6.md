# Milestone 6: RMM sync and alerts — Summary

## Completed
2026-12-21

## Goal
Connect the custom RMM: generalized integrations, client/site/scoping push, devices to assets, signed webhooks and alerts to tickets. Depends on the RMM repo's phase 0 (action-run app read, technician-scoping endpoint, Entra token test).

## Metrics
| Metric | Value |
|--------|-------|
| Phases | 3 |
| Plans completed | 8/8 |
| Requirements satisfied | n/a |
| Key files | 22 created/modified |

## Phase Outcomes
| Phase | Name | Plans | Key Deliverable |
|-------|------|-------|-----------------|
| 25 | Generalize integrations and connect the custom RMM | 3/3 | 'rmm' integration kind with an Entra app-token adapter; integrations generalized per kind; Custom RMM card and connection test |
| 26 | Client, site, technician-scope and device sync | 3/3 | Push outbox for clients, sites and technician scope with a 24 h reconcile; RMM devices sync into PSA assets (retired on revoke after the 2026-12-21 fix) |
| 27 | Signed webhook receiver and RMM alerts to tickets | 2/2 | Signed webhook receiver with replay protection and secret rotation; offline alerts open and clear [RMM] tickets |

## Key Decisions
- RMM integration follows approach B (design 2026-12-18): backend proxy, on-behalf-of tokens
- RMM events arrive by signed webhook; the PSA pushes technician-to-client scope
- Entra v2 tokens: the RMM audience is the API app's client ID; the connect flow requests the profile scope so the ID token carries oid
- Archiving a client offboards it in the RMM (client disabled, agents and tokens revoked); restoring re-pushes technicians
- NinjaOne deprecated 2026-12-20 (hidden in the UI; full removal backlogged)

## Files Created
- backend/alembic/versions/0046_rmm_push_jobs.py
- backend/app/asset_sync.py
- backend/app/auth/oidc.py
- backend/app/integration_services.py
- backend/app/integrations/custom_rmm.py
- backend/app/models.py
- backend/app/rmm_push.py
- backend/app/routers/integrations.py
- backend/app/services.py
- backend/app/worker.py
- backend/tests/conftest.py
- backend/tests/test_custom_rmm_adapter.py
- backend/tests/test_integrations.py
- backend/tests/test_rmm_device_sync.py
- backend/tests/test_rmm_push.py
- backend/tests/test_rmm_scoping.py
- backend/tests/test_seed_and_migrations.py
- backend/tests/test_zz_api_contract.py
- docs/api/openapi.json
- frontend/src/Integrations.test.tsx
- frontend/src/api.ts
- frontend/src/pages/Integrations.tsx

## Archive Location
.planning/archive/milestone-6/
Archived on 2026-12-21
