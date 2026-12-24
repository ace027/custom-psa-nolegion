# Plan 30-01 Summary: Ticket-linked action runs, automation time and catalog access

## Result
**Status**: Complete with Warnings
**Wave**: 1
**Agent**: engineering-backend-architect
**Completed**: 2026-12-19

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-backend-architect | — | 15 | 2.28 | 17.28 | mandatory |
| engineering-senior-developer | — | 19 | 2.02 | 21.02 | heuristic |
| testing-qa-verification-specialist | — | 13 | 2.19 | 15.19 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Run table and catalog permission (done)
- [x] Task 2: Start, finalize and refresh (done)
- [x] Task 3: Tests and spec (done)

## Files Modified
- `backend/alembic/versions/0050_ticket_rmm_runs.py`
- `backend/app/integrations/custom_rmm.py`
- `backend/app/models.py`
- `backend/app/rmm_runs.py`
- `backend/app/rmm_webhooks.py`
- `backend/app/routers/rmm.py`
- `backend/tests/conftest.py`
- `backend/tests/test_rmm_proxy.py`
- `backend/tests/test_rmm_runs.py`
- `backend/tests/test_rmm_webhook_alerts.py`
- `backend/tests/test_seed_and_migrations.py`
- `docs/api/openapi.json`

## Verification Results
5/5 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_runs.py tests/test_rmm_webhook_alerts.py tests/test_rmm_webhooks.py tests/test_rmm_proxy.py tests/test_seed_and_migrations.py tests/test_api_v1_and_openapi.py tests/test_zz_api_contract.py tests/test_reports.py` | 0 | PASS |
| `cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_seed_and_migrations.py tests/test_rmm_proxy.py` | 0 | PASS |
| `cd backend && .venv/bin/python -c "import app.rmm_runs as r; assert callable(r.start) and callable(r.finalize)"` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_runs.py tests/test_rmm_webhook_alerts.py tests/test_api_v1_and_openapi.py` | 0 | PASS |

## Key Decisions
- Grants are SELECT, INSERT, UPDATE rather than the same as ticket_links (SELECT, INSERT, DELETE), because finalize has to update the row; runs are never deleted. A status check also requires finished_at to be empty exactly while the run is queued.

## Issues Encountered
- The delegated-token fetch commits, as the proxy's does, which ends the transaction; start() sets the RLS scope again right after.

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | info | schema | ticket_rmm_runs gives psa_app SELECT, INSERT, UPDATE instead of copying ticket_links' SELECT, INSERT, DELETE, because finalize has to update the row. | approved | Approved after main-model review: SELECT, INSERT, UPDATE (no DELETE) on ticket_rmm_runs, with the same RLS policy as ticket_links. finalize updates rows. |
| 2 | info | data-modeling | Automation time uses the lowest-id work type that is not archived, and no time is logged when the technician's timesheet week is locked. | approved | Auto run default: approved. Use the lowest-id non-archived work type, and log no automation time in a locked timesheet week. |

- #1 context: The plan said "same grants as ticket_links", but those include no UPDATE. The migration test checks the grants.
- #2 context: The plan did not say which work type to use. Automation time is never billable, so this does not change any billing amount. If the owner wants a dedicated "Automation" work type, that needs a migration or a setting later.

## Handoff Context
- **Key outputs**: backend/alembic/versions/0050_ticket_rmm_runs.py; backend/app/integrations/custom_rmm.py; backend/app/models.py; backend/app/rmm_runs.py; backend/app/rmm_webhooks.py; backend/app/routers/rmm.py; backend/tests/conftest.py; backend/tests/test_rmm_proxy.py; backend/tests/test_rmm_runs.py; backend/tests/test_rmm_webhook_alerts.py; backend/tests/test_seed_and_migrations.py; docs/api/openapi.json
- **Decisions made**: Grants are SELECT, INSERT, UPDATE rather than the same as ticket_links (SELECT, INSERT, DELETE), because finalize has to update the row; runs are never deleted. A status check also requires finished_at to be empty exactly while the run is queued.
- **Open questions**: (none)
- **Conventions established**: For 30-03: POST /api/v1/tickets/{id}/rmm-runs takes {definition_content_id, params} and returns 201 TicketRmmRunOut {id, ticket_id, cmd_id, device_id, agent_id, definition_content_id, title, status, reason, started_by, created_at, finished_at, time_entry_id}. GET returns a list of the same, newest first.

## Requirements Covered
- REQ-21

## Token Usage
59 requests, 6593978 input tokens (6433154 cached), 45650 output tokens, $3.0036
