# Plan 28-01 Summary: Permissions, encrypted token store and token service

## Result
**Status**: Complete
**Wave**: 1
**Agent**: engineering-security-engineer
**Completed**: 2026-12-19

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-security-engineer | — | 8 | 1.17 | 9.17 | mandatory |
| engineering-senior-developer | — | 20 | 1.93 | 21.93 | heuristic |
| engineering-backend-architect | — | 18 | 2.24 | 20.240000000000002 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Permissions and token table (done)
- [x] Task 2: Token service (done)
- [x] Task 3: Clear hooks and tests (done)

## Files Modified
- `backend/app/rmm_webhooks.py`

## Verification Results
7/7 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_tokens.py tests/test_permissions.py tests/test_seed_and_migrations.py tests/test_auth.py tests/test_users.py` | 0 | PASS |
| `cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests` | 0 | PASS |
| `grep -q "rmm:act" backend/app/permissions.py` | 0 | PASS |
| `grep -q "0048" backend/tests/test_seed_and_migrations.py` | 0 | PASS |
| `grep -q user_rmm_tokens backend/app/rekey.py` | 0 | PASS |
| `cd backend && .venv/bin/python -c "import app.rmm_tokens as t; assert t.RmmConsentRequired and callable(t.access_token)"` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_tokens.py tests/test_permissions.py tests/test_seed_and_migrations.py` | 0 | PASS |

## Key Decisions
- The Entra refresh client uses httpx's default trust store with no extra RMM CA, the same as RmmClient's Entra login client

## Issues Encountered
- Only the ruff E501 in app/rmm_webhooks.py, now fixed

## Escalations
(none)

## Handoff Context
- **Key outputs**: backend/app/rmm_webhooks.py
- **Decisions made**: The Entra refresh client uses httpx's default trust store with no extra RMM CA, the same as RmmClient's Entra login client
- **Open questions**: (none)
- **Conventions established**: rmm_tokens functions do not commit; the caller owns the transaction, so a delete before RmmConsentRequired or a rotated refresh token is only saved when the caller commits. 28-02 and 28-03 must commit even when RmmConsentRequired is raised, or the stale row survives

## Requirements Covered
- REQ-19

## Token Usage
9 requests, 374537 input tokens (333256 cached), 4489 output tokens, $0.3628
