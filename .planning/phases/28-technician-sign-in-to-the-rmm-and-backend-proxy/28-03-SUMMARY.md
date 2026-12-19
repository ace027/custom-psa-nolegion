# Plan 28-03 Summary: Permission-gated RMM proxy

## Result
**Status**: Complete
**Wave**: 3
**Agent**: engineering-backend-architect
**Completed**: 2026-12-19

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-backend-architect | — | 17 | 2.24 | 19.240000000000002 | mandatory |
| engineering-senior-developer | — | 23 | 1.93 | 24.93 | heuristic |
| testing-api-tester | — | 15 | 2.13 | 17.13 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Client call and router (done)
- [x] Task 2: Tests and spec (done)

## Files Modified
- `backend/app/integrations/custom_rmm.py`
- `backend/app/main.py`
- `backend/app/routers/rmm.py`
- `backend/tests/test_rmm_proxy.py`
- `backend/tests/test_zz_api_contract.py`
- `docs/api/openapi.json`

## Verification Results
4/4 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_proxy.py tests/test_rmm_tokens.py tests/test_rmm_connect.py tests/test_zz_api_contract.py tests/test_api_v1_and_openapi.py tests/test_custom_rmm_adapter.py` | 0 | PASS |
| `cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests` | 0 | PASS |
| `cd backend && .venv/bin/python -c "from app.routers import rmm; assert len(rmm.ROUTES) >= 27"` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_proxy.py tests/test_zz_api_contract.py tests/test_api_v1_and_openapi.py` | 0 | PASS |

## Key Decisions
- All four proxy handlers depend on `require(P.RMM_VIEW)`, which satisfies the contract test's permission marker and refuses API keys through `KEY_FORBIDDEN`. The route's own permission (act or admin) is then checked with `has_permission`. A denial writes an `auth.denied` audit row and returns 403.
- The rule "403 on a denied route" comes after the 404 path checks, so a route outside the allowlist is 404 for every role.
- The handler commits after every `access_token` call, including when `RmmConsentRequired` is raised, so the deleted stale row and any rotated refresh token are saved. It also releases the row lock before the RMM call.
- The `rmm.proxy` audit row is written for act and admin calls once the RMM call is made, with `status` null on a network error. Bodies and tokens are never logged.
- A second 401 returns 409 `rmm_consent_required` but keeps the stored row; reconnecting overwrites it.
- A POST or PUT with a non-JSON content type, or with a body and no content type, gets 415. An empty POST with no content type is allowed.
- A path whose raw URL contains `%` is 404 and never decoded.
- Error bodies follow the 28-02 shape, `{"detail": {"code": ...}}`. For `rmm_forbidden` the detail also carries the RMM body under `rmm`.
- The RMM client comes from `registry.build_adapter`, so an RMM integration without credentials returns 502 `rmm_unavailable`.

## Issues Encountered
- The test client normalizes `..` away, so the dot and empty-segment cases are tested by calling the validator directly. The `%2e%2e` and `%2F` cases are tested through HTTP.

## Escalations
(none)

## Handoff Context
- **Key outputs**: backend/app/integrations/custom_rmm.py; backend/app/main.py; backend/app/routers/rmm.py; backend/tests/test_rmm_proxy.py; backend/tests/test_zz_api_contract.py; docs/api/openapi.json
- **Decisions made**: All four proxy handlers depend on `require(P.RMM_VIEW)`, which satisfies the contract test's permission marker and refuses API keys through `KEY_FORBIDDEN`. The route's own permission (act or admin) is then checked with `has_permission`. A denial writes an `auth.denied` audit row and returns 403.; The rule "403 on a denied route" comes after the 404 path checks, so a route outside the allowlist is 404 for every role.; The handler commits after every `access_token` call, including when `RmmConsentRequired` is raised, so the deleted stale row and any rotated refresh token are saved. It also releases the row lock before the RMM call.; The `rmm.proxy` audit row is written for act and admin calls once the RMM call is made, with `status` null on a network error. Bodies and tokens are never logged.; A second 401 returns 409 `rmm_consent_required` but keeps the stored row; reconnecting overwrites it.; A POST or PUT with a non-JSON content type, or with a body and no content type, gets 415. An empty POST with no content type is allowed.; A path whose raw URL contains `%` is 404 and never decoded.; Error bodies follow the 28-02 shape, `{"detail": {"code": ...}}`. For `rmm_forbidden` the detail also carries the RMM body under `rmm`.; The RMM client comes from `registry.build_adapter`, so an RMM integration without credentials returns 502 `rmm_unavailable`.
- **Open questions**: (none)
- **Conventions established**: The 28-03 proxy lives in `backend/app/routers/rmm.py`. Phases 29-32 add routes by appending to `ROUTES` as `(method, compiled pattern, permission)`.; Error codes the frontend should handle: `rmm_consent_required` (carries `connect_url`), `rmm_forbidden` (carries `rmm`), `rmm_unavailable` and `rmm_not_configured`.

## Requirements Covered
- REQ-19

## Token Usage
16 requests, 958332 input tokens (883054 cached), 18298 output tokens, $0.5478
