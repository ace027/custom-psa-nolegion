# Plan 22-04 Summary: Frontend foundations: types, label maps, PercentInput, page tabs and procurement navigation

## Result
**Status**: Complete
**Wave**: 2
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-16

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 12 | 2.49 | 14.49 | mandatory |
| engineering-senior-developer | — | 15 | 1.63 | 16.63 | heuristic |
| project-manager-senior | — | 13 | 0 | 13 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: API types and label maps (done)
- [x] Task 2: PercentInput and PageHeader tabs (done)
- [x] Task 3: Navigation I1-I3 (done)

## Files Modified
- `frontend/src/pages/OrgOpportunitiesCard.tsx`
- `frontend/src/pages/crm/OpportunityPage.tsx`
- `frontend/src/pages/crm/Pipeline.tsx`

## Verification Results
4/4 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 0 | PASS |
| `cd frontend && npx vitest run` | 0 | PASS |
| `cd frontend && npx vitest run src/components/Kit.test.tsx` | 0 | PASS |
| `cd frontend && npm run typecheck && npx vitest run src/Navigation.test.tsx src/App.test.tsx` | 0 | PASS |

## Key Decisions
- Forecast bucket money fields stay `number`, because 22-03 decided a withheld renewal adds 0 to them.
- `PO_STATUS_LABEL` is now also exported from `api.ts`. The copy in `pages/procurement/PurchaseOrders.tsx` is untouched because that folder is forbidden.
- In `OpportunityPage.tsx`, a null amount gives an empty edit field instead of "\u2014". The field holds an editable string, so a dash would be saved as the amount.

## Issues Encountered
- The `Vendors` page may still render its own old tab nav. The procurement pages are off limits for this plan, so wave 3 should switch them to `PageHeader` `tabs`.
- The files in `.planning/` show as modified in git status. I did not touch them.

## Escalations
(none)

## Handoff Context
- **Key outputs**: frontend/src/pages/OrgOpportunitiesCard.tsx; frontend/src/pages/crm/OpportunityPage.tsx; frontend/src/pages/crm/Pipeline.tsx
- **Decisions made**: Forecast bucket money fields stay `number`, because 22-03 decided a withheld renewal adds 0 to them.; `PO_STATUS_LABEL` is now also exported from `api.ts`. The copy in `pages/procurement/PurchaseOrders.tsx` is untouched because that folder is forbidden.; In `OpportunityPage.tsx`, a null amount gives an empty edit field instead of "\u2014". The field holds an editable string, so a dash would be saved as the amount.
- **Open questions**: (none)
- **Conventions established**: Wave 3 should import the label maps (`LEAD_STATUS_LABEL`, `OPP_KIND_LABEL`, `STAGE_KIND_LABEL`, `QUOTE_STATUS_LABEL`, `SURVEY_STATUS_LABEL`, `PO_STATUS_LABEL`, `CLIENT_STATUS_LABEL`) from `api.ts`.; `PercentInput` takes `value` in basis points and calls `onChange(bp)`. It is also used in `PageHeader`'s sibling kit as `PercentInput` with an optional `readOnly`.; `PageHeader` `tabs` is `{label, to}[]`. A tab matches exactly when another tab lives under its path; otherwise it also matches sub-paths.; Wave 3 pages must show a null `Opportunity.monthly_cents` as withheld, not as $0.

## Requirements Covered
- S1
- S2
- S3
- Navigation I1-I3

## Token Usage
8 requests, 292065 input tokens (256830 cached), 3573 output tokens, $0.1752
