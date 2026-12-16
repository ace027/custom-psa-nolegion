# Plan 22-06 Summary: CRM: pipeline, leads, forecast, renewals and opportunity detail

## Result
**Status**: Partial
**Wave**: 3
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-16
**Failure Class**: BLOCKER — 202|     expect(await screen.findByText("Hardware and inventory")).toBeInTh…

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 12 | 2.49 | 14.49 | mandatory |
| engineering-senior-developer | — | 15 | 1.63 | 16.63 | heuristic |
| testing-qa-verification-specialist | — | 11 | 1.64 | 12.64 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Pipeline and opportunity detail (done)
- [x] Task 2: Leads, forecast and renewals (done)
- [x] Task 3: Tests (done)

## Files Modified
- `frontend/src/Crm.test.tsx`
- `frontend/src/pages/crm/Forecast.tsx`
- `frontend/src/pages/crm/Leads.tsx`
- `frontend/src/pages/crm/OpportunityPage.tsx`
- `frontend/src/pages/crm/Pipeline.tsx`
- `frontend/src/pages/crm/Renewals.tsx`
- `frontend/src/pages/crm/Sales.tsx`

## Verification Results
2/3 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 0 | PASS |
| `cd frontend && npx vitest run` | 1 | FAIL |
| `cd frontend && npx vitest run src/Crm.test.tsx` | 0 | PASS |

## Key Decisions
- Each Sales page renders its own PageHeader with the shared tabs, and Sales.tsx is just an Outlet, because every page now needs its own title and action.
- Shared pieces live in Sales.tsx and Pipeline.tsx because components/ is off limits: DropMenu is a fixed-position menu so table cells cannot clip it, and useStageMove/MoveButton are used by both Pipeline and opportunity detail.
- The Won and Lost chips toggle a list of closed deals under the board, which is how I read "opening filtered lists".
- Forecast uses a local tile with a second line, because StatTile has no sub-line.
- Disqualify reuses ConfirmInline, so the Disqualify button stays disabled until a reason is typed.
- The Won Undo moves the deal back to its previous stage. I did not check that the server allows moving out of Won.
- Opportunity detail now shows "—" for a withheld amount in a read-only field, which replaces the empty field decided in 22-04. This follows this plan's wording.

## Issues Encountered
- The 4 full-suite failures are in organization-page tests (Integrations, PortalPolish, Procurement), probably from the parallel client-page plan; I did not investigate them.
- BLOCKER: 202|     expect(await screen.findByText("Hardware and inventory")).toBeInTh…

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | blocker | api | Resolve: 202/     expect(await screen.findByText("Hardware and inventory")).toBeInTh… | rejected | Same shared failure caused by 22-05's client page tabs; fixed by revising 22-05 and 22-08. Rerun. |

- #1 context: Verification failed (cd frontend && npx vitest run); a BLOCKER is not auto-fixed.

## Handoff Context
- **Key outputs**: frontend/src/Crm.test.tsx; frontend/src/pages/crm/Forecast.tsx; frontend/src/pages/crm/Leads.tsx; frontend/src/pages/crm/OpportunityPage.tsx; frontend/src/pages/crm/Pipeline.tsx; frontend/src/pages/crm/Renewals.tsx; frontend/src/pages/crm/Sales.tsx
- **Decisions made**: Each Sales page renders its own PageHeader with the shared tabs, and Sales.tsx is just an Outlet, because every page now needs its own title and action.; Shared pieces live in Sales.tsx and Pipeline.tsx because components/ is off limits: DropMenu is a fixed-position menu so table cells cannot clip it, and useStageMove/MoveButton are used by both Pipeline and opportunity detail.; The Won and Lost chips toggle a list of closed deals under the board, which is how I read "opening filtered lists".; Forecast uses a local tile with a second line, because StatTile has no sub-line.; Disqualify reuses ConfirmInline, so the Disqualify button stays disabled until a reason is typed.; The Won Undo moves the deal back to its previous stage. I did not check that the server allows moving out of Won.; Opportunity detail now shows "—" for a withheld amount in a read-only field, which replaces the empty field decided in 22-04. This follows this plan's wording.
- **Open questions**: (none)
- **Conventions established**: Import SALES_TABS, fmtDay and DropMenu from pages/crm/Sales.tsx. Import useStageMove and MoveButton from pages/crm/Pipeline.tsx.; Tests that render the App and need toasts must wrap it in ToastProvider.

## Requirements Covered
- Pipeline
- Leads
- Forecast
- Renewals
- Opportunity detail O1-O3
- Owner decision 1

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
   Start at  05:49:02
   Duration  52.01s (tests 42%, import 30%, environment 24%, setup 3%, transform 2%)

     Import  204 modules were evaluated 4982 times · 44.04s total, 30% of tracked time
             ~13.24s faster with isolate: false — shared modules are evaluated once per worker instead of once per file
             learn more: https://vitest.dev/guide/improving-performance#test-isolation


```

## Token Usage
23 requests, 2433501 input tokens (2297177 cached), 45418 output tokens, $1.2544
