# Plan 27-01 Summary: Signed webhook receiver, replay table and secret rotation

## Result
**Status**: Complete
**Wave**: 1
**Agent**: engineering-backend-architect
**Completed**: 2026-12-19

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-backend-architect | — | 18 | 2.14 | 20.14 | mandatory |
| engineering-senior-developer | — | 20 | 1.93 | 21.93 | heuristic |
| testing-api-tester | — | 18 | 2.13 | 20.13 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Replay table (done)
- [x] Task 2: Verification, secret storage and receive (done)
- [x] Task 3: Public route and tests (done)

## Files Modified
- `backend/tests/test_rmm_push.py`
- `backend/tests/test_zz_api_contract.py`

## Verification Results
7/7 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_webhooks.py tests/test_seed_and_migrations.py tests/test_integrations.py tests/test_rmm_push.py tests/test_api_v1_and_openapi.py` | 0 | PASS |
| `cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests` | 0 | PASS |
| `grep -q "0047" backend/tests/test_seed_and_migrations.py` | 0 | PASS |
| `grep -q rmm_webhook_events backend/tests/conftest.py` | 0 | PASS |
| `grep -q "class RmmWebhookEvent" backend/app/models.py` | 0 | PASS |
| `cd backend && .venv/bin/python -c "import app.rmm_webhooks as w; assert callable(w.verify) and callable(w.receive)"` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_webhooks.py tests/test_seed_and_migrations.py` | 0 | PASS |

## Key Decisions
- the receiver is on the API contract test's PUBLIC list because the signature is its authentication

## Issues Encountered
- the work on disk came from an earlier interrupted run; I reviewed and verified it instead of rewriting it

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | info | schema | the planned worker prune of rmm_webhook_events (27-CONTEXT) needs GRANT DELETE ON rmm_webhook_events TO psa_app, which 0047 does not grant because the plan said to copy 0046's grants | pending |  |

- #1 context: plan 27-02 or a later migration has to add this grant before the prune job can work

## Handoff Context
- **Key outputs**: backend/tests/test_rmm_push.py; backend/tests/test_zz_api_contract.py
- **Decisions made**: the receiver is on the API contract test's PUBLIC list because the signature is its authentication
- **Open questions**: (none)
- **Conventions established**: 27-02 replaces rmm_webhooks.handle_event(ctx, integration, event, now) and returns 'ok' or 'ignored'. A VendorError raised there rolls back the event row and returns 503, so the RMM's retry is processed again

## Requirements Covered
- REQ-18

## Token Usage
13 requests, 616245 input tokens (567778 cached), 5545 output tokens, $0.4668
