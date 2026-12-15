# Plan 21-03 Summary: Billing kit: money, badges, confirm, panel, inputs, periods

## Result
**Status**: Partial
**Wave**: 1
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-15
**Failure Class**: BLOCKER — AssertionError: expected '−$25.00' to be '-$25.00' // Object.is equality

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 10 | 2.25 | 12.25 | mandatory |
| engineering-senior-developer | — | 17 | 1.56 | 18.56 | heuristic |
| testing-qa-verification-specialist | — | 12 | 1.55 | 13.55 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Money and periods (done)
- [x] Task 2: Billing badges and confirm (done)
- [x] Task 3: Panel, MoneyInput and tests (done)

## Files Modified
- `frontend/src/components/BillingKit.test.tsx`
- `frontend/src/components/ConfirmInline.tsx`
- `frontend/src/components/Money.tsx`
- `frontend/src/components/MoneyInput.tsx`
- `frontend/src/components/Panel.tsx`
- `frontend/src/components/StatusBadge.tsx`
- `frontend/src/format.ts`
- `frontend/src/money.ts`

## Verification Results
2/3 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 0 | PASS |
| `cd frontend && npx vitest run` | 1 | FAIL |
| `cd frontend && npx vitest run src/components` | 0 | PASS |

## Key Decisions
- `<Money>` renders a `block` span with `text-right` so the right alignment works inside table cells.
- `invoiceBadge` takes "today" from the local calendar date and `due_date` as plain `YYYY-MM-DD`, so there is no time-zone shift.
- A blank required reason disables the confirm button. It sets `title` and an `aria-describedby` pointing at an sr-only hint.
- `runBadge` and `noticeBadge` return the raw status as the label with a neutral tone for unknown statuses.

## Issues Encountered
- `frontend/src/money.test.ts` asserts the old hyphen-minus (see summary). The fix is a one-character edit to that test.
- I did not run the triad ui-debug browser check. `Panel`, `Money` and `MoneyInput` are not mounted on any page yet, and I changed no pages.
- BLOCKER: AssertionError: expected '−$25.00' to be '-$25.00' // Object.is equality

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | blocker | quality | Resolve: AssertionError: expected '−$25.00' to be '-$25.00' // Object.is equality | approved | Owner approved updating money.test.ts to the agreed B1 true minus (−$25.00); the file was added to 21-03 files_modified. |

- #1 context: Verification failed (cd frontend && npx vitest run); a BLOCKER is not auto-fixed.

## Handoff Context
- **Key outputs**: frontend/src/components/BillingKit.test.tsx; frontend/src/components/ConfirmInline.tsx; frontend/src/components/Money.tsx; frontend/src/components/MoneyInput.tsx; frontend/src/components/Panel.tsx; frontend/src/components/StatusBadge.tsx; frontend/src/format.ts; frontend/src/money.ts
- **Decisions made**: `<Money>` renders a `block` span with `text-right` so the right alignment works inside table cells.; `invoiceBadge` takes "today" from the local calendar date and `due_date` as plain `YYYY-MM-DD`, so there is no time-zone shift.; A blank required reason disables the confirm button. It sets `title` and an `aria-describedby` pointing at an sr-only hint.; `runBadge` and `noticeBadge` return the raw status as the label with a neutral tone for unknown statuses.
- **Open questions**: (none)
- **Conventions established**: Pages should use `Money` for amounts, `invoiceBadge`, `runBadge` and `noticeBadge` with `StatusBadge`, and `fmtPeriod` for periods.; `Panel` focuses the first `input`, `select` or `textarea` on mount.; `MoneyInput` is a controlled string input, so pages parse it with `parseMoney`.

## Requirements Covered
- B1
- B2
- B3
- B4
- B5
- B6

### Failed verification output
`cd frontend && npx vitest run`
```

 RUN  v5.0.5 /home/user/custom-psa-nolegion/frontend

 ❯ src/money.test.ts (30 tests | 1 failed) 67ms
   ❯ money() (7)
     × -2500 -> -$25.00 4ms
Not implemented: navigation to another Document

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/money.test.ts > money() > -2500 -> -$25.00
AssertionError: expected '−$25.00' to be '-$25.00' // Object.is equality

Expected: "-$25.00"
Received: "−$25.00"

 ❯ src/money.test.ts:8:56
      6|     [0, "$0.00"], [5, "$0.05"], [100, "$1.00"], [123456, "$1,234.56"],…
      7|     [100000000, "$1,000,000.00"], [99, "$0.99"],
      8|   ])("%i -> %s", (cents, text) => expect(money(cents)).toBe(text));
       |                                                        ^
      9| });
     10|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed | 55 passed (56)
      Tests  1 failed | 527 passed (528)
   Start at  01:21:43
   Duration  36.90s (tests 39%, import 32%, environment 25%, setup 3%, transform 1%)

     Import  199 modules were evaluated 4587 times · 33.75s total, 32% of tracked time
             ~10.10s faster with isolate: false — shared modules are evaluated once per worker instead of once per file
             learn more: https://vitest.dev/guide/improving-performance#test-isolation


```

## Token Usage
6 requests, 201873 input tokens (160948 cached), 7942 output tokens, $0.2139
