# Plan 20-09 Summary: On-call, Timesheet and Expenses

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
| testing-qa-verification-specialist | — | 15 | 1.46 | 16.46 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: On-call (done)
- [x] Task 2: Timesheet (done)
- [x] Task 3: Expenses (done)

## Files Modified
- `frontend/src/Expenses.test.tsx`
- `frontend/src/OnCall.test.tsx`
- `frontend/src/Timesheet.test.tsx`
- `frontend/src/pages/Expenses.tsx`
- `frontend/src/pages/OnCall.tsx`
- `frontend/src/pages/Timesheet.tsx`

## Verification Results
5/6 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 0 | PASS |
| `cd frontend && npx vitest run` | 1 | FAIL |
| `UI_REVIEW_GROUP=service-desk CHROMIUM_PATH=/opt/pw-browsers/chromium bash scripts/e2e.sh e2e/ui-review.spec.ts` | 0 | PASS |
| `cd frontend && npx vitest run src/OnCall.test.tsx` | 0 | PASS |
| `cd frontend && npx vitest run src/Timesheet.test.tsx` | 0 | PASS |
| `cd frontend && npx vitest run src/Expenses.test.tsx` | 0 | PASS |

## Key Decisions
- OnCallNow has no phone field and the API is not to change, so the strip reads an optional `phone` through a local type cast.
- The rounding note shows when billable_minutes > total_minutes - internal_minutes. A non-billable ticket entry therefore does not trigger a false "rounded up".
- Phone versus desktop layouts use a local usePhone hook (matchMedia, jsdom gets desktop), copied from TicketTimeCard, so each entry renders only once.
- When the week is locked, the Internal time card keeps only Category and Start timer instead, as the old timer card stayed available.
- The Timesheet approvals "Hours" column now uses fmtDuration.

## Issues Encountered
- The 2 full-suite failures above.
- Playwright's ui-review capture spec does not assert on this page content; it only captures screenshots.
- BLOCKER: 104|     expect(screen.getByRole("link", { name: "Acme Corp" })).toHaveAttr…

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | warning | out-of-scope file | Phase2A.test.tsx was edited outside files_modified. Confirm this is acceptable. | pending | INVALID: type "out-of-scope file" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |
| 2 | blocker | quality | Resolve: 104/     expect(screen.getByRole("link", { name: "Acme Corp" })).toHaveAttr… | approved | Shared suite failure in Phase1A and OutlookSync tests fixed by the orchestrator; full vitest suite 516/516. |

- #1 context: The old assertion `/Internal:/` with "1.00 h" contradicts the Agreed summary wording ("Internal 1h 00m"). I changed that single line in /home/user/custom-psa-nolegion/frontend/src/Phase2A.test.tsx to match the new wording and kept the rest of the file as is.
- #2 context: Verification failed (cd frontend && npx vitest run); a BLOCKER is not auto-fixed.

## Handoff Context
- **Key outputs**: frontend/src/Expenses.test.tsx; frontend/src/OnCall.test.tsx; frontend/src/Timesheet.test.tsx; frontend/src/pages/Expenses.tsx; frontend/src/pages/OnCall.tsx; frontend/src/pages/Timesheet.tsx
- **Decisions made**: OnCallNow has no phone field and the API is not to change, so the strip reads an optional `phone` through a local type cast.; The rounding note shows when billable_minutes > total_minutes - internal_minutes. A non-billable ticket entry therefore does not trigger a false "rounded up".; Phone versus desktop layouts use a local usePhone hook (matchMedia, jsdom gets desktop), copied from TicketTimeCard, so each entry renders only once.; When the week is locked, the Internal time card keeps only Category and Start timer instead, as the old timer card stayed available.; The Timesheet approvals "Hours" column now uses fmtDuration.
- **Open questions**: (none)
- **Conventions established**: Lists that need a phone layout use a local usePhone hook plus a card list and a table, rendered one at a time.; Void everywhere: ConfirmInline (danger) opened by a danger Button, with a 44 px (min-h-11) button on phone cards.

## Requirements Covered
- R20-9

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


 Test Files  2 failed | 53 passed (55)
      Tests  2 failed | 514 passed (516)
   Start at  07:00:06
   Duration  39.48s (tests 35%, import 31%, environment 28%, setup 4%, transform 1%)

Environment  jsdom was created 55 times · 31.77s total, 28% of tracked time
             create it once per worker with pool: 'vmThreads' (keeps per-file isolation) or isolate: false (shares it across files)
             learn more: https://vitest.dev/guide/improving-performance#test-environments


```

## Token Usage
17 requests, 1579740 input tokens (1462468 cached), 24962 output tokens, $0.8353
