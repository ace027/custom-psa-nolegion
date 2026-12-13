---
phase: 20-ui-review-daily-service-desk
compacted: 2026-12-13
original_summaries: [20-01-SUMMARY.md, 20-02-SUMMARY.md, 20-03-SUMMARY.md, 20-04-SUMMARY.md, 20-05-SUMMARY.md, 20-06-SUMMARY.md, 20-07-SUMMARY.md, 20-08-SUMMARY.md, 20-09-SUMMARY.md, 20-10-SUMMARY.md]
requirements_satisfied: [R20-1, R20-2, R20-3, R20-4, R20-5, R20-6, R20-7, R20-8, R20-9, R20-10]
---

# Phase 20: UI review: daily service desk — Compacted Summary

## Deliverables
- 20-01 Reusable UI review capture spec (Complete)
- 20-02 Service desk findings and proposals (Complete with Warnings): .planning/designs/ui-review/20-service-desk.md, .planning/designs/ui-review/README.md
- 20-03 Shared UI kit for C1-C9 (Complete with Warnings): frontend/src/components/ConfirmInline.tsx, frontend/src/components/DataTable.tsx, frontend/src/components/FilePicker.tsx, frontend/src/components/FilterBar.tsx, frontend/src/components/Kit.test.tsx, frontend/src/components/PageHeader.tsx, frontend/src/components/SaveStatus.tsx, frontend/src/components/States.tsx, frontend/src/components/StatusBadge.tsx, frontend/src/components/Toast.tsx, frontend/src/components/useUrlState.ts, frontend/src/format.test.ts, frontend/src/format.ts, frontend/src/main.tsx, frontend/src/ui.tsx
- 20-04 App shell, palette and Clients rename (Complete)
- 20-05 Search page and richer search hits (Complete)
- 20-06 Tickets list and New ticket dialog (Complete)
- 20-07 Ticket detail layout and actions (Complete)
- 20-08 Dispatch board: To schedule panel and phone view (Complete)
- 20-09 On-call, Timesheet and Expenses (Complete)
- 20-10 Dashboard and final capture (Complete): docs/api/openapi.json, frontend/e2e/ui-review-groups.ts, frontend/e2e/ui-review.spec.ts, frontend/src/Dashboards.test.tsx, frontend/src/pages/Dashboard.tsx

## Decisions
- 20-01: The ticket-detail-note capture clicks the always-rendered "Add a note" textarea, because TicketDetail has no separate add-note control to open.
- 20-01: The search box has no label, so it is found by the CSS selector `main input`.
- 20-01: The phone nav capture clicks the "All pages" button, because the rail has no menu button.
- 20-02: I added a ninth convention the plan did not list, C9 (dates, times and durations), because the same page shows "5.67", "20" minutes, "6.00 h" and "5h 40m", and 
- 20-03: DataTable onSort receives the next Sort {key, dir}: a new column starts ascending, the same column flips.
- 20-05: SearchHit and SearchOut already lived in search_schemas.py, so I left the schema there.
- 20-07: The phone breakpoint for time cards is under 768 px using matchMedia, the same as TicketTable. jsdom has no matchMedia, so tests get the desktop table unless th
- 20-08: The unscheduled filter is built as a subclass of `Scope`, because `repo.list_tickets` (in repositories.py, outside this plan's files) accepts no extra filter cl
- 20-09: Phone layout is chosen by a local usePhone() hook (max-width 639px, desktop layout under jsdom), copied into Timesheet.tsx and Expenses.tsx because I may not ed
- 20-10: `ui.tsx` StatTile has no link support and I may not edit it, so Dashboard keeps a local `Tile` and adds ›.
- 20-10: Added local `pct()` (built on `fmtPercent`) and `usd()` helpers in Dashboard.tsx; the money rounding is a display-only choice.
- 20-10: The empty-SLA note "Nothing at risk." sits at the top of the My week card, because the tile row is in that card.

## Conventions and Open Questions
- 20-01 convention: To add a group for a later phase, add an entry to GROUPS in frontend/e2e/ui-review-groups.ts. Then run it with UI_REVIEW_GROUP=<name>.
- 20-01 convention: Screenshots and findings land in /home/user/custom-psa-nolegion/.triad/ui/review/<group>/.
- 20-01 convention: I did not run the service-desk-admin group.
- 20-02 convention: Proposals refer to C1-C9 in README.md. Agree those first in the session, then fill each page's Agreed line. Build plans 20-03 onward should come only from Agree
- 20-03 convention: Imports: `PageHeader`, `DataTable` (+ `Column`, `Sort`), `FilterBar`, `useUrlState`, `ConfirmInline`, `SaveStatus`, `StatusBadge` (+ `Tone`), `FilePicker` are d
- 20-04 convention: frontend/.triad/ is untracked and probably should not be committed.
- 20-05 convention: Plan 20-10 needs to regenerate docs/api/openapi.json, because the SearchHit and SearchOut fields changed and I did not edit that file.
- 20-05 convention: frontend/src/pages/Search.tsx adds local Hit and Result types on top of the api SearchHit type. Once openapi is regenerated, those can use the generated type.
- 20-07 convention: TicketDetailsPanel exports useAgreementOptions(orgId, current)
- 20-07 convention: TicketTimeCard uses it.
- 20-08 convention: `GET /tickets?unscheduled=true` is ready for plan 20-10 to add to docs/api/openapi.json.
- 20-09 convention: The now response type has no phone field, so OnCall.tsx reads it through a cast. The tel: link appears once the backend returns a phone.
- 20-10 convention: Escalation #1 (move the unscheduled filter from `_UnscheduledScope` into `repo.list_tickets`) is still open.
- 20-10 convention: Search.tsx can now use the generated SearchHit type instead of its local Hit and Result types.
- 20-10 convention: frontend/.triad/ and the repo-level .triad/ review output are untracked and should not be committed.

## Files Modified
| File | Change |
|------|--------|
| `.planning/designs/ui-review/20-service-desk.md` | 20-02: Service desk findings and proposals |
| `.planning/designs/ui-review/README.md` | 20-02: Service desk findings and proposals |
| `frontend/src/components/ConfirmInline.tsx` | 20-03: Shared UI kit for C1-C9 |
| `frontend/src/components/DataTable.tsx` | 20-03: Shared UI kit for C1-C9 |
| `frontend/src/components/FilePicker.tsx` | 20-03: Shared UI kit for C1-C9 |
| `frontend/src/components/FilterBar.tsx` | 20-03: Shared UI kit for C1-C9 |
| `frontend/src/components/Kit.test.tsx` | 20-03: Shared UI kit for C1-C9 |
| `frontend/src/components/PageHeader.tsx` | 20-03: Shared UI kit for C1-C9 |
| `frontend/src/components/SaveStatus.tsx` | 20-03: Shared UI kit for C1-C9 |
| `frontend/src/components/States.tsx` | 20-03: Shared UI kit for C1-C9 |
| `frontend/src/components/StatusBadge.tsx` | 20-03: Shared UI kit for C1-C9 |
| `frontend/src/components/Toast.tsx` | 20-03: Shared UI kit for C1-C9 |
| `frontend/src/components/useUrlState.ts` | 20-03: Shared UI kit for C1-C9 |
| `frontend/src/format.test.ts` | 20-03: Shared UI kit for C1-C9 |
| `frontend/src/format.ts` | 20-03: Shared UI kit for C1-C9 |
| `frontend/src/main.tsx` | 20-03: Shared UI kit for C1-C9 |
| `frontend/src/ui.tsx` | 20-03: Shared UI kit for C1-C9 |
| `docs/api/openapi.json` | 20-10: Dashboard and final capture |
| `frontend/e2e/ui-review-groups.ts` | 20-10: Dashboard and final capture |
| `frontend/e2e/ui-review.spec.ts` | 20-10: Dashboard and final capture |
| `frontend/src/Dashboards.test.tsx` | 20-10: Dashboard and final capture |
| `frontend/src/pages/Dashboard.tsx` | 20-10: Dashboard and final capture |

## Verification
- 20-01 (R20-1): 7/7 verification commands passed
- 20-02 (R20-2, R20-3): 8/8 verification commands passed
- 20-03 (R20-3): 4/4 verification commands passed
- 20-04 (R20-4): 7/7 verification commands passed
- 20-05 (R20-5): 5/5 verification commands passed
- 20-06 (R20-6): 4/4 verification commands passed
- 20-07 (R20-7): 3/3 verification commands passed
- 20-08 (R20-8): 5/5 verification commands passed
- 20-09 (R20-9): 6/6 verification commands passed
- 20-10 (R20-10): 6/6 verification commands passed

## Agents
- 20-01: engineering-frontend-developer
- 20-02: design-ui-designer
- 20-03: engineering-frontend-developer
- 20-04: engineering-frontend-developer
- 20-05: engineering-frontend-developer
- 20-06: engineering-frontend-developer
- 20-07: engineering-frontend-developer
- 20-08: engineering-frontend-developer
- 20-09: engineering-frontend-developer
- 20-10: engineering-frontend-developer

## Also Covered
- frontend/src/App.tsx
- frontend/src/nav/Rail.tsx
- frontend/src/nav/AllPages.tsx
- frontend/src/nav/CommandPalette.tsx
- frontend/src/nav/navConfig.ts
- frontend/src/nav/AdminLayout.tsx
- frontend/src/pages/TimerBar.tsx
- frontend/src/pages/Organizations.tsx
- frontend/src/pages/OrganizationDetail.tsx
- frontend/src/Navigation.test.tsx
- frontend/src/CommandPalette.test.tsx
- frontend/src/Bookmarks.test.tsx
- frontend/src/App.test.tsx
- frontend/e2e/palette.spec.ts
- frontend/src/Search.test.tsx
- backend/app/routers/search.py
- backend/app/search_schemas.py
- backend/tests/test_search.py
- frontend/src/pages/Tickets.tsx
- frontend/src/pages/TicketTable.tsx
- frontend/src/pages/NewTicketDialog.tsx
- frontend/src/Tickets.test.tsx
- frontend/src/pages/TicketDetail.tsx
- frontend/src/pages/TicketAppointmentsCard.tsx
- frontend/src/pages/HuduArticlesCard.tsx
- frontend/src/pages/TicketTimeCard.tsx
- frontend/src/pages/TicketDetailsPanel.tsx
- frontend/src/TicketDetail.test.tsx
- frontend/src/TicketLinks.test.tsx
- frontend/src/TicketAppointments.test.tsx
- frontend/src/HuduArticles.test.tsx
- frontend/src/pages/Dispatch.tsx
- frontend/src/scheduling/dispatch.css
- frontend/src/scheduling/ToSchedulePanel.tsx
- frontend/src/scheduling/BookingDialog.tsx
- frontend/src/Dispatch.test.tsx
- backend/app/routers/tickets.py
- backend/tests/test_ticket_unscheduled.py
- docs/SCHEDULING.md
- frontend/src/pages/OnCall.tsx
- frontend/src/OnCall.test.tsx
- frontend/src/pages/Timesheet.tsx
- frontend/src/Timesheet.test.tsx
- frontend/src/pages/Expenses.tsx
- frontend/src/Expenses.test.tsx
