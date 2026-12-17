# Plan 21-04 Summary: Billing navigation, monthly runs, run detail and invoices

## Result
**Status**: Complete with Warnings
**Wave**: 2
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-15

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 11 | 2.26 | 13.26 | mandatory |
| engineering-senior-developer | — | 20 | 1.56 | 21.56 | heuristic |
| testing-qa-verification-specialist | — | 18 | 1.55 | 19.55 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Navigation (done)
- [x] Task 2: Runs and run detail (done)
- [x] Task 3: Invoices list and detail, tests (done)

## Files Modified
- `frontend/e2e/billing.spec.ts`
- `frontend/src/Billing.test.tsx`
- `frontend/src/Navigation.test.tsx`
- `frontend/src/Payments.test.tsx`
- `frontend/src/Reminders.test.tsx`
- `frontend/src/nav/navConfig.ts`
- `frontend/src/pages/billing/BillingLayout.tsx`
- `frontend/src/pages/billing/Invoices.tsx`
- `frontend/src/pages/billing/Runs.tsx`
- `frontend/src/pages/reports/AgingReport.tsx`

## Verification Results
4/4 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 0 | PASS |
| `cd frontend && npx vitest run` | 0 | PASS |
| `UI_REVIEW_GROUP=billing CHROMIUM_PATH=/opt/pw-browsers/chromium bash scripts/e2e.sh e2e/ui-review.spec.ts` | 0 | PASS |
| `node -e "const f=require('./.triad/ui/review/billing/findings.json');const r=f.rows\|\|f;process.exit(r.some(x=>(x.consoleErrors\|\|[]).length\|\|(x.failedRequests\|\|[]).length\|\|x.overflow\|\|x.error)?1:0)"` | 0 | PASS |

## Key Decisions
- The breadcrumb fix is in navConfig because App.tsx is outside my files. canOpen no longer requires listedWith, so a tech's header names Agreements, Products and Rates, but their All pages list is unchanged.

## Issues Encountered
- Midway through, a parallel agent ran `git stash` on the shared working tree, which took my BillingLayout, navConfig and AgingReport edits and the 21-03 kit changes. It was popped later; I checked my edits were back before running verification. Shared-workspace risk for Triad.

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | info | cross-plan-dependency | Added a temporary h1 fallback in BillingLayout for billing list pages that do not yet render their own title | pending | INVALID: type "cross-plan-dependency" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |
| 2 | warning | process | none (reporting) | pending | INVALID: type "process" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |

- #1 context: Plan 21-04 removes the shared "Billing" h1, but Receivables, Reminders and LateFees only get PageHeader in wave 3 (21-07/21-08). Without the fallback, the billing capture flagged those three pages. The fallback removes itself once each page renders its own h1. Once wave 3 lands, it is dead code and can be deleted from BillingLayout.tsx.
- #2 context: Another agent ran `git stash` and later `git stash pop` on the shared working tree while wave 2 was running. That temporarily removed uncommitted work from several plans, including the 21-03 kit changes in components/, format.ts and money.ts. Parallel coders should not stash a shared tree.

## Handoff Context
- **Key outputs**: frontend/e2e/billing.spec.ts; frontend/src/Billing.test.tsx; frontend/src/Navigation.test.tsx; frontend/src/Payments.test.tsx; frontend/src/Reminders.test.tsx; frontend/src/nav/navConfig.ts; frontend/src/pages/billing/BillingLayout.tsx; frontend/src/pages/billing/Invoices.tsx; frontend/src/pages/billing/Runs.tsx; frontend/src/pages/reports/AgingReport.tsx
- **Decisions made**: The breadcrumb fix is in navConfig because App.tsx is outside my files. canOpen no longer requires listedWith, so a tech's header names Agreements, Products and Rates, but their All pages list is unchanged.
- **Open questions**: (none)
- **Conventions established**: Import MoreMenu (⋯ More disclosure menu, destructive items last in red) and badgeOf (invoiceBadge for API invoices whose balance can be null) from pages/billing/Runs.tsx.

## Requirements Covered
- Billing navigation Agreed I1-I6
- Monthly runs Agreed I1-I5
- Run detail Agreed I1-I6
- Invoices Agreed I1-I5
- Invoice detail Agreed I1-I6

## Token Usage
66 requests, 10256102 input tokens (10036723 cached), 69786 output tokens, $4.4998
