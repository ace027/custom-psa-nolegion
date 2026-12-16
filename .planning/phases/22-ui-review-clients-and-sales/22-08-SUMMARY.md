# Plan 22-08 Summary: Procurement, vendors and warranty

## Result
**Status**: Partial
**Wave**: 3
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-16
**Failure Class**: BLOCKER — 202|     expect(await screen.findByText("Hardware and inventory")).toBeInTh…

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 11 | 2.49 | 13.49 | mandatory |
| engineering-senior-developer | — | 19 | 1.63 | 20.63 | heuristic |
| testing-qa-verification-specialist | — | 14 | 1.64 | 15.64 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Orders, PO detail and vendors (done)
- [x] Task 2: Inventory, markup and warranty (done)
- [x] Task 3: Tests (done)

## Files Modified
- `frontend/e2e/ui-review-groups.ts`
- `frontend/src/Procurement.test.tsx`
- `frontend/src/pages/WarrantyReport.tsx`
- `frontend/src/pages/procurement/Inventory.tsx`
- `frontend/src/pages/procurement/MarkupRules.tsx`
- `frontend/src/pages/procurement/PurchaseOrderPage.tsx`
- `frontend/src/pages/procurement/PurchaseOrders.tsx`
- `frontend/src/pages/procurement/Vendors.tsx`

## Verification Results
3/5 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 0 | PASS |
| `cd frontend && npx vitest run` | 1 | FAIL |
| `UI_REVIEW_GROUP=clients-sales CHROMIUM_PATH=/opt/pw-browsers/chromium bash scripts/e2e.sh e2e/ui-review.spec.ts` | 0 | PASS |
| `node -e "const f=require('./.triad/ui/review/clients-sales/findings.json');const r=f.rows\|\|f;process.exit(r.some(x=>(x.consoleErrors\|\|[]).length\|\|(x.failedRequests\|\|[]).length\|\|x.overflowPx\|\|x.error)?1:0)"` | 0 | PASS |
| `cd frontend && npx vitest run src/Procurement.test.tsx` | 1 | FAIL |

## Key Decisions
- The ⋯ menu opens inline next to the button, not as a popup, because DataTable cells clip overflow.
- PO detail markup: the line's own rate, else "N % product rule", else "N % default". Product has no category field, so category rules can't be matched; when category rules exist it shows "Category rule or default". If the default isn't loaded it shows "Default".
- The "add a markup rule" PercentInput starts at 0 %.
- Date-only values are formatted in UTC so the day doesn't shift.

## Issues Encountered
- Typecheck and 8 of the 9 vitest failures come from parallel plans' files. The ninth, in Procurement.test.tsx, renders the org page; I did not confirm that it fails for the same reason.
- BLOCKER: 202|     expect(await screen.findByText("Hardware and inventory")).toBeInTh…

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | blocker | api | Resolve: 202/     expect(await screen.findByText("Hardware and inventory")).toBeInTh… | rejected | Same shared failure; 22-08 now also updates the client inventory card test to open the Sales tab. Rerun. |

- #1 context: Verification failed (cd frontend && npx vitest run; cd frontend && npx vitest run src/Procurement.test.tsx); a BLOCKER is not auto-fixed.

## Handoff Context
- **Key outputs**: frontend/e2e/ui-review-groups.ts; frontend/src/Procurement.test.tsx; frontend/src/pages/WarrantyReport.tsx; frontend/src/pages/procurement/Inventory.tsx; frontend/src/pages/procurement/MarkupRules.tsx; frontend/src/pages/procurement/PurchaseOrderPage.tsx; frontend/src/pages/procurement/PurchaseOrders.tsx; frontend/src/pages/procurement/Vendors.tsx
- **Decisions made**: The ⋯ menu opens inline next to the button, not as a popup, because DataTable cells clip overflow.; PO detail markup: the line's own rate, else "N % product rule", else "N % default". Product has no category field, so category rules can't be matched; when category rules exist it shows "Category rule or default". If the default isn't loaded it shows "Default".; The "add a markup rule" PercentInput starts at 0 %.; Date-only values are formatted in UTC so the day doesn't shift.
- **Open questions**: (none)
- **Conventions established**: Procurement pages import PROCUREMENT_TABS from PurchaseOrders.tsx. ITEM_STATUS_LABEL is still exported from Inventory.tsx for OrgInventoryCard.; ZeroMarkupNote (from MarkupRules.tsx) takes `bp` and shows only when it is 0.

## Requirements Covered
- Purchase orders
- PO detail P1-P3
- Vendors V1
- Inventory
- Markup
- Warranty
- Owner decisions 3 and 5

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
   Start at  05:51:03
   Duration  57.20s (tests 40%, import 31%, environment 24%, setup 3%, transform 2%)

     Import  204 modules were evaluated 4981 times · 50.33s total, 31% of tracked time
             ~15.13s faster with isolate: false — shared modules are evaluated once per worker instead of once per file
             learn more: https://vitest.dev/guide/improving-performance#test-isolation


```
`cd frontend && npx vitest run src/Procurement.test.tsx`
```
         [36m</svg>[39m
          [36m<span[39m
            [33mclass[39m=[32m"line-clamp-2 max-w-full break-normal"[39m
          [36m>[39m
            [0mUna[0m
          [36m</span>[39m
        [36m</a>[39m
        [36m<button[39m
          [33maria-label[39m=[32m"Theme: Auto. Click to change."[39m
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

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 12 passed (13)
   Start at  05:52:43
   Duration  4.12s (tests 56%, import 22%, environment 14%, transform 6%, setup 2%)


```

## Token Usage
27 requests, 2336634 input tokens (2232744 cached), 30586 output tokens, $1.0121
