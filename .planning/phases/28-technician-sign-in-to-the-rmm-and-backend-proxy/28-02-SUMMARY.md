# Plan 28-02 Summary: Connect-to-RMM consent flow

## Result
**Status**: Complete with Warnings
**Wave**: 2
**Agent**: engineering-security-engineer
**Completed**: 2026-12-19

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-security-engineer | — | 9 | 1.38 | 10.379999999999999 | mandatory |
| engineering-senior-developer | — | 24 | 1.93 | 25.93 | heuristic |
| engineering-backend-architect | — | 17 | 2.24 | 19.240000000000002 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Consent client and routes (done)
- [x] Task 2: Tests and owner docs (done)

## Files Modified
- `backend/app/auth/oidc.py`
- `backend/app/routers/auth.py`
- `backend/tests/test_rmm_connect.py`
- `docs/INTEGRATIONS.md`

## Verification Results
6/6 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_connect.py tests/test_auth.py tests/test_rmm_tokens.py` | 0 | PASS |
| `cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests` | 0 | PASS |
| `grep -q rmmconsent backend/app/auth/oidc.py` | 0 | PASS |
| `grep -q "/rmm/callback" backend/app/routers/auth.py` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_connect.py` | 0 | PASS |
| `grep -q rmm_consent_required docs/INTEGRATIONS.md` | 0 | PASS |

## Key Decisions
- Error bodies follow the existing `HTTPException` style used in `tickets.py`, so the 409 body is `{"detail": {"code": "rmm_not_configured"}}`. 28-03 should use the same shape for `rmm_consent_required`, `rmm_forbidden` and `rmm_unavailable`.

## Issues Encountered
- `docs/api/openapi.json` is now stale (it is on my forbidden list), so `test_committed_spec_is_fresh` fails until it is regenerated.

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | warning | out-of-scope-file | Regenerate docs/api/openapi.json (cd backend && .venv/bin/python -m app.openapi_export) to include /api/v1/auth/rmm/connect, /rmm/callback and /rmm/status. | pending | INVALID: type "out-of-scope-file" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |

- #1 context: Adding the three routes the plan requires makes tests/test_api_v1_and_openapi.py::test_committed_spec_is_fresh fail. That file is forbidden for this plan, so Triad or the orchestrator needs to regenerate and commit it.

## Handoff Context
- **Key outputs**: backend/app/auth/oidc.py; backend/app/routers/auth.py; backend/tests/test_rmm_connect.py; docs/INTEGRATIONS.md
- **Decisions made**: Error bodies follow the existing `HTTPException` style used in `tickets.py`, so the 409 body is `{"detail": {"code": "rmm_not_configured"}}`. 28-03 should use the same shape for `rmm_consent_required`, `rmm_forbidden` and `rmm_unavailable`.
- **Open questions**: (none)
- **Conventions established**: `routers/auth.py` exports `RMM_CONNECT_URL = "/api/v1/auth/rmm/connect"`; 28-03 should use it for `connect_url` in the `rmm_consent_required` response.

## Requirements Covered
- REQ-19

## Token Usage
20 requests, 1231106 input tokens (1158135 cached), 17194 output tokens, $0.9403
