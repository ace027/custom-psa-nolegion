# Plan 31-01 Summary: Shell and key proxy routes, recording pass-through, ws_base and CSP

## Result
**Status**: Complete with Warnings
**Wave**: 1
**Agent**: engineering-security-engineer
**Completed**: 2026-12-19

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-security-engineer | — | 9 | 1.43 | 10.43 | mandatory |
| engineering-senior-developer | — | 22 | 2.04 | 24.04 | heuristic |
| engineering-backend-architect | — | 20 | 2.28 | 22.28 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Proxy routes and recording pass-through (done)
- [x] Task 2: ws_base, CSP and owner docs (done)

## Files Modified
- `backend/app/integrations/custom_rmm.py`
- `backend/app/routers/auth.py`
- `backend/app/routers/rmm.py`
- `backend/tests/test_rmm_connect.py`
- `backend/tests/test_rmm_proxy.py`
- `deploy/Caddyfile`
- `docker-compose.yml`
- `docs/INTEGRATIONS.md`
- `docs/api/openapi.json`
- `docs/dev-server.md`

## Verification Results
5/5 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_proxy.py tests/test_rmm_connect.py tests/test_api_v1_and_openapi.py tests/test_zz_api_contract.py` | 0 | PASS |
| `cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_proxy.py` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_connect.py tests/test_api_v1_and_openapi.py` | 0 | PASS |
| `grep -q RMM_WS_ORIGIN deploy/Caddyfile && grep -q RMM_WS_ORIGIN docker-compose.yml` | 0 | PASS |

## Key Decisions
- the 50 MiB cap applies to every proxied answer, not only recordings (one code path; it also bounds rmm_runs calls, which already map VendorError to 502)

## Issues Encountered
- test_portal_sso.py:582 expects the OAuth clients to be only {'entra_staff'} but finds 'rmmconsent' as well. The mismatch comes from the Phase 28 rmmconsent registration. Phase 31 touched neither that test nor oidc, so it is outside this plan's files

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | info | out-of-scope-file | Add `# RMM_WS_ORIGIN=wss://rmm.example.com:8443` to .env.example next to RMM_CA_FILE | pending | INVALID: type "out-of-scope-file" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |
| 2 | warning | quality-gate | Fix or update tests/test_portal_sso.py::test_portal_client_is_registered_only_when_configured | pending | INVALID: type "quality-gate" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |

- #1 context: The deployment template does not list the new variable. Without it, owners who copy .env.example get a shell that cannot connect until they read docs/INTEGRATIONS.md.
- #2 context: The full suite fails here: the expected set {'entra_staff'} does not include the 'rmmconsent' OAuth client registered since Phase 28. Phase 31 does not touch this code, so the test or the oidc registration needs an owner decision.

## Handoff Context
- **Key outputs**: backend/app/integrations/custom_rmm.py; backend/app/routers/auth.py; backend/app/routers/rmm.py; backend/tests/test_rmm_connect.py; backend/tests/test_rmm_proxy.py; deploy/Caddyfile; docker-compose.yml; docs/INTEGRATIONS.md; docs/api/openapi.json; docs/dev-server.md
- **Decisions made**: the 50 MiB cap applies to every proxied answer, not only recordings (one code path; it also bounds rmm_runs calls, which already map VendorError to 502)
- **Open questions**: (none)
- **Conventions established**: GET /api/v1/auth/rmm/status -> {connected, configured, connect_url, ws_base: string|null}; the terminal connects to ws_base + ws_url from the open answer

## Requirements Covered
- REQ-22

## Token Usage
24 requests, 1585140 input tokens (1419687 cached), 17412 output tokens, $1.4594
