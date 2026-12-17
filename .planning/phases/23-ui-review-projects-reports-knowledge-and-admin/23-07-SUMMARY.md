# Plan 23-07 Summary: Users, API keys, webhooks and automation

## Result
**Status**: Partial
**Wave**: 2
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-17

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 11 | 2.63 | 13.629999999999999 | mandatory |
| engineering-senior-developer | — | 23 | 1.7 | 24.7 | heuristic |
| testing-workflow-optimizer | — | 16 | 0 | 16 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Users and API keys (done)
- [x] Task 2: Webhooks and automation (done)
- [x] Task 3: Tests (done)

## Files Modified
- `frontend/src/ApiKeys.test.tsx`
- `frontend/src/Automation.test.tsx`
- `frontend/src/Phase1A.test.tsx`
- `frontend/src/Webhooks.test.tsx`
- `frontend/src/pages/ApiKeys.tsx`
- `frontend/src/pages/Automation.tsx`
- `frontend/src/pages/Users.tsx`
- `frontend/src/pages/Webhooks.tsx`
- `frontend/src/pages/permissionLabels.ts`

## Verification Results
2/2 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 0 | PASS |
| `cd frontend && npx vitest run src/ApiKeys.test.tsx src/Webhooks.test.tsx src/Automation.test.tsx src/Phase1A.test.tsx` | 0 | PASS |

## Key Decisions
- The API has no restore for rules, so Archive's Undo creates the rule again with a new id and fresh run counts (commented as a shortcut in Automation.tsx).
- Move up/down swaps the two rules' positions through PATCH. Rules that share a position are pulled apart by one.
- The row menu (RowMenu, itemCls) is imported from pages/procurement/Vendors.tsx, not copied.
- The header "Create key", "Add user" and "Add webhook" buttons hide while their panel is open, so each name is unique.
- The Users cost-rate panel still loads GET /users/{id}/cost-rate. The table value comes from the list's cost_rate_cents.
- Permission codes without a group show under "Other" in the key form.

## Issues Encountered
- ui-debug could not check the pages. The dev server has no backend (502 on /auth/me), so the pages never loaded. Run at 1280 and 390 px with report in /home/user/custom-psa-nolegion/.triad/ui/check/report.json; I did not look at the screenshots. The phone card layout and panels are untested in a browser.
- /home/user/custom-psa-nolegion/frontend/src/Dashboards.test.tsx (outside my file list) fails in "cost rate > loads and saves cents for an admin". It clicks a "Cost rate for Tom" button directly, and that action now sits behind ⋯ > "Set cost rate". Its fix is to open "Actions for Tom" and click the "Set cost rate" menuitem first.
- The other Dashboards failure (SLA row with n and a dash) is not from my files, so I left it.

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | warning | out-of-scope file | Update frontend/src/Dashboards.test.tsx so the cost-rate test opens the ⋯ menu before "Set cost rate". | pending | INVALID: type "out-of-scope file" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |

- #1 context: The file is not in this plan's files_modified. The Users page now exposes cost rate only through the row menu.

## Handoff Context
- **Key outputs**: frontend/src/ApiKeys.test.tsx; frontend/src/Automation.test.tsx; frontend/src/Phase1A.test.tsx; frontend/src/Webhooks.test.tsx; frontend/src/pages/ApiKeys.tsx; frontend/src/pages/Automation.tsx; frontend/src/pages/Users.tsx; frontend/src/pages/Webhooks.tsx; frontend/src/pages/permissionLabels.ts
- **Decisions made**: The API has no restore for rules, so Archive's Undo creates the rule again with a new id and fresh run counts (commented as a shortcut in Automation.tsx).; Move up/down swaps the two rules' positions through PATCH. Rules that share a position are pulled apart by one.; The row menu (RowMenu, itemCls) is imported from pages/procurement/Vendors.tsx, not copied.; The header "Create key", "Add user" and "Add webhook" buttons hide while their panel is open, so each name is unique.; The Users cost-rate panel still loads GET /users/{id}/cost-rate. The table value comes from the list's cost_rate_cents.; Permission codes without a group show under "Other" in the key form.
- **Open questions**: (none)
- **Conventions established**: ROLE_LABEL is exported from pages/Users.tsx.; KEY_FORBIDDEN, PERMISSION_GROUPS, PERMISSION_LABELS and summarizePermissions are exported from pages/permissionLabels.ts.; Tests that render pages using useToast must wrap them in ToastProvider, which only main.tsx provides.

## Requirements Covered
(none)

## Token Usage
32 requests, 2956161 input tokens (2826197 cached), 42485 output tokens, $1.3150
