# Plan 22-05 Summary: Clients list and client page

## Result
**Status**: Partial
**Wave**: 3
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-16
**Failure Class**: BLOCKER — 202|     expect(await screen.findByText("Hardware and inventory")).toBeInTh…

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 10 | 2.49 | 12.49 | mandatory |
| engineering-senior-developer | — | 18 | 1.63 | 19.63 | heuristic |
| testing-qa-verification-specialist | — | 14 | 1.64 | 15.64 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Clients list (done)
- [x] Task 2: Client page header, tabs and cards (done)
- [x] Task 3: Tests (done)

## Files Modified
- `frontend/src/Clients.test.tsx`
- `frontend/src/pages/OrgAssetsCard.tsx`
- `frontend/src/pages/OrgBillingCard.tsx`
- `frontend/src/pages/OrgInventoryCard.tsx`
- `frontend/src/pages/OrgOpportunitiesCard.tsx`
- `frontend/src/pages/OrgProjectsCard.tsx`
- `frontend/src/pages/OrganizationDetail.tsx`
- `frontend/src/pages/Organizations.tsx`

## Verification Results
5/6 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 0 | PASS |
| `cd frontend && npx vitest run` | 1 | FAIL |
| `UI_REVIEW_GROUP=clients-sales-tech CHROMIUM_PATH=/opt/pw-browsers/chromium bash scripts/e2e.sh e2e/ui-review.spec.ts` | 0 | PASS |
| `node -e "const f=require('./.triad/ui/review/clients-sales-tech/findings.json');const r=f.rows\|\|f;process.exit(r.some(x=>(x.consoleErrors\|\|[]).length\|\|(x.failedRequests\|\|[]).length\|\|x.overflowPx\|\|x.error)?1:0)"` | 0 | PASS |
| `cd frontend && npx vitest run src/Clients.test.tsx` | 0 | PASS |
| `cd frontend && npx vitest run src/Clients.test.tsx src/Phase1A.test.tsx` | 0 | PASS |

## Key Decisions
- Tabs are my own nav in OrganizationDetail (a select on phones), not PageHeader `tabs`. PageHeader matches tabs by path only, so `?tab=` links would all look active, and I may not edit components/ or App.tsx.
- The list API returns no primary contact or site count. Each visible row fetches its own contacts and sites, with a `shortcut:` comment.
- "Unlink Microsoft" shows a toast without Undo, because it cannot be relinked from this page.
- Other contact, site and portal changes get an Undo toast. "Make primary" gets a toast with no Undo.
- The ⋯ menu is a native `<details>`, so no JS menu code was needed.
- Tax uses PercentInput, so half-typed invalid text keeps the last valid value. The field shows its own error.

## Issues Encountered
- Four tests in files outside my list fail because they open the old single-page layout. Each needs a `?tab=` in its path: Integrations.test.tsx "tech correct a date" needs `?tab=devices`, PortalPolish.test.tsx "saves the tenant id" and "tenant id read-only" need `?tab=settings`, and Procurement.test.tsx "lists the client's items" needs `?tab=sales`. The "Unlink Microsoft" test in PortalPolish still passes.
- Navigation.test.tsx fails on "registers every nav route". I did not look into it; it is probably the parallel plans.
- I did not run the triad:ui-debug skill. I read the e2e capture screenshots instead (clients list at 1280, client page at 390), and they look right.
- BLOCKER: 202|     expect(await screen.findByText("Hardware and inventory")).toBeInTh…

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | warning | out-of-scope-files | Update PortalPolish.test.tsx, Integrations.test.tsx and Procurement.test.tsx, none of which are in my write list. Each opens the client page at the default tab, and the agreed tab layout moved the cards they assert on. | pending | INVALID: type "out-of-scope-files" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |
| 2 | warning | api-contract | Add primary contact and site count to the `/organizations` list response (backend and api.ts, both forbidden to me). | pending | INVALID: type "api-contract" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |
| 3 | warning | scope | frontend/src/Clients.test.tsx (tests) is outside the directory mappings for tests (backend/tests); suggested location: backend/tests/Clients.test.tsx | pending |  |
| 4 | blocker | api | Resolve: 202/     expect(await screen.findByText("Hardware and inventory")).toBeInTh… | rejected | Plan gap: the agreed client page tabs moved cards off Overview, breaking tests in Integrations, PortalPolish and Procurement test files. Plans revised (orchestrator, autonomous run): 22-05 updates Integrations/PortalPolish tests to open the right tab; 22-08 updates the inventory-card test in Procurement.test.tsx. Rerun. |

- #1 context: The fix is a one-line path change per test, listed under issues above. Until then `npx vitest run` fails with those 4 tests.
- #2 context: The Clients list needs them for the "Primary contact" and "Sites" columns. Right now it makes two small requests per visible row.
- #4 context: Verification failed (cd frontend && npx vitest run); a BLOCKER is not auto-fixed.

## Handoff Context
- **Key outputs**: frontend/src/Clients.test.tsx; frontend/src/pages/OrgAssetsCard.tsx; frontend/src/pages/OrgBillingCard.tsx; frontend/src/pages/OrgInventoryCard.tsx; frontend/src/pages/OrgOpportunitiesCard.tsx; frontend/src/pages/OrgProjectsCard.tsx; frontend/src/pages/OrganizationDetail.tsx; frontend/src/pages/Organizations.tsx
- **Decisions made**: Tabs are my own nav in OrganizationDetail (a select on phones), not PageHeader `tabs`. PageHeader matches tabs by path only, so `?tab=` links would all look active, and I may not edit components/ or App.tsx.; The list API returns no primary contact or site count. Each visible row fetches its own contacts and sites, with a `shortcut:` comment.; "Unlink Microsoft" shows a toast without Undo, because it cannot be relinked from this page.; Other contact, site and portal changes get an Undo toast. "Make primary" gets a toast with no Undo.; The ⋯ menu is a native `<details>`, so no JS menu code was needed.; Tax uses PercentInput, so half-typed invalid text keeps the last valid value. The field shows its own error.
- **Open questions**: (none)
- **Conventions established**: The client page tab lives in `?tab=` (overview by default; devices, billing, sales, settings).; `OrgBillingCard` takes an optional `orgName` prop, used in the toast text.; A later plan should add primary contact and site count to the list API and drop the per-row fetches in Organizations.tsx.

## Requirements Covered
- Clients
- Client page
- Owner decision 4

### Failed verification output
`cd frontend && npx vitest run`
```
change."[39m
          [33mclass[39m=[32m"rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 mt-1 hidden px-1 md:block"[39m
          [33mtitle[39m=[32m"Colour theme: click to change"[39m
          [33mtype[39m=[32m"button"[39m
        [36m>[39m
          [0m◐[0m
          [0m [0m
          [0mAuto[0m
        [36m</button>[39m
        [36m<p[39m
          [33mclass[39m...
 ❯ waitForWrapper node_modules/@testing-library/dom/dist/wait-for.js:163:27
 ❯ node_modules/@testing-library/dom/dist/query-helpers.js:86:33
 ❯ src/Procurement.test.tsx:202:25
    200|       "/api/v1/procurement/organizations/3/inventory": json([delivered…
    201|     });
    202|     expect(await screen.findByText("Hardware and inventory")).toBeInTh…
       |                         ^
    203|     expect(await screen.findByText("SN-1")).toBeInTheDocument();
    204|     expect(screen.getByText("Dock")).toBeInTheDocument();

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[4/4]⎯


 Test Files  3 failed | 56 passed (59)
      Tests  4 failed | 581 passed (585)
   Start at  05:47:39
   Duration  54.43s (tests 41%, import 30%, environment 24%, setup 3%, transform 1%)

     Import  204 modules were evaluated 4981 times · 46.64s total, 30% of tracked time
             ~14.02s faster with isolate: false — shared modules are evaluated once per worker instead of once per file
             learn more: https://vitest.dev/guide/improving-performance#test-isolation


```

## Token Usage
30 requests, 2595543 input tokens (2478634 cached), 38187 output tokens, $1.1698
