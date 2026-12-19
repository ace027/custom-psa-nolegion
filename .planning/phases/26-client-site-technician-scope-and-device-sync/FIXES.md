# Phase 26: Client, site, technician-scope and device sync — Review Fixes

Fixes applied by the review loop, one section per cycle. Re-review decides whether each one holds.

## Cycle 1

**Date**: 2026-12-19
**Checks**: 13/14 passed
**Files changed**: `backend/app/integration_services.py`, `backend/app/integrations/registry.py`, `backend/app/rmm_push.py`, `backend/tests/test_asset_sync.py`, `backend/tests/test_rmm_device_sync.py`, `backend/tests/test_rmm_push.py`, `frontend/src/pages/Integrations.tsx`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-001 | critical | `backend/app/integrations/registry.py (called from backend/app/asset_sync.py:275 and backend/app/integration_services.py:221)` | engineering-senior-developer | fix applied | Both findings fixed. "rmm" is now in SYNC_KINDS, so due() schedules custom-RMM integrations and request_sync accepts them. The config validator now allows the internal rmm_reconciled_at key, and update() keeps it when a client replaces config. |
| F-002 | critical | `backend/app/integration_services.py (interacts with backend/app/rmm_push.py:229)` | engineering-senior-developer | fix applied | Both findings fixed. "rmm" is now in SYNC_KINDS, so due() schedules custom-RMM integrations and request_sync accepts them. The config validator now allows the internal rmm_reconciled_at key, and update() keeps it when a client replaces config. |
| F-003 | critical | `backend/app/rmm_push.py` | engineering-backend-architect | fix applied | F-003 and F-005 fixed in rmm_push.py. F-008 fixed by adding rmm to SYNC_KINDS and removing the "coming soon" text. All 70 tests pass. The first runs failed from DB deadlocks because another agent's pytest was using the same DB. They passed once it finished. |
| F-005 | major | `backend/app/rmm_push.py` | engineering-backend-architect | fix applied | F-003 and F-005 fixed in rmm_push.py. F-008 fixed by adding rmm to SYNC_KINDS and removing the "coming soon" text. All 70 tests pass. The first runs failed from DB deadlocks because another agent's pytest was using the same DB. They passed once it finished. |
| F-008 | critical | `backend/app/integrations/registry.py` | engineering-backend-architect | fix applied | F-003 and F-005 fixed in rmm_push.py. F-008 fixed by adding rmm to SYNC_KINDS and removing the "coming soon" text. All 70 tests pass. The first runs failed from DB deadlocks because another agent's pytest was using the same DB. They passed once it finished. |
