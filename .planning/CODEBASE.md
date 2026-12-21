# Codebase Map

**Analyzed:** 2026-12-21
**Generated At:** 2026-12-21T12:23:43Z
**Map Schema Version:** 2.0
**Analyzed Commit:** 0a94e0f
**Source File Count:** 560
**Source Fingerprint:** 06695553f1572413
**Scope:** project-root
**Root:** /home/user/custom-psa-nolegion
**Confidence:** MEDIUM

```yaml
map_schema_version: "2.0"
generated_at: "2026-12-21T12:23:43Z"
analyzed_commit: "0a94e0f"
source_file_count: 560
source_fingerprint: "06695553f1572413"
source_fingerprint_kind: content
scope: project-root
```

## Architecture Overview
- Monorepo: FastAPI backend (`backend/app/main.py`), React/Vite frontend (`frontend/src/`), PostgreSQL, Docker Compose, Caddy (`deploy/Caddyfile`).
- Backend: 34 router modules in `backend/app/routers/`, all mounted under `/api/v1` (not `/api`) in `main.py`. OpenAPI docs at `/api/v1/docs`.
- Layering: routers -> `backend/app/services.py` (rules, audit row in same transaction) -> `backend/app/repositories.py` (queries filtered by `Scope` in `backend/app/scope.py`).
- Security: Entra OIDC sessions; permission dependency per route (`backend/app/permissions.py`, default deny); PostgreSQL RLS as backstop; `psa_app` role is non-BYPASSRLS.
- Middleware (`main.py`): unsafe methods need `X-Requested-With: psa` unless a `Bearer psa_` key; responses set `Cache-Control: no-store`.
- Frontend: `main.tsx` wraps QueryClient, Toast, BrowserRouter; `App.tsx` routes the public `/csat`, client portal `/portal*`, and staff app; `can(me, perm)` gates routes (`auth.tsx`).
- Worker (`python -m app.worker`) handles Graph mail and reminders. Caddy serves static files and proxies `/api/*` to the API.

## Language Distribution
| Extension | File Count | % of Codebase |
|-----------|------------|---------------|
| .py | 315 | 56% |
| .tsx | 202 | 36% |
| .ts | 42 | 8% |

## Detected Stack
| Layer | Technology | Evidence |
|-------|------------|----------|
| Language | Python | 315 .py files |
| Framework | fastapi | import or requirement |
| Testing | pytest | test_*.py / pytest reference |

## Conventions Detected
- **File naming**: snake_case
- **Module structure**: Monorepo
- **Config location**: .env files, *.config files
- **Test approach**: separate test directories (202 test files)
- **Import style**: relative
- **Linting/formatting**: none detected

## Entry Points
| Type | Path | Evidence |
|------|------|----------|
| Python | `backend/app/main.py` | main.py |

## Functionality Inventory
| Feature | Entry | Key files |
|---|---|---|
| Auth / sessions (Entra OIDC, dev login) | routers/auth.py | backend/app/main.py, docs/ENTRA_SETUP.md |
| Orgs, sites, contacts | routers/organizations.py | backend/app/services.py, backend/app/repositories.py |
| Users and roles | routers/users.py | backend/app/permissions.py |
| Ticketing, SLA, notes, time | routers/tickets.py, ticket_config.py, ticket_links.py | frontend/src/pages/TicketDetail.tsx, docs/TICKETS_PLAN.md |
| Billing, invoices, credit memos, late fees, payments | routers/billing.py, invoices.py, credit_memos.py, late_fees.py, payments.py | backend/app/billing.py, backend/app/models.py, docs/BILLING.md, frontend/src/pages/billing/ |
| Notices and reminders (Graph mail) | routers/notices.py | backend/app/notices.py, docs/MAIL_SETUP.md |
| Quoting and surveys | routers/quotes.py | frontend/src/pages/quotes/, docs/QUOTING.md |
| Integrations and assets | routers/integrations.py, assets.py | docs/INTEGRATIONS.md |
| Timesheets and expenses | routers/timekeeping.py, expenses.py | frontend/src/pages/Timesheet.tsx, Expenses.tsx, TimerBar.tsx |
| Client portal | routers/portal.py | frontend/src/portal/, docs/PORTAL.md |
| CSAT | routers/csat.py | frontend/src/portal/CsatPage.tsx |
| Reports, audit, search, holidays | routers/reports.py, search.py, holidays.py | frontend/src/pages/Audit.tsx, Search.tsx |
| Projects, CRM, procurement, scheduling, on-call, automation, API keys, webhooks | routers/projects.py, crm.py, procurement.py, scheduling.py, oncall.py, automation.py, api_keys.py, webhooks.py | frontend/src/pages/crm/, procurement/, ProjectDetail.tsx (not in the computed table) |

## Module Ownership
| Module | Responsibility | Suggested agent |
|---|---|---|
| backend/app/billing.py, schemas.py money paths | Billing math, invoices, payments | engineering-senior-developer (main model only, per CLAUDE.md) |
| backend/app/services.py, repositories.py, scope.py, permissions.py | Business rules, scoping, RBAC | engineering-backend-architect |
| backend/alembic/versions/ | 44 revisions, 0001 to 0044 | engineering-backend-architect (main model for schema decisions) |
| backend/app/notices.py, worker | Mail, Graph, reminders | engineering-backend-architect |
| backend/app/auth/, main.py middleware | Sessions, CSRF, OIDC | engineering-security-engineer (main model only) |
| backend/tests/ | Pytest suite | testing-api-tester |
| frontend/src/api.ts, ui.tsx, auth.tsx, money.ts | Shared client code (high fan-in) | engineering-frontend-developer |
| frontend/src/pages/quotes/, TicketDetail.tsx, TicketTable.tsx, TimerBar.tsx | UI with weak or no tests | engineering-frontend-developer |
| deploy/, docker-compose.yml, .github/workflows/ci.yml | Compose, Caddy, backup/restore, CI | engineering-infrastructure-devops |
| docs/*.md | Plans and setup guides | product-technical-writer |

## Risk Areas
- Untested per computed map: frontend/src/pages/quotes/QuotesList.tsx (CRITICAL), frontend/src/clientScope.ts (CRITICAL). No test file names them.
- Correction: the map's "CRITICAL untested" for PageHeader.tsx, DataTable.tsx, StatusBadge.tsx, ConfirmInline.tsx is a name-matching false positive. They are imported by frontend/src/components/Kit.test.tsx and BillingKit.test.tsx. Their risk is fan-in, not absent tests.
- Untested per computed map (HIGH): TicketDetail.tsx, TicketTable.tsx, TimerBar.tsx, lookups.ts.
- High fan-in (computed): api.ts 109, ui.tsx 103, auth.tsx 55, PageHeader.tsx 54, States.tsx 47.
- Largest files (computed): schemas.py 2120, models.py 2089, api.ts 1761, billing.py 1486, notices.py 905 lines.
- Git hotspots: no data (skipped in the computed run). TODO/FIXME density: 0.
- Migrations are applied in production, so editing an existing revision breaks deployed databases; schema changes need a new revision.
- `FORCE RLS`: pg_dump as a non-BYPASSRLS role fails; do not use `--enable-row-security`.
- The test suite drops and recreates `public` on `psa_test`; never point it at real data.
- `CREDENTIALS_KEY` defaults to empty in docker-compose.yml, so vendor credentials cannot be saved until it is set.
- Billing Playwright spec finalizes the current month's run; it needs a freshly seeded DB on rerun.
- Dev login is gated by `DEV_LOGIN_ENABLED` and refused when `ENVIRONMENT=production`.
- The API Surface table (690 routes) is unreliable: it lists non-route strings from backend/app/onboarding.py (e.g. `requiredResourceAccess`, `signInAudience`, `web`) and duplicates. Treat route counts as unverified.
- The "no package manifest" note in the computed Dependency Risk section is wrong; backend/pyproject.toml and frontend/package.json exist.
- No frontend linter; CI runs ruff for the backend only.

## Technical Debt Signals
**TODO/FIXME/HACK/XXX density**: 0 per source file — LOW

_None detected_

### Complexity (largest files)
| File | Lines | Level |
|------|-------|-------|
| `backend/app/models.py` | 2180 | HIGH |
| `backend/app/schemas.py` | 2121 | HIGH |
| `frontend/src/api.ts` | 1785 | HIGH |
| `backend/app/billing.py` | 1486 | HIGH |
| `backend/app/notices.py` | 905 | HIGH |

### Git Hotspots (90 days)
_Skipped: fewer than 10 commits in 90 days, or not a git repository._

### Hygiene
_None detected_

## Dependency Risk
No package manifest detected (package.json, requirements.txt, Gemfile, Cargo.toml, go.mod). Dependency risk analysis requires a recognized package ecosystem.

## Agent Guidance
- Every route uses `ctx: Ctx = require(P.SOME_PERMISSION)`; add permissions in backend/app/permissions.py.
- Every write goes through services.py with `audit.record(...)`; client-owned queries go through repositories.py with a `Scope`.
- A new client-owned table needs `organization_id`, an RLS policy, and an isolation test.
- Backend tests: backend/tests/ (pytest, real PostgreSQL, never SQLite). test_zz_api_contract.py checks every route has summary, tag, permission and a test call.
- Frontend unit tests: `frontend/src/**/*.test.tsx` (vitest), e2e in frontend/e2e (Playwright).
- Do not touch applied Alembic revisions or RLS policies without an owner decision. Money, auth, quoting rules and security review stay with the main model (CLAUDE.md).
- Secret-exposure warnings in the computed map are literal-match hits (test and config files); values were not read and must not be quoted.

## Dependency Graph
**Files analyzed**: 560 | **Internal edges**: 1145 | **External deps**: 73

### Fan-out (most imports)
| File | Imports |
|------|---------|
| `frontend/src/App.tsx` | 82 |
| `frontend/src/pages/OrganizationDetail.tsx` | 19 |
| `frontend/src/pages/billing/Invoices.tsx` | 18 |
| `frontend/src/pages/procurement/Inventory.tsx` | 17 |
| `frontend/src/pages/ProjectDetail.tsx` | 16 |

### Fan-in (most imported)
| File | Imported by |
|------|-------------|
| `frontend/src/api.ts` | 118 |
| `frontend/src/ui.tsx` | 113 |
| `frontend/src/auth.tsx` | 60 |
| `frontend/src/components/PageHeader.tsx` | 60 |
| `frontend/src/components/States.tsx` | 52 |

### Key Dependency Chains
- frontend/src/App.tsx → frontend/src/api.ts → frontend/src/auth.tsx
- frontend/src/pages/OrganizationDetail.tsx → frontend/src/api.ts → frontend/src/auth.tsx
- frontend/src/pages/billing/Invoices.tsx → frontend/src/api.ts → frontend/src/auth.tsx

## Test Coverage Map
**Test convention**: tests/ or test/ directory
**Coverage**: 10% of sampled source files have a matching test — LOW
**Source**: file-name matching (no coverage report read)

### Critical Untested Files
| File | Lines | Fan-in | Risk Score | Risk Level |
|------|-------|--------|------------|------------|
| `frontend/src/components/PageHeader.tsx` | 73 | 60 | 600.7 | CRITICAL |
| `frontend/src/components/StatusBadge.tsx` | 66 | 41 | 410.7 | CRITICAL |
| `frontend/src/components/DataTable.tsx` | 127 | 37 | 371.3 | CRITICAL |
| `frontend/src/components/ConfirmInline.tsx` | 64 | 31 | 310.6 | CRITICAL |
| `frontend/src/clientScope.ts` | 48 | 23 | 230.5 | CRITICAL |

## API Surface
**Framework**: fastapi | **Routes detected**: 712 | **Resources**: 99

| Method | Path | File |
|--------|------|------|
| GET | `requiredResourceAccess` | `backend/app/onboarding.py` |
| GET | `signInAudience` | `backend/app/onboarding.py` |
| GET | `web` | `backend/app/onboarding.py` |
| GET | `web` | `backend/app/onboarding.py` |
| POST | `/{key_id}/revoke` | `backend/app/routers/api_keys.py` |
| POST | `/{key_id}/revoke` | `backend/app/routers/api_keys.py` |
| GET | `/organizations/{org_id}/assets` | `backend/app/routers/assets.py` |
| GET | `/assets/{asset_id}` | `backend/app/routers/assets.py` |
| PUT | `/assets/{asset_id}/overrides/{field}` | `backend/app/routers/assets.py` |
| DELETE | `/assets/{asset_id}/overrides/{field}` | `backend/app/routers/assets.py` |
| PUT | `/organizations/{org_id}/assets-sharing` | `backend/app/routers/assets.py` |
| GET | `/reports/warranty` | `backend/app/routers/assets.py` |
| GET | `/reports/warranty.csv` | `backend/app/routers/assets.py` |
| GET | `/organizations/{org_id}/assets` | `backend/app/routers/assets.py` |
| GET | `/assets/{asset_id}` | `backend/app/routers/assets.py` |
| PUT | `/assets/{asset_id}/overrides/{field}` | `backend/app/routers/assets.py` |
| DELETE | `/assets/{asset_id}/overrides/{field}` | `backend/app/routers/assets.py` |
| PUT | `/organizations/{org_id}/assets-sharing` | `backend/app/routers/assets.py` |
| GET | `/reports/warranty` | `backend/app/routers/assets.py` |
| GET | `/reports/warranty.csv` | `backend/app/routers/assets.py` |
| GET | `/rules` | `backend/app/routers/automation.py` |
| POST | `/rules` | `backend/app/routers/automation.py` |
| POST | `/rules/test` | `backend/app/routers/automation.py` |
| PATCH | `/rules/{rule_id}` | `backend/app/routers/automation.py` |
| POST | `/rules/{rule_id}/archive` | `backend/app/routers/automation.py` |
| GET | `/rules/{rule_id}/runs` | `backend/app/routers/automation.py` |
| GET | `/rules` | `backend/app/routers/automation.py` |
| POST | `/rules` | `backend/app/routers/automation.py` |
| POST | `/rules/test` | `backend/app/routers/automation.py` |
| PATCH | `/rules/{rule_id}` | `backend/app/routers/automation.py` |
| POST | `/rules/{rule_id}/archive` | `backend/app/routers/automation.py` |
| GET | `/rules/{rule_id}/runs` | `backend/app/routers/automation.py` |
| GET | `/billing/work-types` | `backend/app/routers/billing.py` |
| PATCH | `/billing/work-types/{work_type_id}` | `backend/app/routers/billing.py` |
| GET | `/organizations/{org_id}/billing` | `backend/app/routers/billing.py` |
| PATCH | `/organizations/{org_id}/billing` | `backend/app/routers/billing.py` |
| PUT | `/organizations/{org_id}/billing/rates/{work_type_id}` | `backend/app/routers/billing.py` |
| DELETE | `/organizations/{org_id}/billing/rates/{work_type_id}` | `backend/app/routers/billing.py` |
| GET | `/products` | `backend/app/routers/billing.py` |
| POST | `/products` | `backend/app/routers/billing.py` |

## Config & Environment
**Config files**: 10 detected | **Env variables**: 36 referenced | **Sensitive vars**: 7

### Config Files
| File |
|------|
| `.env.example` |
| `.github/workflows/ci.yml` |
| `.github/workflows/deploy-dev.yml` |
| `backend/.env.example` |
| `backend/Dockerfile` |
| `docker-compose.yml` |
| `frontend/Dockerfile` |
| `frontend/playwright.config.ts` |
| `frontend/tsconfig.json` |
| `frontend/vite.config.ts` |

### Environment Variables
| Variable | Source | Sensitive |
|----------|--------|-----------|
| APP_DB_PASSWORD | `.env.example` | yes |
| AUTOMATION_RUNS_RETENTION_DAYS | `backend/app/worker.py` | no |
| BOOTSTRAP_ADMIN_EMAIL | `backend/app/bootstrap_admin.py` | no |
| CHROMIUM_PATH | `frontend/playwright.config.ts` | no |
| CREDENTIALS_KEY | `backend/tests/conftest.py` | yes |
| DATABASE_URL | `backend/tests/conftest.py` | no |
| DEV_LOGIN_ENABLED | `backend/tests/conftest.py` | no |
| E2E_API_PORT | `frontend/vite.config.ts` | no |
| E2E_BACKEND_DIR | `frontend/e2e/ui-review.spec.ts` | no |
| E2E_BASE_URL | `frontend/playwright.config.ts` | no |
| E2E_DATABASE_URL | `frontend/e2e/ui-review.spec.ts` | no |
| E2E_MIGRATION_DATABASE_URL | `frontend/e2e/ui-review.spec.ts` | no |
| ENTRA_CLIENT_ID | `backend/tests/conftest.py` | no |
| ENTRA_CLIENT_SECRET | `backend/tests/conftest.py` | yes |
| ENTRA_TENANT_ID | `backend/tests/conftest.py` | no |
| ENVIRONMENT | `backend/tests/conftest.py` | no |
| FAKE_GRAPH_HOST | `backend/dev/fake_graph.py` | no |
| GRAPH_CLIENT_ID | `.env.example` | no |
| GRAPH_CLIENT_SECRET | `.env.example` | yes |
| GRAPH_TENANT_ID | `.env.example` | no |
| IDENTITY_ENDPOINT | `backend/app/keyvault.py` | no |
| IDENTITY_HEADER | `backend/app/keyvault.py` | no |
| MAIL_MAILBOX | `.env.example` | no |
| MIGRATION_DATABASE_URL | `backend/app/dev_portal_link.py` | no |
| OWNER_DB_PASSWORD | `.env.example` | yes |
| PATH | `backend/tests/test_backup_restore.py` | no |
| PORTAL_ENTRA_CLIENT_ID | `.env.example` | no |
| PORTAL_ENTRA_CLIENT_SECRET | `.env.example` | yes |
| PSA_TEST_DB_HOST | `backend/tests/conftest.py` | no |
| PSA_TEST_DB_NAME | `backend/tests/conftest.py` | no |
| PSA_TEST_DB_PORT | `backend/tests/conftest.py` | no |
| PUBLIC_URL | `.env.example` | no |
| SESSION_SECRET | `backend/tests/conftest.py` | yes |
| SITE_ADDRESS | `.env.example` | no |
| UI_REVIEW_GROUP | `frontend/e2e/ui-review.spec.ts` | no |
| WEBHOOK_DELIVERIES_RETENTION_DAYS | `backend/app/worker.py` | no |

### Secret Exposure Warnings
- MEDIUM: backend/tests/test_keyvault.py has a long literal assigned to a key/secret/token name (value not shown)
- MEDIUM: backend/tests/test_onboarding.py has a long literal assigned to a key/secret/token name (value not shown)
- MEDIUM: backend/tests/test_onboarding_auth.py has a long literal assigned to a key/secret/token name (value not shown)
- MEDIUM: backend/tests/test_rmm_webhooks.py has a long literal assigned to a key/secret/token name (value not shown)
- MEDIUM: frontend/src/ApiKeys.test.tsx has a long literal assigned to a key/secret/token name (value not shown)
- MEDIUM: frontend/src/Webhooks.test.tsx has a long literal assigned to a key/secret/token name (value not shown)
- MEDIUM: frontend/src/pages/RemindersCard.tsx has a long literal assigned to a key/secret/token name (value not shown)

## Setup / Runbook
- Backend (backend/pyproject.toml, Python >=3.11, CI uses 3.12): `cd backend && python -m venv .venv && . .venv/bin/activate && pip install -e ".[dev]"`
- DB and API: `alembic upgrade head && python -m app.seed`; `uvicorn app.main:app --reload` (port 8000).
- Backend checks (CI): `ruff check app tests`, `ruff format --check app tests`, `pytest -q` (needs local PostgreSQL 16, `psa_test`), `pip-audit`.
- Frontend (frontend/package.json; Node version in engines and frontend/.nvmrc): `cd frontend && npm ci && npm run dev` (port 5173).
- Frontend checks (CI): `npm run typecheck`, `npm test` (vitest), `npm run build`, `npm audit --omit=dev`. E2E: `npx playwright test`.
- Compose: `cp .env.example .env` then `docker compose up -d --build`. Keep values in `.env`; do not paste them.

## Pattern Library
1. Permission-guarded route: `backend/app/routers/billing.py` uses `require(P.*)`, mounted in `backend/app/main.py`.
2. Audited write: `backend/app/services.py` `create_organization` flushes, then `audit.record(...)`.
3. Scoped query: `backend/app/repositories.py` `list_organizations` uses `scope.apply(...)`; `backend/app/scope.py` defines `Scope`.
4. Integrity to 409: `backend/app/services.py` `_flush` maps `IntegrityError` to `Conflict`; `main.py` maps it to HTTP 409.
5. Role-gated frontend: `frontend/src/App.tsx` and `frontend/src/auth.tsx` `can(me, "perm")`.
6. Client API wrapper: `frontend/src/api.ts` `api()` prefixes `/api/v1` and sends `X-Requested-With: psa` on every request.

## Monorepo Structure
| Package | Path |
|---------|------|
| backend | `backend` |
| frontend | `frontend` |

## Directory Mappings
| Category | Primary Location | Priority | Pattern |
|----------|------------------|----------|---------|
| tests | `backend/tests` | explicit | `backend/tests/**` |
| routes | `docs/api` | explicit | `docs/api/**` |
| components | `frontend/src/components` | explicit | `frontend/src/components/**` |
| pages | `backend/app` | explicit | `backend/app/**` |
| assets | `frontend/public` | inferred | `frontend/public/**` |
| scripts | `scripts` | inferred | `scripts/**` |
| docs | `docs` | inferred | `docs/**` |

### Path Enforcement Rules
Strictness: warn (writes outside a category's location are reported, not blocked).

## Retrieval Artifacts
- Chunk index: `.planning/codebase/index.jsonl`
- Symbols: `.planning/codebase/symbols.json`
- Search guide: `.planning/codebase/search.md`
