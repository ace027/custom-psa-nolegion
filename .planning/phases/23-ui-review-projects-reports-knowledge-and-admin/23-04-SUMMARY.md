# Plan 23-04 Summary: Shell: admin URLs and side list, menus, reports tabs, shared settings list, api types

## Result
**Status**: Partial
**Wave**: 1
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-17
**Failure Class**: BLOCKER — src/pages/ProjectDetail.tsx(328,51): error TS2345: Argument of type 'number | null' is not assignable to parameter of type 'number'.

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
- [x] Task 1: Admin routes, side list and settings index (done)
- [x] Task 2: Reports tabs, SettingsList, api types (done)
- [x] Task 3: Menus everywhere and tests (done)

## Files Modified
- `frontend/src/App.tsx`
- `frontend/src/Navigation.test.tsx`
- `frontend/src/SettingsSplit.test.tsx`
- `frontend/src/api.ts`
- `frontend/src/components/Kit.test.tsx`
- `frontend/src/components/SettingsList.tsx`
- `frontend/src/nav/AdminLayout.tsx`
- `frontend/src/nav/navConfig.ts`
- `frontend/src/pages/Settings.tsx`
- `frontend/src/pages/reports/ReportsTabs.tsx`

## Verification Results
3/4 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 1 | FAIL |
| `cd frontend && npx vitest run src/Navigation.test.tsx src/Bookmarks.test.tsx src/SettingsSplit.test.tsx src/CommandPalette.test.tsx src/App.test.tsx src/components/Kit.test.tsx` | 0 | PASS |
| `cd frontend && npx vitest run src/components/Kit.test.tsx` | 0 | PASS |
| `cd frontend && npx vitest run src/Navigation.test.tsx src/Bookmarks.test.tsx src/SettingsSplit.test.tsx src/CommandPalette.test.tsx src/App.test.tsx` | 0 | PASS |

## Key Decisions
- SettingsList takes two extra optional props, `isArchived` and `getKey`, because the listed interface gives no way to tell archived rows or to key rows with repeated names.
- `UserListItem` did not exist, so I added it as `User & { cost_rate_cents: number | null }`. `User` now also omits the two new Me fields.
- Setup moved to /admin/setup, with a /setup redirect.
- A manager hitting /api-keys now ends on /admin/settings (via /admin/api-keys, then the Admin index) instead of /dashboard. I updated that test.
- No test was added for the kbMoved toast; Toast is a no-op without a provider in the tests.

## Issues Encountered
- Typecheck is red until 23-03 fixes ProjectDetail.tsx for the nullable `cost_at_rates_cents` and `billed_cents`. `money()` takes `number`.
- Setup.test.tsx (outside my file list) builds `me` without onboarding_enabled, so its test fails. It needs `onboarding_enabled: true` on the admin `me`.
- BLOCKER: src/pages/ProjectDetail.tsx(328,51): error TS2345: Argument of type 'number | null' is not assignable to parameter of type 'number'.

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | warning | cross-plan dependency | Who updates src/pages/ProjectDetail.tsx (money fields can now be null) and src/pages/admin/Setup.test.tsx (needs me.onboarding_enabled)? | pending | INVALID: type "cross-plan dependency" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |
| 2 | blocker | quality | Resolve: src/pages/ProjectDetail.tsx(328,51): error TS2345: Argument of type 'number / null' is not assignable to parameter of type 'number'. | approved | Planning gap: 23-04 now owns minimal null handling in ProjectDetail.tsx so typecheck passes; 23-05 does the full rework. |

- #1 context: Both files are outside 23-04's write list. The plan's api.ts type change makes typecheck fail in ProjectDetail.tsx, and the new Setup gate fails Setup.test.tsx. 23-03 or the Setup plan should fix them before verification runs.
- #2 context: Verification failed (cd frontend && npm run typecheck); a BLOCKER is not auto-fixed.

## Handoff Context
- **Key outputs**: frontend/src/App.tsx; frontend/src/Navigation.test.tsx; frontend/src/SettingsSplit.test.tsx; frontend/src/api.ts; frontend/src/components/Kit.test.tsx; frontend/src/components/SettingsList.tsx; frontend/src/nav/AdminLayout.tsx; frontend/src/nav/navConfig.ts; frontend/src/pages/Settings.tsx; frontend/src/pages/reports/ReportsTabs.tsx
- **Decisions made**: SettingsList takes two extra optional props, `isArchived` and `getKey`, because the listed interface gives no way to tell archived rows or to key rows with repeated names.; `UserListItem` did not exist, so I added it as `User & { cost_rate_cents: number | null }`. `User` now also omits the two new Me fields.; Setup moved to /admin/setup, with a /setup redirect.; A manager hitting /api-keys now ends on /admin/settings (via /admin/api-keys, then the Admin index) instead of /dashboard. I updated that test.; No test was added for the kbMoved toast; Toast is a no-op without a provider in the tests.
- **Open questions**: (none)
- **Conventions established**: Report pages: `import { reportTabs } from "./ReportsTabs"` and pass `tabs={reportTabs}` to PageHeader.; Settings sub-pages can drop their own h1-level navigation; the Admin side list and the header breadcrumb now name the page.; Me.staff_emails_enabled is only a type for now; Profile (A2) can read it.; Old tests still visit /api-keys, /webhooks and the other old paths; they pass through the redirects.

## Requirements Covered
(none)

### Failed verification output
`cd frontend && npm run typecheck`
```

> psa-frontend@0.1.0 typecheck
> tsc --noEmit

src/pages/ProjectDetail.tsx(328,51): error TS2345: Argument of type 'number | null' is not assignable to parameter of type 'number'.
  Type 'null' is not assignable to type 'number'.
src/pages/ProjectDetail.tsx(336,34): error TS2345: Argument of type 'number | null' is not assignable to parameter of type 'number'.
  Type 'null' is not assignable to type 'number'.
src/pages/ProjectDetail.tsx(337,34): error TS2345: Argument of type 'number | null' is not assignable to parameter of type 'number'.
  Type 'null' is not assignable to type 'number'.

```

## Token Usage
24 requests, 2452344 input tokens (2323582 cached), 25200 output tokens, $1.0386
