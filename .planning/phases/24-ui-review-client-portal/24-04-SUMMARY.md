# Plan 24-04 Summary: Portal shell, sign-in, my details, appointments, downloads and dates

## Result
**Status**: Partial
**Wave**: 2
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-17

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 11 | 2.76 | 13.76 | mandatory |
| engineering-senior-developer | — | 15 | 1.81 | 16.81 | heuristic |
| testing-qa-verification-specialist | — | 12 | 1.85 | 13.85 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Split pages and build the shell (done)
- [x] Task 2: Dates, downloads, sign-in, my details, appointments (done)
- [x] Task 3: Tests (done)

## Files Modified
- `frontend/src/Portal.test.tsx`
- `frontend/src/PortalAppointments.test.tsx`
- `frontend/src/SettingsSplit.test.tsx`
- `frontend/src/api.ts`
- `frontend/src/pages/admin/settings/GeneralSettings.tsx`
- `frontend/src/portal/AppointmentsPage.tsx`
- `frontend/src/portal/DevicesPage.tsx`
- `frontend/src/portal/DownloadButton.tsx`
- `frontend/src/portal/ExportButton.tsx`
- `frontend/src/portal/InvoicePage.tsx`
- `frontend/src/portal/InvoicesPage.tsx`
- `frontend/src/portal/MyDetailsPage.tsx`
- `frontend/src/portal/PortalApp.tsx`
- `frontend/src/portal/PortalLogin.tsx`
- `frontend/src/portal/PortalShell.tsx`
- `frontend/src/portal/TicketPage.tsx`
- `frontend/src/portal/TicketsPage.tsx`
- `frontend/src/portal/appointments.ts`
- `frontend/src/portal/portalFormat.ts`

## Verification Results
2/2 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 0 | PASS |
| `cd frontend && npx vitest run src/Portal.test.tsx src/PortalAppointments.test.tsx src/SettingsSplit.test.tsx` | 0 | PASS |

## Key Decisions
- The shell's ⋯ menu holds Sign out on desktop and Theme plus Sign out on phones. Desktop has a separate sun/moon button.
- pDate treats a plain YYYY-MM-DD as written, so a zone never shifts it.
- The signed-in header shows the contact name only; the organization name was dropped to fit one row at 390 px.
- Signed-out pages use a plain wrapper with no header and no theme switch.
- The "Open a ticket" link on the empty Appointments state goes to /portal/tickets.

## Issues Encountered
- /home/user/custom-psa-nolegion/frontend/src/PortalPolish.test.tsx has 4 stale tests: the `?sso=denied` and `?sso=confirm` sign-in notices and the two My details tests. They expect the old Microsoft notice text. The `?sso=confirm` test now hits a Skeleton, which has role status, before the notice. The My details tests expect the old "Contact us to change your email" note, the old Title label and Save enabled without a change. I did not edit it because it is outside my files.
- The UI check ran against the dev server only, with no backend (502 on /api/v1/portal/me). It loaded only the signed-out error state, so the signed-in shell, phone layout and header fit at 390 px are not visually verified. I did not open the screenshots.

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | warning | out-of-scope-file | Who updates frontend/src/PortalPolish.test.tsx? Four tests there assert the old Microsoft denied notice text, the old My details labels and note, and Save enabled without a change. These behaviours were changed on purpose by this plan. | pending | INVALID: type "out-of-scope-file" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |

- #1 context: The file is not in files_modified and I did not touch it. It needs the new strings: "We could not sign you in with Microsoft. Use an email link instead, or contact your IT provider.", the "Job title" label, and a change before Save is enabled. It also needs a role=status query that skips the Skeleton and the empty SaveStatus live regions. Triad's post-run verification of PortalPolish will fail until this is done.

## Handoff Context
- **Key outputs**: frontend/src/Portal.test.tsx; frontend/src/PortalAppointments.test.tsx; frontend/src/SettingsSplit.test.tsx; frontend/src/api.ts; frontend/src/pages/admin/settings/GeneralSettings.tsx; frontend/src/portal/AppointmentsPage.tsx; frontend/src/portal/DevicesPage.tsx; frontend/src/portal/DownloadButton.tsx; frontend/src/portal/ExportButton.tsx; frontend/src/portal/InvoicePage.tsx; frontend/src/portal/InvoicesPage.tsx; frontend/src/portal/MyDetailsPage.tsx; frontend/src/portal/PortalApp.tsx; frontend/src/portal/PortalLogin.tsx; frontend/src/portal/PortalShell.tsx; frontend/src/portal/TicketPage.tsx; frontend/src/portal/TicketsPage.tsx; frontend/src/portal/appointments.ts; frontend/src/portal/portalFormat.ts
- **Decisions made**: The shell's ⋯ menu holds Sign out on desktop and Theme plus Sign out on phones. Desktop has a separate sun/moon button.; pDate treats a plain YYYY-MM-DD as written, so a zone never shifts it.; The signed-in header shows the contact name only; the organization name was dropped to fit one row at 390 px.; Signed-out pages use a plain wrapper with no header and no theme switch.; The "Open a ticket" link on the empty Appointments state goes to /portal/tickets.
- **Open questions**: (none)
- **Conventions established**: Pages are default exports in frontend/src/portal/*Page.tsx. InvoicesPage also exports `STATUS`.; Use `DownloadButton` with variant "menuitem" for the CSV and PDF items when 24-05 and 24-06 add them to the ⋯ menu. PortalShell takes only `{ me, children }` today and has no slot for extra menu items, so it will need one.; A Tickets page reads `location.state.denied` ("invoices" or "devices") and shows the toast. `useToast` does nothing outside a ToastProvider, so tests must wrap in `ToastProvider`.; Pages should render their own `PageHeader`. Tickets, Invoices and Devices do not yet.; `portalFormat.pDateTime` and `zoneNote` take `me.timezone`.

## Requirements Covered
(none)

## Token Usage
31 requests, 2179175 input tokens (2095079 cached), 24313 output tokens, $0.8724
