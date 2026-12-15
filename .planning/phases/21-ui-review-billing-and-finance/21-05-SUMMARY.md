# Plan 21-05 Summary: Agreements, products and rates

## Result
**Status**: Partial
**Wave**: 2
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-15

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 11 | 2.26 | 13.26 | mandatory |
| engineering-senior-developer | — | 19 | 1.56 | 20.56 | heuristic |
| testing-qa-verification-specialist | — | 17 | 1.55 | 18.55 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Agreements (done)
- [x] Task 2: Products and rates (done)
- [x] Task 3: Tests (done)

## Files Modified
- `frontend/src/AgreementAttachment.test.tsx`
- `frontend/src/BillingSetup.test.tsx`
- `frontend/src/Block.test.tsx`
- `frontend/src/pages/billing/Agreements.tsx`
- `frontend/src/pages/billing/Products.tsx`
- `frontend/src/pages/billing/Rates.tsx`

## Verification Results
4/4 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 0 | PASS |
| `cd frontend && npx vitest run` | 0 | PASS |
| `UI_REVIEW_GROUP=billing-tech CHROMIUM_PATH=/opt/pw-browsers/chromium bash scripts/e2e.sh e2e/ui-review.spec.ts` | 0 | PASS |
| `node -e "const f=require('./.triad/ui/review/billing-tech/findings.json');const r=f.rows\|\|f;process.exit(r.some(x=>(x.consoleErrors\|\|[]).length\|\|(x.failedRequests\|\|[]).length\|\|x.overflow\|\|x.error)?1:0)"` | 0 | PASS |

## Key Decisions
- Row actions (Edit, End agreement, History) open Panels above the table, because DataTable has no expandable rows.
- Agreement dates are formatted with fmtDate in UTC so date-only strings do not shift a day.
- The Edit panel sends one PATCH with only the changed fields, which the AgreementPatch schema allows.

## Issues Encountered
- Postgres was not running, so e2e.sh first failed with "could not drop database". I started it with `service postgresql start` and the e2e run then passed.
- The full vitest run fails only in files owned by the parallel plans 21-04 and 21-06. Rerun it once those plans land.

## Escalations
(none)

## Handoff Context
- **Key outputs**: frontend/src/AgreementAttachment.test.tsx; frontend/src/BillingSetup.test.tsx; frontend/src/Block.test.tsx; frontend/src/pages/billing/Agreements.tsx; frontend/src/pages/billing/Products.tsx; frontend/src/pages/billing/Rates.tsx
- **Decisions made**: Row actions (Edit, End agreement, History) open Panels above the table, because DataTable has no expandable rows.; Agreement dates are formatted with fmtDate in UTC so date-only strings do not shift a day.; The Edit panel sends one PATCH with only the changed fields, which the AgreementPatch schema allows.
- **Open questions**: (none)
- **Conventions established**: Products exports marginPct.; The Rates Undo toast reuses the same mutation, and the RateInput key includes rate_cents so the text refreshes after Undo.

## Requirements Covered
- Agreements Agreed I1-I6
- Products Agreed I1-I5
- Rates Agreed I1-I5

## Token Usage
27 requests, 1993540 input tokens (1906911 cached), 26400 output tokens, $0.8619
