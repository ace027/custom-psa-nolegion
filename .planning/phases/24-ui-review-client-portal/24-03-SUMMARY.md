# Plan 24-03 Summary: Server: client status labels, staff first names, support contact, portal time zone, invoice payments

## Result
**Status**: Complete
**Wave**: 1
**Agent**: engineering-backend-architect
**Completed**: 2026-12-17

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-backend-architect | — | 15 | 1.69 | 16.69 | mandatory |
| engineering-senior-developer | — | 21 | 1.81 | 22.81 | heuristic |
| testing-api-tester | — | 16 | 1.47 | 17.47 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Migration and settings (done)
- [x] Task 2: Portal responses (done)
- [x] Task 3: Spec and docs (done)

## Files Modified
- `backend/alembic/versions/0044_support_contact.py`
- `backend/app/config_services.py`
- `backend/app/models.py`
- `backend/app/portal.py`
- `backend/app/portal_schemas.py`
- `backend/app/routers/portal.py`
- `backend/app/schemas.py`
- `backend/tests/test_config.py`
- `backend/tests/test_portal.py`
- `backend/tests/test_portal_polish.py`
- `backend/tests/test_portal_sso.py`
- `backend/tests/test_seed_and_migrations.py`
- `docs/PORTAL.md`
- `docs/api/openapi.json`

## Verification Results
5/5 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd backend && ruff check app tests && ruff format --check app tests` | 0 | PASS |
| `cd backend && python -m pytest -q tests/test_config.py tests/test_seed_and_migrations.py tests/test_portal.py tests/test_portal_polish.py tests/test_zz_api_contract.py tests/test_dev_portal_link.py` | 0 | PASS |
| `cd backend && python -m pytest -q tests/test_config.py tests/test_seed_and_migrations.py` | 0 | PASS |
| `cd backend && python -m pytest -q tests/test_portal.py tests/test_portal_polish.py` | 0 | PASS |
| `cd backend && python -m pytest -q tests/test_zz_api_contract.py` | 0 | PASS |

## Key Decisions
- A payment counts as listed only when the payment status is "active" and the application is not voided.
- `requested_by` is "First L." using the last word's initial, or the single word when the name has one word.
- The support email validator is the shared `_EMAIL_RE` one, extended to `support_email`.

## Issues Encountered
(none)

## Escalations
(none)

## Handoff Context
- **Key outputs**: backend/alembic/versions/0044_support_contact.py; backend/app/config_services.py; backend/app/models.py; backend/app/portal.py; backend/app/portal_schemas.py; backend/app/routers/portal.py; backend/app/schemas.py; backend/tests/test_config.py; backend/tests/test_portal.py; backend/tests/test_portal_polish.py; backend/tests/test_portal_sso.py; backend/tests/test_seed_and_migrations.py; docs/PORTAL.md; docs/api/openapi.json
- **Decisions made**: A payment counts as listed only when the payment status is "active" and the application is not voided.; `requested_by` is "First L." using the last word's initial, or the single word when the name has one word.; The support email validator is the shared `_EMAIL_RE` one, extended to `support_email`.
- **Open questions**: (none)
- **Conventions established**: `login-options` now returns `sso`, `company_name`, `support_email`, `support_phone` and `link_minutes`; the frontend should drop any `{sso}`-only typing.; `status_name` is the fixed client label on every portal ticket row and detail; the raw `status` key is unchanged.; `PortalMeOut.timezone` is the company IANA zone string.

## Requirements Covered
(none)

## Token Usage
24 requests, 1487648 input tokens (1415900 cached), 14298 output tokens, $0.6055
