# Plan 26-01 Summary: RMM push outbox with client and site push

## Result
**Status**: Complete
**Wave**: 1
**Agent**: engineering-backend-architect
**Completed**: 2026-12-19

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-backend-architect | — | 15 | 2.04 | 17.04 | mandatory |
| engineering-senior-developer | — | 19 | 1.93 | 20.93 | heuristic |
| testing-api-tester | — | 13 | 2.13 | 15.129999999999999 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Outbox table and model (done)
- [x] Task 2: RmmClient write calls and push service (done)
- [x] Task 3: Org and site triggers and tests (done)

## Files Modified
- `backend/alembic/versions/0046_rmm_push_jobs.py`
- `backend/app/integrations/custom_rmm.py`
- `backend/app/models.py`
- `backend/app/rmm_push.py`
- `backend/app/services.py`
- `backend/app/worker.py`
- `backend/tests/conftest.py`
- `backend/tests/test_custom_rmm_adapter.py`
- `backend/tests/test_rmm_push.py`
- `backend/tests/test_seed_and_migrations.py`

## Verification Results
5/5 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_push.py tests/test_custom_rmm_adapter.py tests/test_seed_and_migrations.py tests/test_integrations.py` | 0 | PASS |
| `cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_seed_and_migrations.py` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_custom_rmm_adapter.py` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_push.py` | 0 | PASS |

## Key Decisions
- RMM paths come from 26-CONTEXT: PUT /api/v1/integration/clients/{id}, PUT .../clients/{id}/sites/{sid}, POST .../clients/{id}/offboard, PUT /api/v1/integration/technicians/{tech}/clients.
- RmmHttpError subclasses VendorError and carries .status, so callers can treat a 404 on offboard as done without parsing text.
- Jobs check current state at send time. A client job for an archived org is marked done, and an offboard job for an org that is no longer archived is marked done. A site job for an archived site or org is marked done. A put_site 422 is treated as done when the org is archived.
- integration_id and the job id are BigInteger, to match integrations.id.
- Site unarchive also enqueues a 'site' push. The plan only said archive does nothing.
- Org update enqueues only when name or status changed. The check compares the audit snapshot taken before the update.
- deliver_due re-sets the "all" org scope after every per-job commit, because organizations and sites have RLS.

## Issues Encountered
(none)

## Escalations
(none)

## Handoff Context
- **Key outputs**: backend/alembic/versions/0046_rmm_push_jobs.py; backend/app/integrations/custom_rmm.py; backend/app/models.py; backend/app/rmm_push.py; backend/app/services.py; backend/app/worker.py; backend/tests/conftest.py; backend/tests/test_custom_rmm_adapter.py; backend/tests/test_rmm_push.py; backend/tests/test_seed_and_migrations.py
- **Decisions made**: RMM paths come from 26-CONTEXT: PUT /api/v1/integration/clients/{id}, PUT .../clients/{id}/sites/{sid}, POST .../clients/{id}/offboard, PUT /api/v1/integration/technicians/{tech}/clients.; RmmHttpError subclasses VendorError and carries .status, so callers can treat a 404 on offboard as done without parsing text.; Jobs check current state at send time. A client job for an archived org is marked done, and an offboard job for an org that is no longer archived is marked done. A site job for an archived site or org is marked done. A put_site 422 is treated as done when the org is archived.; integration_id and the job id are BigInteger, to match integrations.id.; Site unarchive also enqueues a 'site' push. The plan only said archive does nothing.; Org update enqueues only when name or status changed. The check compares the audit snapshot taken before the update.; deliver_due re-sets the "all" org scope after every per-job commit, because organizations and sites have RLS.
- **Open questions**: (none)
- **Conventions established**: rmm_push._send returns True for 'technician' jobs without doing anything. Plan 26-02 fills that in and adds the daily reconcile inside rmm_push.run.; RmmClient._write returns the JSON dict ({} when the body is empty or not an object) and raises RmmHttpError on non-2xx.; Tests monkeypatch registry.build_adapter with FakeRmm, defined in tests/test_rmm_push.py. Create an RMM integration with the RMM dict there; tenant_id and client_id must be GUIDs and config needs app_id_uri.

## Requirements Covered
- REQ-16

## Token Usage
19 requests, 1236356 input tokens (1159303 cached), 17798 output tokens, $0.6025
