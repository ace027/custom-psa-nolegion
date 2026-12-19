# Phase 25: Generalize integrations and connect the custom RMM — Review Fixes

Fixes applied by the review loop, one section per cycle. Re-review decides whether each one holds.

## Cycle 1

**Date**: 2026-12-19
**Checks**: 16/17 passed
**Files changed**: `backend/app/asset_sync.py`, `backend/app/integration_services.py`, `backend/app/integrations/registry.py`, `backend/tests/test_asset_sync.py`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-002 | major | `backend/app/asset_sync.py` | engineering-backend-architect | not fixed | partial |
| F-003 | major | `backend/app/integrations/custom_rmm.py (consumed in /home/user/custom-psa-nolegion/backend/app/asset_sync.py)` | engineering-senior-developer | fix applied | Added SYNC_KINDS = ("ninjaone", "hudu") to the registry. due() now only returns integrations of those kinds, so an enabled rmm integration is never scheduled, not even by an explicit sync-now request. It keeps status "ok" after Test connection and gets no failed SyncRun or sync_failed audit row. F-003 and F-005 are the same defect and one fix covers both. |
| F-005 | major | `backend/app/integrations/custom_rmm.py (also backend/app/asset_sync.py and backend/app/worker.py)` | engineering-senior-developer | fix applied | Added SYNC_KINDS = ("ninjaone", "hudu") to the registry. due() now only returns integrations of those kinds, so an enabled rmm integration is never scheduled, not even by an explicit sync-now request. It keeps status "ok" after Test connection and gets no failed SyncRun or sync_failed audit row. F-003 and F-005 are the same defect and one fix covers both. |

## Cycle 2

**Date**: 2026-12-19
**Checks**: 17/17 passed
**Files changed**: `backend/app/integrations/registry.py`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-006 | major | `backend/app/integrations/registry.py` | engineering-backend-architect | fix applied | Fixed F-006. Added the missing space in `ALERT_POLL_KINDS = ("ninjaone",)` in registry.py. The format check now passes. |
