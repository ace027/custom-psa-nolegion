# Plan 20-04 Summary: App shell, palette and Clients rename

## Result
**Status**: Partial
**Wave**: 1
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-13

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 11 | 1.63 | 12.629999999999999 | mandatory |
| testing-qa-verification-specialist | — | 20 | 1.46 | 21.46 | heuristic |
| engineering-senior-developer | — | 17 | 1.49 | 18.49 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Phone header, bookmarks, All pages, timer pill, rail labels (done)
- [x] Task 2: Clients rename (done)
- [x] Task 3: Palette live search, error boundary and browser test (done)

## Files Modified
- `frontend/e2e/palette.spec.ts`
- `frontend/src/App.test.tsx`
- `frontend/src/App.tsx`
- `frontend/src/Bookmarks.test.tsx`
- `frontend/src/CommandPalette.test.tsx`
- `frontend/src/Navigation.test.tsx`
- `frontend/src/nav/AllPages.tsx`
- `frontend/src/nav/CommandPalette.tsx`
- `frontend/src/nav/Rail.tsx`
- `frontend/src/nav/navConfig.ts`
- `frontend/src/pages/Organizations.tsx`
- `frontend/src/pages/TimerBar.tsx`

## Verification Results
7/7 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 0 | PASS |
| `cd frontend && npx vitest run` | 0 | PASS |
| `CHROMIUM_PATH=/opt/pw-browsers/chromium bash scripts/e2e.sh e2e/palette.spec.ts` | 0 | PASS |
| `cd frontend && npx vitest run src/Bookmarks.test.tsx src/App.test.tsx` | 0 | PASS |
| `cd frontend && npx vitest run src/Navigation.test.tsx` | 0 | PASS |
| `! grep -n '"Organizations"' frontend/src/nav/navConfig.ts` | 0 | PASS |
| `cd frontend && npx vitest run src/CommandPalette.test.tsx` | 0 | PASS |

## Key Decisions
- A page counts as a list page when the path equals the nav item's route. Everything deeper (tickets, clients, projects, settings sub-pages) gets no bookmark control.
- The pill's status region keeps `role="status"` and the name "Running timer" because `Phase2A.test.tsx` depends on it. It contains `#number` plus a screen-reader-only subject so the existing assertion still passes.
- The palette's wrapper div is `fixed` so that an `ErrorBoundary` fallback does not break the flex layout.
- The on-call widget is hidden below the `sm` breakpoint so the phone header stays one row.
- The header search icon's accessible name is "Search". The desktop box keeps "Go to (Ctrl K)", and the rail keeps "Go to".

## Issues Encountered
- `e2e/smoke.spec.ts` (outside my file list) still clicks the "Organizations" link and heading, so it will fail until updated to "Clients". It also uses `getByLabel("Organization")` on the Tickets page, which belongs to 20-03.
- `/tickets?new=1` is only a URL. The Tickets page (plan 20-03) must read it to open the New ticket dialog.
- `Kit.test.tsx` line 84 has a type error and belongs to another plan.

## Escalations
(none)

## Handoff Context
- **Key outputs**: frontend/e2e/palette.spec.ts; frontend/src/App.test.tsx; frontend/src/App.tsx; frontend/src/Bookmarks.test.tsx; frontend/src/CommandPalette.test.tsx; frontend/src/Navigation.test.tsx; frontend/src/nav/AllPages.tsx; frontend/src/nav/CommandPalette.tsx; frontend/src/nav/Rail.tsx; frontend/src/nav/navConfig.ts; frontend/src/pages/Organizations.tsx; frontend/src/pages/TimerBar.tsx
- **Decisions made**: A page counts as a list page when the path equals the nav item's route. Everything deeper (tickets, clients, projects, settings sub-pages) gets no bookmark control.; The pill's status region keeps `role="status"` and the name "Running timer" because `Phase2A.test.tsx` depends on it. It contains `#number` plus a screen-reader-only subject so the existing assertion still passes.; The palette's wrapper div is `fixed` so that an `ErrorBoundary` fallback does not break the flex layout.; The on-call widget is hidden below the `sm` breakpoint so the phone header stays one row.; The header search icon's accessible name is "Search". The desktop box keeps "Go to (Ctrl K)", and the rail keeps "Go to".
- **Open questions**: (none)
- **Conventions established**: The nav id `organizations` and route `/organizations` are unchanged; only the label is "Clients".; Search is now a nav item (id `search`, permission `ticket:read`).; The palette shares the query key `["search", q]` with the Search page.; Other pages still need their own "Organization" to "Client" text renames.

## Requirements Covered
- R20-4

## Token Usage
20 requests, 2067850 input tokens (1940260 cached), 24815 output tokens, $0.9552
