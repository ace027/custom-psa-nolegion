# Plan 33-01 Summary: Remove NinjaOne from the backend

## Result
**Status**: Partial
**Wave**: 1
**Agent**: engineering-backend-architect
**Completed**: 2026-12-21
**Failure Class**: BLOCKER — E           AssertionError: assert '0051' == '0050'

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-backend-architect | — | 15 | 2.3 | 17.3 | mandatory |
| engineering-senior-developer | — | 23 | 2.02 | 25.02 | heuristic |
| testing-api-tester | — | 17 | 2.5 | 19.5 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [ ] Task 1: Delete adapter and code paths (partial)
- [x] Task 2: Migration 0051 (done)
- [x] Task 3: Tests and OpenAPI (done)

## Files Modified
- `backend/alembic/versions/0051_remove_ninjaone.py`
- `backend/app/asset_schemas.py`
- `backend/app/assets.py`
- `backend/app/integration_services.py`
- `backend/app/integrations/ninjaone.py`
- `backend/app/integrations/registry.py`
- `backend/app/rmm_alerts.py`
- `backend/app/routers/billing.py`
- `backend/app/schemas.py`
- `backend/app/seed.py`
- `backend/app/worker.py`
- `backend/tests/test_integrations.py`
- `backend/tests/test_rmm_alerts.py`
- `backend/tests/test_rmm_alerts_api.py`
- `backend/tests/test_rmm_alerts_schema.py`
- `backend/tests/test_vendor_adapters.py`
- `backend/tests/vendorfakes.py`
- `docs/api/openapi.json`

## Verification Results
4/7 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests` | 0 | PASS |
| `service postgresql status >/dev/null \|\| service postgresql start; cd backend && .venv/bin/python -m pytest -q tests/test_vendor_adapters.py tests/test_integrations.py tests/test_rmm_alerts.py tests/test_rmm_alerts_api.py tests/test_rmm_alerts_schema.py tests/test_seed_and_migrations.py` | 1 | FAIL |
| `! test -e backend/app/integrations/ninjaone.py` | 0 | PASS |
| `! grep -rni 'ninja' backend/app` | 1 | FAIL |
| `cd backend && .venv/bin/ruff check app` | 0 | PASS |
| `service postgresql status >/dev/null \|\| service postgresql start; cd backend && .venv/bin/python -m pytest -q tests/test_seed_and_migrations.py` | 1 | FAIL |
| `service postgresql status >/dev/null \|\| service postgresql start; cd backend && .venv/bin/python -m pytest -q tests/test_vendor_adapters.py tests/test_integrations.py tests/test_rmm_alerts.py tests/test_rmm_alerts_api.py tests/test_rmm_alerts_schema.py` | 0 | PASS |

## Key Decisions
- `ALERT_POLL_KINDS=()` is kept so `request_alert_poll` and the `/alerts/poll` route (routers/integrations.py is outside my list) still exist and always return 409.
- `rmm_alerts.poll()` is kept because tests outside my list import `poll` through tests.test_rmm_alerts.
- 0051 also deletes rows from integration_client_maps, sync_runs and rmm_alerts, because their foreign keys to integrations have no cascade and the plan's two-step delete would fail on real data. Downgrade does not restore the deleted rows.

## Issues Encountered
- tests/test_seed_and_migrations.py::test_migration_0032_reporting_tables_and_constraints hard-codes alembic head "0050" at line 93 and now sees "0051". This file is in the plan's verify command but not in its write list.
- test_asset_sync::test_custom_rmm_wins_over_ninjaone_for_computers, test_agreement_billing::test_device_count_covers_every_rmm_kind_once and test_rmm_device_sync::test_a_ninjaone_asset_with_the_same_hostname_merges_and_rmm_wins still create kind 'ninjaone' integrations or expect ninjaone_devices. They are outside my write list.
- BLOCKER: E           AssertionError: assert '0051' == '0050'

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | warning | out-of-scope files | Allow edits to backend/tests/test_seed_and_migrations.py (head "0050" to "0051"), backend/app/integrations/base.py and backend/app/routers/integrations.py (docstrings), plus rewrite or delete the 3 NinjaOne tests in test_asset_sync.py, test_agreement_billing.py and test_rmm_device_sync.py. | pending | INVALID: type "out-of-scope files" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |
| 2 | blocker | schema | Resolve: E           AssertionError: assert '0051' == '0050' | pending |  |

- #1 context: The plan's verification (`! grep -rni ninja backend/app` and test_seed_and_migrations.py passing) cannot succeed without these files. They are outside files_modified, so I left them unchanged under guarded mode.
- #2 context: Verification failed (service postgresql status >/dev/null // service postgresql start; cd backend && .venv/bin/python -m pytest -q tests/test_vendor_adapters.py tests/test_integrations.py tests/test_rmm_alerts.py tests/test_rmm_alerts_api.py tests/test_rmm_alerts_schema.py tests/test_seed_and_migrations.py; ! grep -rni 'ninja' backend/app; service postgresql status >/dev/null // service postgresql start; cd backend && .venv/bin/python -m pytest -q tests/test_seed_and_migrations.py); a BLOCKER is not auto-fixed.

## Handoff Context
- **Key outputs**: backend/alembic/versions/0051_remove_ninjaone.py; backend/app/asset_schemas.py; backend/app/assets.py; backend/app/integration_services.py; backend/app/integrations/ninjaone.py; backend/app/integrations/registry.py; backend/app/rmm_alerts.py; backend/app/routers/billing.py; backend/app/schemas.py; backend/app/seed.py; backend/app/worker.py; backend/tests/test_integrations.py; backend/tests/test_rmm_alerts.py; backend/tests/test_rmm_alerts_api.py; backend/tests/test_rmm_alerts_schema.py; backend/tests/test_vendor_adapters.py; backend/tests/vendorfakes.py; docs/api/openapi.json
- **Decisions made**: `ALERT_POLL_KINDS=()` is kept so `request_alert_poll` and the `/alerts/poll` route (routers/integrations.py is outside my list) still exist and always return 409.; `rmm_alerts.poll()` is kept because tests outside my list import `poll` through tests.test_rmm_alerts.; 0051 also deletes rows from integration_client_maps, sync_runs and rmm_alerts, because their foreign keys to integrations have no cascade and the plan's two-step delete would fail on real data. Downgrade does not restore the deleted rows.
- **Open questions**: (none)
- **Conventions established**: Another plan or wave needs to edit test_seed_and_migrations.py (head "0051" at line 93) and drop or rewrite the 3 tests listed above.; It should also fix the stale "NinjaOne" docstrings in backend/app/integrations/base.py:76 and backend/app/routers/integrations.py:1.; test_asset_sync.py, test_assets_api.py and test_agreement_billing.py still use `NINJA` and `setup_ninja`; `NINJA` now aliases the rmm fake, so `NINJA = RMM` in vendorfakes.py can go once they move to `RMM`.

## Requirements Covered
- REQ-24

### Failed verification output
`service postgresql status >/dev/null || service postgresql start; cd backend && .venv/bin/python -m pytest -q tests/test_vendor_adapters.py tests/test_integrations.py tests/test_rmm_alerts.py tests/test_rmm_alerts_api.py tests/test_rmm_alerts_schema.py tests/test_seed_and_migrations.py`
```
ts(owner_engine, make_user):
        from sqlalchemy.exc import IntegrityError
    
        with owner_engine.connect() as c:
>           assert c.execute(text("SELECT version_num FROM alembic_version")).scalar_one() == "0050"
E           AssertionError: assert '0051' == '0050'
E             
E             - 0050
E             ?    ^
E             + 0051
E             ?    ^

tests/test_seed_and_migrations.py:93: AssertionError
=============================== warnings summary ===============================
.venv/lib/python3.12/site-packages/fastapi/testclient.py:1
  /home/user/custom-psa-nolegion/backend/.venv/lib/python3.12/site-packages/fastapi/testclient.py:1: StarletteDeprecationWarning: Using `httpx` with `starlette.testclient` is deprecated; install `httpx2` instead.
    from starlette.testclient import TestClient as TestClient  # noqa

.venv/lib/python3.12/site-packages/authlib/integrations/httpx_client/assertion_client.py:5
  /home/user/custom-psa-nolegion/backend/.venv/lib/python3.12/site-packages/authlib/integrations/httpx_client/assertion_client.py:5: AuthlibDeprecationWarning: The httpx module is deprecated; please use httpx2 instead.
    from ._compat import httpx2

-- Docs: https://docs.pytest.org/en/stable/how-to/capture-warnings.html
=========================== short test summary info ============================
FAILED tests/test_seed_and_migrations.py::test_migration_0032_reporting_tables_and_constraints
1 failed, 104 passed, 2 warnings in 71.17s (0:01:11)

```
`! grep -rni 'ninja' backend/app`
```
backend/app/routers/integrations.py:1:"""Vendor integrations (NinjaOne, Hudu): connect, test, sync, map clients. Admin only."""
grep: backend/app/routers/__pycache__/integrations.cpython-312.pyc: binary file matches
backend/app/integrations/base.py:76:    """Separate from Adapter: RMMs that are polled for alerts (NinjaOne); the custom RMM pushes
grep: backend/app/integrations/__pycache__/base.cpython-312.pyc: binary file matches

```
`service postgresql status >/dev/null || service postgresql start; cd backend && .venv/bin/python -m pytest -q tests/test_seed_and_migrations.py`
```
d_constraints(owner_engine, make_user):
        from sqlalchemy.exc import IntegrityError
    
        with owner_engine.connect() as c:
>           assert c.execute(text("SELECT version_num FROM alembic_version")).scalar_one() == "0050"
E           AssertionError: assert '0051' == '0050'
E             
E             - 0050
E             ?    ^
E             + 0051
E             ?    ^

tests/test_seed_and_migrations.py:93: AssertionError
=============================== warnings summary ===============================
.venv/lib/python3.12/site-packages/fastapi/testclient.py:1
  /home/user/custom-psa-nolegion/backend/.venv/lib/python3.12/site-packages/fastapi/testclient.py:1: StarletteDeprecationWarning: Using `httpx` with `starlette.testclient` is deprecated; install `httpx2` instead.
    from starlette.testclient import TestClient as TestClient  # noqa

.venv/lib/python3.12/site-packages/authlib/integrations/httpx_client/assertion_client.py:5
  /home/user/custom-psa-nolegion/backend/.venv/lib/python3.12/site-packages/authlib/integrations/httpx_client/assertion_client.py:5: AuthlibDeprecationWarning: The httpx module is deprecated; please use httpx2 instead.
    from ._compat import httpx2

-- Docs: https://docs.pytest.org/en/stable/how-to/capture-warnings.html
=========================== short test summary info ============================
FAILED tests/test_seed_and_migrations.py::test_migration_0032_reporting_tables_and_constraints
1 failed, 11 passed, 2 warnings in 13.18s

```

## Token Usage
37 requests, 2801773 input tokens (2698139 cached), 23271 output tokens, $1.0314
