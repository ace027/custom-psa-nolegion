# Milestone 1: Scheduling, dispatch and agreements — Summary

## Completed
2026-12-17

## Goal
Block-hour agreements, technician scheduling, the dispatch board, Outlook sync, client confirmations and on-call.

## Metrics
| Metric | Value |
|--------|-------|
| Phases | 5 |
| Plans completed | 18/18 |
| Requirements satisfied | n/a |
| Key files | 75 created/modified |

## Phase Outcomes
| Phase | Name | Plans | Key Deliverable |
|-------|------|-------|-----------------|
| 1 | Block-hour / retainer agreements | 3/3 | Block-hour agreements whose unused hours expire at month end, consumed by the billing run |
| 2 | Scheduling: availability & appointments | 3/3 | Technician availability and appointments, with per-tech time zones and RLS |
| 3 | Dispatch board | 3/3 | Dispatch board on react-big-calendar, booking from tickets |
| 4 | Outlook push + free/busy | 4/4 | Outlook calendar push and free/busy shading on the board |
| 5 | Client confirmations + on-call | 5/5 | Client appointment emails, on-call rota and portal appointments |

## Key Decisions
- Block-hour unused hours expire at month end (no rollover)
- Scheduling follows approach B with per-tech timezones
- Calendar board uses an MIT library (react-big-calendar after a spike)
- Appointments link to tickets only (no SLA or billing effect)

## Files Created
- .planning/STATE.md
- backend/alembic/versions/0023_block_agreements.py
- backend/alembic/versions/0024_scheduling.py
- backend/alembic/versions/0025_outlook_sync.py
- backend/app/availability.py
- backend/app/billing.py
- backend/app/billing_repo.py
- backend/app/calendar_sync.py
- backend/app/client_notices.py
- backend/app/mail/graph.py
- backend/app/main.py
- backend/app/models.py
- backend/app/oncall_service.py
- backend/app/permissions.py
- backend/app/portal.py
- backend/app/routers/billing.py
- backend/app/routers/oncall.py
- backend/app/routers/portal.py
- backend/app/routers/scheduling.py
- backend/app/scheduling.py
- backend/app/scheduling_schemas.py
- backend/app/schemas.py
- backend/app/seed.py
- backend/app/worker.py
- backend/dev/fake_graph.py
- backend/dev/graph_calendar_spike.py
- backend/tests/test_availability.py
- backend/tests/test_block_agreements.py
- backend/tests/test_block_billing.py
- backend/tests/test_calendar_sync.py
- backend/tests/test_calendar_sync_schema.py
- backend/tests/test_client_notices.py
- backend/tests/test_graph_calendar.py
- backend/tests/test_oncall_api.py
- backend/tests/test_portal_appointments.py
- backend/tests/test_scheduling_api.py
- backend/tests/test_scheduling_schema.py
- backend/tests/test_seed_and_migrations.py
- docs/BILLING.md
- docs/BILLING_PLAN.md
- docs/CALENDAR_SETUP.md
- docs/MAIL_SETUP.md
- docs/SCHEDULING.md
- docs/verify/billing-block-hours.md
- docs/verify/dispatch-spike.md
- frontend/e2e/dispatch.spec.ts
- frontend/package-lock.json
- frontend/package.json
- frontend/src/App.tsx
- frontend/src/Block.test.tsx
- frontend/src/Dispatch.test.tsx
- frontend/src/OnCall.test.tsx
- frontend/src/OnCallWidget.tsx
- frontend/src/OutlookSync.test.tsx
- frontend/src/api.ts
- frontend/src/pages/Dispatch.tsx
- frontend/src/pages/OnCall.tsx
- frontend/src/pages/Settings.tsx
- frontend/src/pages/billing/Agreements.tsx
- frontend/src/pages/billing/Rates.tsx
- frontend/src/scheduling/BookingDialog.tsx
- frontend/src/scheduling/EditDialog.tsx
- frontend/src/scheduling/Spike.test.tsx
- frontend/src/scheduling/api.ts
- frontend/src/scheduling/board.test.ts
- frontend/src/scheduling/board.ts
- frontend/src/scheduling/dispatch.css
- frontend/src/scheduling/oncall.ts
- frontend/src/scheduling/zone.test.ts
- frontend/src/scheduling/zone.ts
- pytest tests/test_block_billing.py tests/test_block_agreements.py tests/test_billing_runs.py tests/test_proration.py tests/test_billing_db_guards.py tests/test_seed_and_migrations.py
- pytest tests/test_seed_and_migrations.py
- python -m pytest -q tests/test_scheduling_api.py tests/test_scheduling_schema.py tests/test_availability.py
- routers/config.py
- scripts/e2e.sh

## Archive Location
.planning/archive/milestone-1/
Archived on 2026-12-17
