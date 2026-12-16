# Plan 22-03 Summary: Server: renewal amounts, client archive permission, PO totals and renewal reopen

## Result
**Status**: Partial
**Wave**: 1
**Agent**: engineering-backend-architect
**Completed**: 2026-12-16
**Failure Class**: BLOCKER — $ cd backend && ruff check . && ruff format --check . (exit 1)

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-backend-architect | — | 17 | 1.42 | 18.42 | mandatory |
| engineering-senior-developer | — | 20 | 1.63 | 21.63 | heuristic |
| testing-api-tester | — | 16 | 1.47 | 17.47 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Withhold renewal amounts (done)
- [x] Task 2: Admin-only client archive (done)
- [x] Task 3: PO totals, PO client name and renewal reopen (done)

## Files Modified
- `backend/app/crm.py`
- `backend/app/crm_schemas.py`
- `backend/app/permissions.py`
- `backend/app/procurement.py`
- `backend/app/procurement_schemas.py`
- `backend/app/renewals.py`
- `backend/app/routers/crm.py`
- `backend/app/routers/organizations.py`
- `backend/app/routers/procurement.py`
- `backend/tests/test_crm_api.py`
- `backend/tests/test_organizations.py`
- `backend/tests/test_permissions.py`
- `backend/tests/test_procurement_api.py`
- `backend/tests/test_renewals.py`
- `docs/CRM.md`
- `docs/PERMISSIONS.md`
- `docs/PROCUREMENT.md`
- `docs/api/openapi.json`

## Verification Results
4/5 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd backend && ruff check . && ruff format --check .` | 1 | FAIL |
| `service postgresql start >/dev/null 2>&1; cd backend && python -m pytest -q tests/test_crm_api.py tests/test_crm.py tests/test_renewals.py tests/test_organizations.py tests/test_permissions.py tests/test_procurement_api.py tests/test_zz_api_contract.py tests/test_seed_and_migrations.py` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && python -m pytest -q tests/test_crm_api.py tests/test_crm.py` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && python -m pytest -q tests/test_organizations.py tests/test_permissions.py` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && python -m pytest -q tests/test_procurement_api.py tests/test_renewals.py tests/test_zz_api_contract.py` | 0 | PASS |

## Key Decisions
- In the forecast, withheld renewals still count in `count` but add 0 to the money columns, including won this month and won this quarter.

## Issues Encountered
- The plan's lint gate fails on backend/alembic/ (29 lint errors, 29 files to reformat), which I cannot touch. The lint errors match the stashed base f920380; possibly the installed ruff is newer than the one the repo targets.
- BLOCKER: $ cd backend && ruff check . && ruff format --check . (exit 1)

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | warning | quality-gate | The plan's lint gate (`ruff check . && ruff format --check .`) fails only on backend/alembic/, which this plan forbids touching. Someone should either fix the migrations' lint and format in a plan allowed to touch them, or pin or exclude them in the ruff config. | pending | INVALID: type "quality-gate" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |
| 2 | info | auth | org:archive is admin only, as the brief says, so the manager role can no longer archive or restore clients (before, it could through org:write). | pending | INVALID: type "auth" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |
| 3 | blocker | quality | Resolve: $ cd backend && ruff check . && ruff format --check . (exit 1) | rejected | Not a code issue: the plan's verification ran ruff on the whole backend (including old alembic migrations, which CI does not lint). CI runs `ruff check app tests` and `ruff format --check app tests`; both pass. The plan command was corrected (orchestrator, autonomous run). |

- #1 context: The ruff check errors (14 I001, 15 E501) match the stashed tree at f920380, so they were there before. format --check also lists 29 files to reformat, none outside alembic/. The installed ruff is 0.16.9. All files this plan changed pass ruff check and ruff format.
- #2 context: Owner decision 4 says "archiving a client needs an admin". If managers should keep archive, add ORG_ARCHIVE to the manager set in permissions.py and set the matrix test's "admin" need for archive to a set that includes manager.
- #3 context: Verification failed (cd backend && ruff check . && ruff format --check .); a BLOCKER is not auto-fixed.

## Handoff Context
- **Key outputs**: backend/app/crm.py; backend/app/crm_schemas.py; backend/app/permissions.py; backend/app/procurement.py; backend/app/procurement_schemas.py; backend/app/renewals.py; backend/app/routers/crm.py; backend/app/routers/organizations.py; backend/app/routers/procurement.py; backend/tests/test_crm_api.py; backend/tests/test_organizations.py; backend/tests/test_permissions.py; backend/tests/test_procurement_api.py; backend/tests/test_renewals.py; docs/CRM.md; docs/PERMISSIONS.md; docs/PROCUREMENT.md; docs/api/openapi.json
- **Decisions made**: In the forecast, withheld renewals still count in `count` but add 0 to the money columns, including won this month and won this quarter.
- **Open questions**: (none)
- **Conventions established**: Frontend should use 'org:archive' from /auth/me to show or hide client Archive/Restore.

## Requirements Covered
- Owner decision 1
- Owner decision 4
- Owner decision 5
- Renewals I2
- PO P1

### Failed verification output
`cd backend && ruff check . && ruff format --check .`
```
raint("attempts >= 0", name="ck_webhook_deliveries_attempts"),
90 |     )
91 |     op.create_index("ix_webhook_deliveries_due", "webhook_deliveries", ["status", "next_attempt_at"])
   |                                                                                                     ^
92 |
93 |     op.create_table(
   |

E501 Line too long (101 > 100)
  --> alembic/versions/0033_integration_readiness.py:69:101
   |
67 |         op.create_unique_constraint(f"uq_{table}_uuid", table, ["uuid"])
68 |     op.add_column("organizations", sa.Column("rmm_client_id", sa.UUID))
69 |     op.create_unique_constraint("uq_organizations_rmm_client_id", "organizations", ["rmm_client_id"])
   |                                                                                                     ^
70 |
71 |     op.add_column(
   |

E501 Line too long (101 > 100)
  --> alembic/versions/0036_portal_sso_confirm.py:11:101
   |
10 | - portal_login_tokens.bind_entra_oid, bind_entra_tenant_id: nullable; NULL on plain links.
11 | - portal_login_tokens.bind_browser_hash: sha256 of a secret held in an httponly cookie by the browser
   |                                                                                                     ^
12 |   that completed the Microsoft sign-in. The oid is bound only when the link is opened in that same
13 |   browser, so a tenant member cannot get the real contact to link the member's Microsoft account by
   |

Found 29 errors.
[*] 14 fixable with the `--fix` option.

```

## Token Usage
47 requests, 3995200 input tokens (3873896 cached), 23244 output tokens, $1.8461
