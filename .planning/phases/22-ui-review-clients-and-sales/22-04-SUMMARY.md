# Plan 22-04 Summary: Frontend foundations: types, label maps, PercentInput, page tabs and procurement navigation

## Result
**Status**: Partial
**Wave**: 2
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-16
**Failure Class**: BLOCKER — src/pages/OrgOpportunitiesCard.tsx(45,68): error TS2345: Argument of type 'number | null' is not assignable to parameter of type 'number'.

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 12 | 2.48 | 14.48 | mandatory |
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
- `frontend/src/App.tsx`
- `frontend/src/Navigation.test.tsx`
- `frontend/src/api.ts`
- `frontend/src/components/Kit.test.tsx`
- `frontend/src/components/PageHeader.tsx`
- `frontend/src/components/PercentInput.tsx`

## Verification Results
2/4 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 1 | FAIL |
| `cd frontend && npx vitest run` | 0 | PASS |
| `cd frontend && npx vitest run src/components/Kit.test.tsx` | 0 | PASS |
| `cd frontend && npm run typecheck && npx vitest run src/Navigation.test.tsx src/App.test.tsx` | 1 | FAIL |

## Key Decisions
- Forecast bucket amounts stay `number`, because 22-03 says a withheld renewal adds 0 to a bucket.
- PO_STATUS_LABEL is now also in api.ts. PurchaseOrders.tsx keeps its own copy because it is in frontend/src/pages/, which I may not edit.
- The tab that sits above another tab's path (/procurement above /procurement/vendors) matches its path exactly. Other tabs also match sub-pages.
- Tab navigation is a separate PageTabs component, so a PageHeader with no tabs still renders outside a router.

## Issues Encountered
- nav.ts and Layout.tsx do not exist. The navigation config is nav/navConfig.ts, and no change to it was needed.
- /procurement/vendors renders Vendors with no title or tab row yet. The wave 3 procurement plan has to add the PageHeader with the four tabs.
- UI check: the run on /procurement/vendors only reached the sign-in redirect, because there is no backend (502 on /api/v1/auth/me). No page uses PercentInput or PageHeader tabs yet, so I could not look at them in the browser. The Kit tests cover their behaviour.
- BLOCKER: src/pages/OrgOpportunitiesCard.tsx(45,68): error TS2345: Argument of type 'number | null' is not assignable to parameter of type 'number'.

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | blocker | out-of-scope-files | Allow a fix to the 3 pages/ files that no longer typecheck, or accept that typecheck stays red until the wave 3 page plans handle `monthly_cents: number / null`. | pending | INVALID: type "out-of-scope-files" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |
| 2 | blocker | quality | Resolve: src/pages/OrgOpportunitiesCard.tsx(45,68): error TS2345: Argument of type 'number / null' is not assignable to parameter of type 'number'. | rejected | Plan gap, not a code decision: nullable monthly_cents (22-03) breaks three pages outside 22-04's files. Plan revised (orchestrator, autonomous run) to allow minimal null handling in OrgOpportunitiesCard, OpportunityPage and Pipeline; rerun 22-04. |

- #1 context: OrgOpportunitiesCard.tsx:45, crm/OpportunityPage.tsx:92 and crm/Pipeline.tsx:81 pass monthly_cents to money formatting. The plan requires the type to be nullable and forbids frontend/src/pages/, so the plan's own typecheck gate cannot pass in this wave.
- #2 context: Verification failed (cd frontend && npm run typecheck; cd frontend && npm run typecheck && npx vitest run src/Navigation.test.tsx src/App.test.tsx); a BLOCKER is not auto-fixed.

## Handoff Context
- **Key outputs**: frontend/src/App.tsx; frontend/src/Navigation.test.tsx; frontend/src/api.ts; frontend/src/components/Kit.test.tsx; frontend/src/components/PageHeader.tsx; frontend/src/components/PercentInput.tsx
- **Decisions made**: Forecast bucket amounts stay `number`, because 22-03 says a withheld renewal adds 0 to a bucket.; PO_STATUS_LABEL is now also in api.ts. PurchaseOrders.tsx keeps its own copy because it is in frontend/src/pages/, which I may not edit.; The tab that sits above another tab's path (/procurement above /procurement/vendors) matches its path exactly. Other tabs also match sub-pages.; Tab navigation is a separate PageTabs component, so a PageHeader with no tabs still renders outside a router.
- **Open questions**: (none)
- **Conventions established**: Wave 3 pages must handle `Opportunity.monthly_cents` being null by showing "withheld", not $0. Pipeline.tsx:81, OpportunityPage.tsx:92 and OrgOpportunitiesCard.tsx:45 currently break typecheck and must be fixed there.; Use `<PageHeader tabs={[{label, to}]}>`. A tab whose path is a prefix of another tab's path matches exactly.; Import PercentInput (value in basis points, optional `error` and `readOnly`) and parseBp from components/PercentInput.; Label maps in api.ts: LEAD_STATUS_LABEL, OPP_KIND_LABEL, STAGE_KIND_LABEL, QUOTE_STATUS_LABEL, SURVEY_STATUS_LABEL, PO_STATUS_LABEL, CLIENT_STATUS_LABEL.; Procurement tab order is Purchase orders · Vendors · Inventory · Markup rules, with a route for each (/procurement/vendors is new).

## Requirements Covered
- S1
- S2
- S3
- Navigation I1-I3

### Failed verification output
`cd frontend && npm run typecheck`
```

> psa-frontend@0.1.0 typecheck
> tsc --noEmit

src/pages/OrgOpportunitiesCard.tsx(45,68): error TS2345: Argument of type 'number | null' is not assignable to parameter of type 'number'.
  Type 'null' is not assignable to type 'number'.
src/pages/crm/OpportunityPage.tsx(92,29): error TS18047: 'o.monthly_cents' is possibly 'null'.
src/pages/crm/Pipeline.tsx(81,36): error TS2345: Argument of type 'number | null' is not assignable to parameter of type 'number'.
  Type 'null' is not assignable to type 'number'.

```
`cd frontend && npm run typecheck && npx vitest run src/Navigation.test.tsx src/App.test.tsx`
```

> psa-frontend@0.1.0 typecheck
> tsc --noEmit

src/pages/OrgOpportunitiesCard.tsx(45,68): error TS2345: Argument of type 'number | null' is not assignable to parameter of type 'number'.
  Type 'null' is not assignable to type 'number'.
src/pages/crm/OpportunityPage.tsx(92,29): error TS18047: 'o.monthly_cents' is possibly 'null'.
src/pages/crm/Pipeline.tsx(81,36): error TS2345: Argument of type 'number | null' is not assignable to parameter of type 'number'.
  Type 'null' is not assignable to type 'number'.

```

## Token Usage
15 requests, 1090584 input tokens (1001852 cached), 13594 output tokens, $0.5581
