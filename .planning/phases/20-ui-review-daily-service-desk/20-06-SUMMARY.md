# Plan 20-06 Summary: Tickets list and New ticket dialog

## Result
**Status**: Failed
**Wave**: 2
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-13
**Failure Class**: BLOCKER — 104|     expect(screen.getByRole("link", { name: "Acme Corp" })).toHaveAttr…

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 10 | 1.7 | 11.7 | mandatory |
| engineering-senior-developer | — | 15 | 1.49 | 16.49 | heuristic |
| testing-qa-verification-specialist | — | 14 | 1.46 | 15.46 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Filters, status select, URL state and header (done)
- [x] Task 2: Table, cards and triage display (done)
- [x] Task 3: New ticket dialog and tests (done)

## Files Modified
- `frontend/src/Tickets.test.tsx`
- `frontend/src/pages/NewTicketDialog.tsx`
- `frontend/src/pages/TicketTable.tsx`
- `frontend/src/pages/Tickets.tsx`

## Verification Results
3/4 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 0 | PASS |
| `cd frontend && npx vitest run` | 1 | FAIL |
| `UI_REVIEW_GROUP=service-desk CHROMIUM_PATH=/opt/pw-browsers/chromium bash scripts/e2e.sh e2e/ui-review.spec.ts` | 0 | PASS |
| `cd frontend && npx vitest run src/Tickets.test.tsx` | 0 | PASS |

## Key Decisions
- Only # , Priority and SLA due are sortable. The backend sort pattern allows only updated, created, number, priority and due, and I could not change the backend.
- Select-all is a separate "Select all" checkbox above the table, because DataTable headers are plain strings.
- I wrote the dialog as its own role=dialog because the existing Modal in scheduling/BookingDialog.tsx cannot be made full-screen on phones.
- The Type filter and the Needs triage checkbox are kept, and Priority is added.
- TicketTable's `sort`/`onSort` now use DataTable's `Sort` type, so `SortState` is gone. Dashboard did not use it.

## Issues Encountered
- The Phase1A search-page test failure above is outside my write list.
- Escalation #1 about Kit.test.tsx location is still pending and is not mine.
- BLOCKER: 104|     expect(screen.getByRole("link", { name: "Acme Corp" })).toHaveAttr…

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | blocker | quality | Resolve: 104/     expect(screen.getByRole("link", { name: "Acme Corp" })).toHaveAttr… | approved | Shared suite failure in Phase1A and OutlookSync tests fixed by the orchestrator; full vitest suite 516/516. |

- #1 context: Verification failed (cd frontend && npx vitest run); a BLOCKER is not auto-fixed.

## Handoff Context
- **Key outputs**: frontend/src/Tickets.test.tsx; frontend/src/pages/NewTicketDialog.tsx; frontend/src/pages/TicketTable.tsx; frontend/src/pages/Tickets.tsx
- **Decisions made**: Only # , Priority and SLA due are sortable. The backend sort pattern allows only updated, created, number, priority and due, and I could not change the backend.; Select-all is a separate "Select all" checkbox above the table, because DataTable headers are plain strings.; I wrote the dialog as its own role=dialog because the existing Modal in scheduling/BookingDialog.tsx cannot be made full-screen on phones.; The Type filter and the Needs triage checkbox are kept, and Priority is added.; TicketTable's `sort`/`onSort` now use DataTable's `Sort` type, so `SortState` is gone. Dashboard did not use it.
- **Open questions**: (none)
- **Conventions established**: TicketTable props are tickets, empty, loading, sort, onSort(next Sort), selected, onToggle, onToggleAll, selectable, hideAssignee. Dashboard can pass hideAssignee.; NewTicketDialog({open,onClose,defaultOrganizationId?}) is reusable from the client page. The palette's /tickets?new=1 already opens it.; Filter URL params are status (open|all|id), queue, type, priority, assignee (me|none), triage, q, sort, descending, page. Dashboard tiles can link with ?assignee=none or ?triage=true.

## Requirements Covered
- R20-6

## Error Details
Verification failed: cd frontend && npx vitest run

### Failed verification output
`cd frontend && npx vitest run`
```
m
              [33mtitle[39m=[32m"Clients (Alt+Up or Alt+Down to move)"[39m
            [36m>[39m
              [36m<svg[39m
                [33maria-hidden[39m=[32m"true"[39m
                [33mclass[39m=[32m"shrink-0 h-5 w-5"[39m
                [33mfill[39m=[32m"none"[39m
                [33mfocusable[39m=[32m"false"[39m
                ...
 ❯ Object.getElementError node_modules/@testing-library/dom/dist/config.js:37:19
 ❯ node_modules/@testing-library/dom/dist/query-helpers.js:76:38
 ❯ node_modules/@testing-library/dom/dist/query-helpers.js:52:17
 ❯ node_modules/@testing-library/dom/dist/query-helpers.js:95:19
 ❯ src/Phase1A.test.tsx:105:19
    103|     expect(await screen.findByRole("link", { name: "#10001 Acme printe…
    104|     expect(screen.getByRole("link", { name: "Acme Corp" })).toHaveAttr…
    105|     expect(screen.getByRole("heading", { name: "Clients" })).toBeInThe…
       |                   ^
    106|   });
    107| });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯


 Test Files  2 failed | 51 passed (53)
      Tests  2 failed | 504 passed (506)
   Start at  06:52:04
   Duration  39.11s (tests 36%, import 30%, environment 28%, setup 4%, transform 1%)

Environment  jsdom was created 53 times · 31.13s total, 28% of tracked time
             create it once per worker with pool: 'vmThreads' (keeps per-file isolation) or isolate: false (shares it across files)
             learn more: https://vitest.dev/guide/improving-performance#test-environments


```

## Token Usage
17 requests, 1212789 input tokens (1133008 cached), 16699 output tokens, $0.5930
