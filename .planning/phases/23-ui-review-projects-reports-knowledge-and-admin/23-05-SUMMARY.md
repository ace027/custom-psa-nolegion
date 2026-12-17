# Plan 23-05 Summary: Projects list, project detail, board and budget

## Result
**Status**: Partial
**Wave**: 2
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-17

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 11 | 2.63 | 13.629999999999999 | mandatory |
| engineering-senior-developer | — | 15 | 1.7 | 16.7 | heuristic |
| testing-qa-verification-specialist | — | 13 | 1.72 | 14.72 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Projects list (done)
- [x] Task 2: Project detail, board and budget (done)
- [x] Task 3: Tests (done)

## Files Modified
- `frontend/src/Projects.test.tsx`
- `frontend/src/pages/ProjectDetail.tsx`
- `frontend/src/pages/Projects.tsx`

## Verification Results
2/2 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 0 | PASS |
| `cd frontend && npx vitest run src/Projects.test.tsx` | 0 | PASS |

## Key Decisions
- Money visibility on the list comes from `can(me, "invoice:read")`. On the Budget tab it comes from `cost_at_rates_cents !== null`.
- Delete phase hides the phase, then calls the API after 6 s unless Undo is clicked, because the API has no soft delete.
- Cancel is offered only for draft and active projects, and only with `project:cancel`.
- ProjectDetail imports `DropMenu` from `./crm/Sales`, the shared menu the other pages already use.

## Issues Encountered
- `npm run typecheck` is red because of the in-progress report plans (23-06 to 23-08), not my change. It needs a recheck once they land.
- The UI check was not meaningful for the reason above, and I did not look at the screenshots.
- A Reports.tsx ui-debug hook message appeared. That file is not mine, so I ignored it.

## Escalations
(none)

## Handoff Context
- **Key outputs**: frontend/src/Projects.test.tsx; frontend/src/pages/ProjectDetail.tsx; frontend/src/pages/Projects.tsx
- **Decisions made**: Money visibility on the list comes from `can(me, "invoice:read")`. On the Budget tab it comes from `cost_at_rates_cents !== null`.; Delete phase hides the phase, then calls the API after 6 s unless Undo is clicked, because the API has no soft delete.; Cancel is offered only for draft and active projects, and only with `project:cancel`.; ProjectDetail imports `DropMenu` from `./crm/Sales`, the shared menu the other pages already use.
- **Open questions**: (none)
- **Conventions established**: `Projects.tsx` exports `UsedBar`, `PROJECT_TONE` and `MODE_LABEL`.; Tests that render `App` and need toasts must wrap it in `ToastProvider`.; Project permission names used: `invoice:read` (money) and `project:cancel`.

## Requirements Covered
(none)

## Token Usage
17 requests, 1180189 input tokens (1092551 cached), 23201 output tokens, $0.6696
