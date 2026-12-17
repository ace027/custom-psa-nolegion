# Phase 20: UI review: daily service desk — Review Fixes

Fixes applied by the review loop, one section per cycle. Re-review decides whether each one holds.

## Cycle 1

**Date**: 2026-12-13
**Checks**: 33/35 passed
**Files changed**: `backend/app/routers/search.py`, `backend/tests/test_search.py`, `frontend/src/pages/Dispatch.tsx`, `frontend/src/pages/Expenses.tsx`, `frontend/src/pages/Search.tsx`, `frontend/src/pages/TicketTable.tsx`, `frontend/src/pages/TicketTimeCard.tsx`, `frontend/src/pages/Timesheet.tsx`, `frontend/src/components/usePhone.ts`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-001 | major | `backend/app/routers/search.py` | engineering-backend-architect | fix applied | F-001 is fixed. The ticket number lookup in `search.py` now runs only when the query matches `#?\d{1,9}` with `re.ASCII`. Anything else, such as `²`, `#³` or a 25-digit number, goes to the text ILIKE branch. I added a test for `²²`, `#³` and 25-digit numbers, with and without `#`, that expects 200. |
| F-002 | major | `frontend/src/pages/TicketTable.tsx (same code in Dispatch.tsx, Expenses.tsx, Timesheet.tsx and TicketTimeCard.tsx)` | engineering-frontend-developer | not fixed | partial |
| F-004 | major | `frontend/src/pages/Search.tsx` | engineering-frontend-developer | not fixed | partial |
| F-005 | major | `frontend/src/pages/OnCall.tsx (backend/app/oncall_service.py, backend/app/oncall_schemas.py)` | engineering-frontend-developer | not fixed | partial |

## Cycle 2

**Date**: 2026-12-13
**Checks**: 34/35 passed
**Files changed**: none

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-005 | major | `frontend/src/pages/OnCall.tsx (backend/app/oncall_service.py, backend/app/oncall_schemas.py)` | engineering-frontend-developer | not fixed | The owner has to choose one of two options. (a) Add a nullable `users.phone` column with a migration, a profile or admin way to set it, and an update to the docs/api/openapi.json export. Then add `phone` to `OnCallNowOut` and `oncall_service.now()`, to the `OnCallNow` interface in frontend/src/scheduling/oncall.ts, and drop the cast in OnCall.tsx. That touches migrations and frontend/src/scheduling/oncall.ts, both outside my writable files. It also exposes staff phone numbers to the read-only and billing roles through `/oncall/now`. (b) Drop the tap-to-call link and delete the `phone` lines from OnCall.tsx. The finding offers (b) as its fallback. |
| F-007 | major | `frontend/src/pages/OnCall.tsx (backend/app/oncall_schemas.py, backend/app/oncall_service.py)` | engineering-frontend-developer | not fixed | The owner has to choose one of two options. (a) Add a nullable `users.phone` column with a migration, a profile or admin way to set it, and an update to the docs/api/openapi.json export. Then add `phone` to `OnCallNowOut` and `oncall_service.now()`, to the `OnCallNow` interface in frontend/src/scheduling/oncall.ts, and drop the cast in OnCall.tsx. That touches migrations and frontend/src/scheduling/oncall.ts, both outside my writable files. It also exposes staff phone numbers to the read-only and billing roles through `/oncall/now`. (b) Drop the tap-to-call link and delete the `phone` lines from OnCall.tsx. The finding offers (b) as its fallback. |

## Cycle 3

**Date**: 2026-12-13
**Checks**: 33/35 passed
**Files changed**: `frontend/src/OnCall.test.tsx`, `frontend/src/pages/OnCall.tsx`, `frontend/.triad/ui/check/oncall-1280.png`, `frontend/.triad/ui/check/oncall-390.png`, `frontend/.triad/ui/check/report.json`, `frontend/.triad/ui/runs.jsonl`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-010 | major | `frontend/src/pages/OnCall.tsx` | engineering-frontend-developer | not fixed | partial |
