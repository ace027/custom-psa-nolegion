# Phase 30: Actions, bulk actions, scans and action runs — Review Fixes

Fixes applied by the review loop, one section per cycle. Re-review decides whether each one holds.

## Cycle 1

**Date**: 2026-12-19
**Checks**: 11/11 passed
**Files changed**: `backend/app/rmm_runs.py`, `backend/tests/test_rmm_runs.py`, `frontend/src/pages/TicketRmmRunsCard.test.tsx`, `frontend/src/pages/TicketRmmRunsCard.tsx`, `frontend/src/rmm/ActionDialog.tsx`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-001 | critical | `backend/app/rmm_runs.py` | engineering-backend-architect | fix applied | F-001 and F-004 fixed. `finalize` no longer logs time for rejected or expired runs. For other statuses it caps minutes at 1440, so a run queued for days can't hit the time_entries check or turn the list into a 500. |
| F-004 | major | `backend/tests/test_rmm_runs.py` | engineering-backend-architect | fix applied | F-001 and F-004 fixed. `finalize` no longer logs time for rejected or expired runs. For other statuses it caps minutes at 1440, so a run queued for days can't hit the time_entries check or turn the list into a 500. |
| F-003 | major | `frontend/src/pages/TicketRmmRunsCard.tsx (and frontend/src/pages/TicketRmmRunsCard.test.tsx)` | engineering-frontend-developer | fix applied | F-003 and F-006 fixed together by removing the dead no-device branch from the card. F-005 fixed in ActionDialog. The UI-debug browser check was not run. |
| F-005 | major | `frontend/src/rmm/ActionDialog.tsx` | engineering-frontend-developer | fix applied | F-003 and F-006 fixed together by removing the dead no-device branch from the card. F-005 fixed in ActionDialog. The UI-debug browser check was not run. |
| F-006 | major | `frontend/src/pages/TicketRmmRunsCard.tsx (also TicketRmmRunsCard.test.tsx:85)` | engineering-frontend-developer | fix applied | F-003 and F-006 fixed together by removing the dead no-device branch from the card. F-005 fixed in ActionDialog. The UI-debug browser check was not run. |

## Cycle 2

**Date**: 2026-12-19
**Checks**: 11/11 passed
**Files changed**: `frontend/src/api.ts`, `frontend/src/rmm/ActionDialog.test.tsx`, `frontend/src/rmm/ActionDialog.tsx`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-009 | major | `frontend/src/pages/TicketRmmRunsCard.tsx` | engineering-frontend-developer | not fixed | partial |
| F-011 | major | `frontend/src/rmm/ActionDialog.tsx` | engineering-frontend-developer | not fixed | partial |
