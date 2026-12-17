# Plan 23-03 Summary: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles

## Result
**Status**: Complete
**Wave**: 1
**Agent**: engineering-backend-architect
**Completed**: 2026-12-17

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-backend-architect | — | 14 | 1.57 | 15.57 | mandatory |
| engineering-senior-developer | — | 20 | 1.7 | 21.7 | heuristic |
| testing-api-tester | — | 18 | 1.47 | 19.47 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Project money and cancel; key permissions; users cost rate (done)
- [x] Task 2: Webhook secret grace and placeholder styles (done)
- [x] Task 3: Me flags, client Hudu articles, spec (done)

## Files Modified
- `backend/app/hudu_articles.py`
- `backend/app/integrations/hudu.py`
- `backend/app/notices.py`
- `backend/app/permissions.py`
- `backend/app/project_schemas.py`
- `backend/app/projects.py`
- `backend/app/routers/auth.py`
- `backend/app/routers/organizations.py`
- `backend/app/routers/users.py`
- `backend/app/schemas.py`
- `backend/app/webhooks.py`
- `backend/tests/test_api_keys.py`
- `backend/tests/test_auth.py`
- `backend/tests/test_hudu_articles.py`
- `backend/tests/test_notices.py`
- `backend/tests/test_permissions.py`
- `backend/tests/test_projects_api.py`
- `backend/tests/test_webhooks_api.py`
- `docs/API_KEYS.md`
- `docs/INTEGRATIONS.md`
- `docs/PERMISSIONS.md`
- `docs/WEBHOOKS.md`
- `docs/api/openapi.json`

## Verification Results
5/5 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd backend && ruff check app tests && ruff format --check app tests` | 0 | PASS |
| `cd backend && python -m pytest -q tests/test_projects_api.py tests/test_permissions.py tests/test_api_keys.py tests/test_webhooks.py tests/test_webhooks_api.py tests/test_notices.py tests/test_auth.py tests/test_hudu_articles.py tests/test_zz_api_contract.py tests/test_seed_and_migrations.py` | 0 | PASS |
| `cd backend && python -m pytest -q tests/test_projects_api.py tests/test_permissions.py tests/test_api_keys.py` | 0 | PASS |
| `cd backend && python -m pytest -q tests/test_webhooks.py tests/test_webhooks_api.py tests/test_notices.py` | 0 | PASS |
| `cd backend && python -m pytest -q tests/test_auth.py tests/test_hudu_articles.py tests/test_zz_api_contract.py` | 0 | PASS |

## Key Decisions
- Money writes were already refused by the existing billing:write check (_require_billing, 403), which is stricter than the plan's invoice:read rule, so I kept it and added no second check.
- Money visibility uses the key-aware _can helper, so an API key only sees money if it effectively holds invoice:read.
- GET /users hides cost_rate_cents from API-key callers as well as from roles without user:manage.
- The org-articles cache key is (-org.id, "org"), which keeps it apart from ticket keys without changing the cache type (commented as a shortcut).
- I added hudu_url to the ticket articles endpoint too, since it shares HuduArticlesOut.
- The new org route uses the path parameter name organization_id, as the plan says, although neighbouring routes use org_id.

## Issues Encountered
- The Postgres cluster was down, so I started it with pg_ctlcluster 16 main start.
- tests/vendorfakes.py is not in my write list, so its fake adapter has no company_articles; the org-endpoint test sets it on the fake instance.
- The ui-debug hook message did not apply, because I changed no frontend files.

## Escalations
(none)

## Handoff Context
- **Key outputs**: backend/app/hudu_articles.py; backend/app/integrations/hudu.py; backend/app/notices.py; backend/app/permissions.py; backend/app/project_schemas.py; backend/app/projects.py; backend/app/routers/auth.py; backend/app/routers/organizations.py; backend/app/routers/users.py; backend/app/schemas.py; backend/app/webhooks.py; backend/tests/test_api_keys.py; backend/tests/test_auth.py; backend/tests/test_hudu_articles.py; backend/tests/test_notices.py; backend/tests/test_permissions.py; backend/tests/test_projects_api.py; backend/tests/test_webhooks_api.py; docs/API_KEYS.md; docs/INTEGRATIONS.md; docs/PERMISSIONS.md; docs/WEBHOOKS.md; docs/api/openapi.json
- **Decisions made**: Money writes were already refused by the existing billing:write check (_require_billing, 403), which is stricter than the plan's invoice:read rule, so I kept it and added no second check.; Money visibility uses the key-aware _can helper, so an API key only sees money if it effectively holds invoice:read.; GET /users hides cost_rate_cents from API-key callers as well as from roles without user:manage.; The org-articles cache key is (-org.id, "org"), which keeps it apart from ticket keys without changing the cache type (commented as a shortcut).; I added hudu_url to the ticket articles endpoint too, since it shares HuduArticlesOut.; The new org route uses the path parameter name organization_id, as the plan says, although neighbouring routes use org_id.
- **Open questions**: (none)
- **Conventions established**: Frontend: BudgetOut money fields, ProjectOut budget_cents and fixed_fee_cents, and GET /users cost_rate_cents can now be null; MeOut has onboarding_enabled and staff_emails_enabled; GET /organizations/{id}/hudu-articles and the hudu_url field are new.; Receivers of webhook signatures must accept any comma-separated v1= value during the 24h window.; Tech users now get 403 when cancelling a project; only admins hold project:cancel.

## Requirements Covered
(none)

## Token Usage
43 requests, 3165213 input tokens (3062830 cached), 23617 output tokens, $1.1047
