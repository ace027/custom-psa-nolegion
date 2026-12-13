# Plan 20-08 Summary: Dispatch board: To schedule panel and phone view

## Result
**Status**: Partial
**Wave**: 2
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-13
**Failure Class**: BLOCKER — 104|     expect(screen.getByRole("link", { name: "Acme Corp" })).toHaveAttr…

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 10 | 1.7 | 11.7 | mandatory |
| engineering-senior-developer | — | 17 | 1.49 | 18.49 | heuristic |
| testing-qa-verification-specialist | — | 12 | 1.46 | 13.46 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Unscheduled ticket filter (done)
- [x] Task 2: To schedule panel and toolbar (done)
- [x] Task 3: Key, off-hours shading and tests (done)

## Files Modified
- `backend/app/routers/tickets.py`
- `backend/tests/test_ticket_unscheduled.py`
- `docs/SCHEDULING.md`
- `frontend/src/Dispatch.test.tsx`
- `frontend/src/pages/Dispatch.tsx`
- `frontend/src/scheduling/BookingDialog.tsx`
- `frontend/src/scheduling/ToSchedulePanel.tsx`
- `frontend/src/scheduling/dispatch.css`

## Verification Results
4/5 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 0 | PASS |
| `cd frontend && npx vitest run` | 1 | FAIL |
| `cd backend && /tmp/claude-0/s/762753973940/scratchpad/venv/bin/pytest -q -p no:warnings tests/test_ticket_unscheduled.py` | 0 | PASS |
| `cd backend && /tmp/claude-0/s/762753973940/scratchpad/venv/bin/ruff check app tests && /tmp/claude-0/s/762753973940/scratchpad/venv/bin/ruff format --check app tests` | 0 | PASS |
| `cd frontend && npx vitest run src/Dispatch.test.tsx` | 0 | PASS |

## Key Decisions
- repo.list_tickets takes no extra conditions and repositories.py is not on my list, so the filter wraps the caller's Scope in the router (`_UnscheduledScope`) to add the NOT EXISTS condition. The code is marked as a shortcut to move into the repo later.

## Issues Encountered
- OutlookSync.test.tsx line 84 expects the always-on legend; see the escalation.
- BLOCKER: 104|     expect(screen.getByRole("link", { name: "Acme Corp" })).toHaveAttr…

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | warning | out-of-scope-file | Allow a 2-line edit to frontend/src/OutlookSync.test.tsx (owned by no plan in this wave), or have the orchestrator apply it. | pending | INVALID: type "out-of-scope-file" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |
| 2 | info | architecture | Move the unscheduled condition from the router's Scope subclass into repo.list_tickets (an `unscheduled` keyword) next time repositories.py is open for editing. | pending |  |
| 3 | blocker | quality | Resolve: 104/     expect(screen.getByRole("link", { name: "Acme Corp" })).toHaveAttr… | approved | Shared suite failure in Phase1A and OutlookSync tests fixed by the orchestrator; full vitest suite 516/516. |

- #1 context: Plan 20-08 hides the legend behind 'Key', so line 84 `await waitFor(() => expect(screen.getByText("Outlook busy")).toBeInTheDocument()); // legend entry stays` now fails. Checked fix (run on a temporary copy, 11 of 11 passed): replace that line with `fireEvent.click(screen.getByRole("button", { name: "Key" }));` followed by `await waitFor(() => expect(within(screen.getByRole("list", { name: "Key" })).getByText("Outlook busy")).toBeInTheDocument());`. Until then the plan's `npx vitest run` check fails on this one test.
- #2 context: repositories.py was not on 20-08's write list. The router-level `_UnscheduledScope` works with all filters and pagination and is marked as a shortcut.
- #3 context: Verification failed (cd frontend && npx vitest run); a BLOCKER is not auto-fixed.

## Handoff Context
- **Key outputs**: backend/app/routers/tickets.py; backend/tests/test_ticket_unscheduled.py; docs/SCHEDULING.md; frontend/src/Dispatch.test.tsx; frontend/src/pages/Dispatch.tsx; frontend/src/scheduling/BookingDialog.tsx; frontend/src/scheduling/ToSchedulePanel.tsx; frontend/src/scheduling/dispatch.css
- **Decisions made**: repo.list_tickets takes no extra conditions and repositories.py is not on my list, so the filter wraps the caller's Scope in the router (`_UnscheduledScope`) to add the NOT EXISTS condition. The code is marked as a shortcut to move into the repo later.
- **Open questions**: (none)
- **Conventions established**: `GET /tickets?unscheduled=true` is new; plan 20-10 should pick it up when it regenerates openapi.json.

## Requirements Covered
- R20-8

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
   Start at  06:54:32
   Duration  39.77s (tests 37%, import 30%, environment 28%, setup 4%, transform 1%)

Environment  jsdom was created 53 times · 31.72s total, 28% of tracked time
             create it once per worker with pool: 'vmThreads' (keeps per-file isolation) or isolate: false (shares it across files)
             learn more: https://vitest.dev/guide/improving-performance#test-environments


```

## Token Usage
54 requests, 4935801 input tokens (4816647 cached), 35711 output tokens, $2.2732
