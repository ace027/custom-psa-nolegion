# Plan 22-02 Summary: Clients and sales findings and proposals

## Result
**Status**: Complete with Warnings
**Wave**: 2
**Agent**: design-ui-designer
**Completed**: 2026-12-16

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| design-ui-designer | — | 9 | 2.4 | 11.4 | mandatory |
| engineering-senior-developer | — | 19 | 1.63 | 20.63 | heuristic |
| testing-qa-verification-specialist | — | 13 | 1.64 | 14.64 | heuristic |

- **Task type detected**: design
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Per-page findings (done)
- [x] Task 2: Out of scope and conventions (done)

## Files Modified
- `.planning/designs/ui-review/22-clients-sales.md`
- `.planning/designs/ui-review/README.md`

## Verification Results
3/3 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `test -f .planning/designs/ui-review/22-clients-sales.md` | 0 | PASS |
| `test $(grep -c '_To be agreed with the owner._' .planning/designs/ui-review/22-clients-sales.md) -ge 12` | 0 | PASS |
| `grep -q '^## Out of scope' .planning/designs/ui-review/22-clients-sales.md` | 0 | PASS |

## Key Decisions
- The renewal amounts item is based on the code: the Renewals table shows no money, but `backend/app/renewals.py` copies the agreement's monthly amount into the renewal opportunity. `crm:read` is held by every staff role, so that amount reaches Pipeline, the client page, opportunity detail and Forecast.

## Issues Encountered
- `.planning/memory/PREFERENCES.md` and `frontend/e2e/ui-review-groups.ts` already showed as modified in git before this plan started; I did not touch them.

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | warning | permission | Should renewal opportunities show the agreement's monthly amount to CRM roles without invoice:read, and should techs (org:write) be able to edit and archive clients? | pending | INVALID: type "permission" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |

- #1 context: These are Out of scope items 1 and 4 in 22-clients-sales.md. Phase 21 withheld agreement prices from roles without invoice:read, but renewal opportunities copy the price into CRM, which every staff role can read. Both need the owner, and any fix is an API or permission change for the main model.

## Handoff Context
- **Key outputs**: .planning/designs/ui-review/22-clients-sales.md; .planning/designs/ui-review/README.md
- **Decisions made**: The renewal amounts item is based on the code: the Renewals table shows no money, but `backend/app/renewals.py` copies the agreement's monthly amount into the renewal opportunity. `crm:read` is held by every staff role, so that amount reaches Pipeline, the client page, opportunity detail and Forecast.
- **Open questions**: (none)
- **Conventions established**: The owner session agrees S1-S3 first, then the pages; build plans come from the Agreed lines.

## Requirements Covered
- R22-2

## Token Usage
35 requests, 3956778 input tokens (3775310 cached), 34617 output tokens, $2.3547
