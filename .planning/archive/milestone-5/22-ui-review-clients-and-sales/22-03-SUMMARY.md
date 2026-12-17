# Plan 22-03 Summary: Server: renewal amounts, client archive permission, PO totals and renewal reopen

## Result
**Status**: Complete
**Wave**: 1
**Agent**: engineering-backend-architect
**Completed**: 2026-12-16

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-backend-architect | — | 17 | 1.46 | 18.46 | mandatory |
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
(none)

## Verification Results
5/5 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd backend && ruff check app tests && ruff format --check app tests` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && python -m pytest -q tests/test_crm_api.py tests/test_crm.py tests/test_renewals.py tests/test_organizations.py tests/test_permissions.py tests/test_procurement_api.py tests/test_zz_api_contract.py tests/test_seed_and_migrations.py` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && python -m pytest -q tests/test_crm_api.py tests/test_crm.py` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && python -m pytest -q tests/test_organizations.py tests/test_permissions.py` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && python -m pytest -q tests/test_procurement_api.py tests/test_renewals.py tests/test_zz_api_contract.py` | 0 | PASS |

## Key Decisions
- For a viewer without invoice:read, a withheld renewal still counts in a forecast bucket's count but adds 0 to its money columns, so the opportunity count stays truthful.

## Issues Encountered
(none)

## Escalations
(none)

## Handoff Context
- **Key outputs**: (none)
- **Decisions made**: For a viewer without invoice:read, a withheld renewal still counts in a forecast bucket's count but adds 0 to its money columns, so the opportunity count stays truthful.
- **Open questions**: (none)
- **Conventions established**: OpportunityOut.monthly_cents can now be null; the frontend must show a renewal's amount as withheld (not $0) when it is null.

## Requirements Covered
- Owner decision 1
- Owner decision 4
- Owner decision 5
- Renewals I2
- PO P1

## Token Usage
6 requests, 213015 input tokens (177701 cached), 3935 output tokens, $0.2908
