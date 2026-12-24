# Phase 29: RMM tab: devices and enrollment — Review Fixes

Fixes applied by the review loop, one section per cycle. Re-review decides whether each one holds.

## Cycle 1

**Date**: 2026-12-19
**Checks**: 9/9 passed
**Files changed**: `backend/app/routers/rmm.py`, `backend/tests/test_rmm_context.py`, `frontend/src/pages/rmm/RmmDevice.test.tsx`, `frontend/src/pages/rmm/RmmDevice.tsx`, `frontend/src/pages/rmm/RmmEnrollment.test.tsx`, `frontend/src/pages/rmm/RmmEnrollment.tsx`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-001 | critical | `backend/app/routers/rmm.py` | engineering-backend-architect | fix applied | `device_psa` now finds the asset through `AssetSource` joined to `Integration` (kind "rmm"), matching on `AssetSource.external_id`. It no longer reads `assets.external_id` or `Asset.source`, so assets linked by sync (manual, import or rmm) are found. The test now creates an `integrations` row and an `asset_sources` row, with the asset's source set to 'manual'. |
| F-002 | critical | `frontend/src/pages/rmm/RmmEnrollment.tsx` | engineering-frontend-developer | fix applied | Fixed F-002, F-003 and F-005 as suggested. Enrollment now always sends client_id, and the state filter and badge use used_up. The Device audit card matches device:/agent: targets. |
| F-003 | major | `frontend/src/pages/rmm/RmmEnrollment.tsx` | engineering-frontend-developer | fix applied | Fixed F-002, F-003 and F-005 as suggested. Enrollment now always sends client_id, and the state filter and badge use used_up. The Device audit card matches device:/agent: targets. |
| F-005 | critical | `frontend/src/pages/rmm/RmmDevice.tsx` | engineering-frontend-developer | fix applied | Fixed F-002, F-003 and F-005 as suggested. Enrollment now always sends client_id, and the state filter and badge use used_up. The Device audit card matches device:/agent: targets. |
