# Plan 33-02 Summary: Migrate remaining tests and push sites on client link

## Result
**Status**: Partial
**Wave**: 2
**Agent**: engineering-senior-developer
**Completed**: 2026-12-21
**Failure Class**: BLOCKER — $ ! grep -rni 'ninja' backend/tests (exit 1)

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-senior-developer | — | 22 | 2.04 | 24.04 | heuristic |
| testing-api-tester | — | 15 | 2.5 | 17.5 | heuristic |
| engineering-backend-architect | — | 14 | 2.33 | 16.33 | heuristic |

- **Task type detected**: implementation
- **Confidence**: HIGH
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [ ] Task 1: Migrate tests (partial)
- [x] Task 2: Push sites on client link (done)

## Files Modified
(none)

## Verification Results
5/6 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests` | 0 | PASS |
| `service postgresql status >/dev/null \|\| service postgresql start; cd backend && .venv/bin/python -m pytest -q tests/test_isolation.py tests/test_backup_restore.py` | 0 | PASS |
| `service postgresql status >/dev/null \|\| service postgresql start; cd backend && .venv/bin/python -m pytest -q -x` | 0 | PASS |
| `! grep -rni 'ninja' backend/tests` | 1 | FAIL |
| `service postgresql status >/dev/null \|\| service postgresql start; cd backend && .venv/bin/python -m pytest -q tests/test_asset_sync.py tests/test_agreement_billing.py tests/test_proration.py tests/test_rmm_device_sync.py tests/test_assets_api.py tests/test_integration_readiness.py tests/test_portal.py tests/test_rmm_webhooks.py` | 0 | PASS |
| `service postgresql status >/dev/null \|\| service postgresql start; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_push.py` | 0 | PASS |

## Key Decisions
- Left the `setup_ninja` alias in test_asset_sync.py rather than break imports in files outside my list.

## Issues Encountered
- Hits outside my write list: tests/vendorfakes.py (`NINJA = RMM` alias plus its comment), tests/test_rmm_alerts.py (imports and 2 uses of setup_ninja), tests/test_rmm_alerts_api.py (import and 1 use).
- Legitimate text hits in tests/test_integrations.py (`test_ninjaone_kind_is_rejected`) and tests/test_seed_and_migrations.py (the migration 0051 test), both about the removal itself. The grep check as written can't pass while those tests exist.
- BLOCKER: $ ! grep -rni 'ninja' backend/tests (exit 1)

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | warning | scope | Widen the file list to include vendorfakes.py, test_rmm_alerts.py and test_rmm_alerts_api.py, and decide how to treat the intentional "ninjaone" mentions in test_integrations.py and test_seed_and_migrations.py. Without this the grep check can't pass. | pending |  |
| 2 | blocker | quality | Resolve: $ ! grep -rni 'ninja' backend/tests (exit 1) | pending |  |

- #1 context: See issues above. Only the grep check is affected. The suite is green.
- #2 context: Verification failed (! grep -rni 'ninja' backend/tests); a BLOCKER is not auto-fixed.

## Handoff Context
- **Key outputs**: (none)
- **Decisions made**: Left the `setup_ninja` alias in test_asset_sync.py rather than break imports in files outside my list.
- **Open questions**: (none)
- **Conventions established**: To make the grep pass, rename `setup_ninja` to `setup_rmm` in test_asset_sync.py, test_rmm_alerts.py and test_rmm_alerts_api.py, then drop the `NINJA` alias from vendorfakes.py. All four files need to be in one plan's write list.; Loosen the grep check to exclude test_integrations.py and test_seed_and_migrations.py, or reword those tests, since they must mention ninjaone to test its removal.; The `.env.example` and old migration mentions of ninja are left alone on purpose.

## Requirements Covered
- REQ-24

### Failed verification output
`! grep -rni 'ninja' backend/tests`
```
0.pyc: binary file matches
grep: backend/tests/__pycache__/test_agreement_billing.cpython-313-pytest-9.2.0.pyc: binary file matches
grep: backend/tests/__pycache__/test_proration.cpython-313-pytest-9.2.0.pyc: binary file matches
grep: backend/tests/__pycache__/test_rmm_alerts.cpython-312-pytest-9.2.0.pyc: binary file matches
grep: backend/tests/__pycache__/test_integrations.cpython-313-pytest-9.2.0.pyc: binary file matches
grep: backend/tests/__pycache__/test_rmm_webhooks.cpython-313-pytest-9.2.0.pyc: binary file matches
grep: backend/tests/__pycache__/vendorfakes.cpython-313.pyc: binary file matches
grep: backend/tests/__pycache__/test_rmm_alerts_api.cpython-312-pytest-9.2.0.pyc: binary file matches
grep: backend/tests/__pycache__/test_assets_api.cpython-313-pytest-9.2.0.pyc: binary file matches
grep: backend/tests/__pycache__/test_integrations.cpython-312-pytest-9.2.0.pyc: binary file matches
grep: backend/tests/__pycache__/vendorfakes.cpython-312.pyc: binary file matches
grep: backend/tests/__pycache__/test_rmm_device_sync.cpython-313-pytest-9.2.0.pyc: binary file matches
grep: backend/tests/__pycache__/test_integration_readiness.cpython-313-pytest-9.2.0.pyc: binary file matches
grep: backend/tests/__pycache__/test_asset_sync.cpython-312-pytest-9.2.0.pyc: binary file matches
grep: backend/tests/__pycache__/test_asset_sync.cpython-313-pytest-9.2.0.pyc: binary file matches
grep: backend/tests/__pycache__/test_vendor_adapters.cpython-313-pytest-9.2.0.pyc: binary file matches

```

## Token Usage
7 requests, 260720 input tokens (110271 cached), 2835 output tokens, $0.4265
