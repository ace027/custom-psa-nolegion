# Plan 23-10 Summary: Settings: Mail and calendar, Billing, Portal, Sales

## Result
**Status**: Partial
**Wave**: 2
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-17

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 14 | 2.63 | 16.63 | mandatory |
| engineering-senior-developer | — | 18 | 1.7 | 19.7 | heuristic |
| engineering-rapid-prototyper | — | 16 | 0 | 16 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Template field, Mail and calendar, Portal (done)
- [x] Task 2: Billing and Sales (done)
- [x] Task 3: Tests (done)

## Files Modified
- `frontend/src/BillingSetup.test.tsx`
- `frontend/src/Crm.test.tsx`
- `frontend/src/OutlookSync.test.tsx`
- `frontend/src/PortalPolish.test.tsx`
- `frontend/src/Reminders.test.tsx`
- `frontend/src/pages/LateFeesCard.tsx`
- `frontend/src/pages/RemindersCard.tsx`
- `frontend/src/pages/admin/settings/BillingSettings.tsx`
- `frontend/src/pages/admin/settings/MailCalendarSettings.test.tsx`
- `frontend/src/pages/admin/settings/MailCalendarSettings.tsx`
- `frontend/src/pages/admin/settings/PortalSettings.tsx`
- `frontend/src/pages/admin/settings/SalesSettings.tsx`
- `frontend/src/pages/admin/settings/TemplateField.tsx`

## Verification Results
2/2 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 0 | PASS |
| `cd frontend && npx vitest run src/pages/admin/settings/MailCalendarSettings.test.tsx src/BillingSetup.test.tsx src/Reminders.test.tsx src/PortalPolish.test.tsx src/Crm.test.tsx src/OutlookSync.test.tsx` | 0 | PASS |

## Key Decisions
- Client-email switches save at once, and Save covers the fields. Turning off saves with no confirm. Turning on opens ConfirmInline with the rendered subject and body.
- Appointment emails and satisfaction surveys have no editable template, so their preview is a plain description of what the client gets.
- Sales stages: Archive and Restore map to active false/true. A "kind of the next new stage" select keeps Won and Lost stages creatable. Probability is edited through the ⋯ menu "Edit probability" with PercentInput.
- Move up/down swaps the two stages' positions. If two stages share a position, nothing visibly moves; this is marked with a shortcut comment in the code.
- The vite-env.d.ts change was not needed, because vite/client already declares ?raw.

## Issues Encountered
- Opening a setup guide with ?raw fails today, because Vite refuses files outside frontend/. I used a lazy import.meta.glob with a fallback line, "Open docs/MAIL_SETUP.md in the repository". The panel opens, but the guide text won't show.
- Two tests outside my write list now fail. OnCall.test.tsx expects the appointment-emails switch to patch at once, but it now asks for confirmation. SettingsSplit.test.tsx has hard-coded card titles that changed.
- SettingsSplit.test.tsx also has failures on /admin/settings/general (including the time zone save test). That page is not mine, and I did not check whether those failures come from 23-09.

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | warning | out-of-scope file / build config | Make docs/MAIL_SETUP.md and docs/CALENDAR_SETUP.md reachable by the frontend. Options: set server.fs.allow in frontend/vite.config.ts, and widen the Docker build context so docs/ is included, or copy the guides into frontend/src. | pending | INVALID: type "out-of-scope file / build config" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |
| 2 | warning | out-of-scope tests | Update frontend/src/OnCall.test.tsx (click "Turn on" after the switch) and frontend/src/SettingsSplit.test.tsx (expected card titles). | pending | INVALID: type "out-of-scope tests" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |

- #1 context: Both files are outside my list and I did not change them. frontend/Dockerfile likely builds from frontend/ only, which would hide docs/ in production too. Vitest reported "Denied ID .../docs/CALENDAR_SETUP.md?raw".
- #2 context: New titles. Mail: Mailbox connector, Staff email, Auto-acknowledgement and escalation, Appointment emails, Outlook calendar sync. Billing: Invoice email, Payment reminders, Statements, Late fees, Internal time categories, Mileage rate, Expense categories. Sales: Renewal reminders, Sales pipeline stages. These two files were not in my write list.

## Handoff Context
- **Key outputs**: frontend/src/BillingSetup.test.tsx; frontend/src/Crm.test.tsx; frontend/src/OutlookSync.test.tsx; frontend/src/PortalPolish.test.tsx; frontend/src/Reminders.test.tsx; frontend/src/pages/LateFeesCard.tsx; frontend/src/pages/RemindersCard.tsx; frontend/src/pages/admin/settings/BillingSettings.tsx; frontend/src/pages/admin/settings/MailCalendarSettings.test.tsx; frontend/src/pages/admin/settings/MailCalendarSettings.tsx; frontend/src/pages/admin/settings/PortalSettings.tsx; frontend/src/pages/admin/settings/SalesSettings.tsx; frontend/src/pages/admin/settings/TemplateField.tsx
- **Decisions made**: Client-email switches save at once, and Save covers the fields. Turning off saves with no confirm. Turning on opens ConfirmInline with the rendered subject and body.; Appointment emails and satisfaction surveys have no editable template, so their preview is a plain description of what the client gets.; Sales stages: Archive and Restore map to active false/true. A "kind of the next new stage" select keeps Won and Lost stages creatable. Probability is edited through the ⋯ menu "Edit probability" with PercentInput.; Move up/down swaps the two stages' positions. If two stages share a position, nothing visibly moves; this is marked with a shortcut comment in the code.; The vite-env.d.ts change was not needed, because vite/client already declares ?raw.
- **Open questions**: (none)
- **Conventions established**: Placeholder chips insert {{x}} everywhere. The server accepts both {x} and {{x}} (decision 7).; ClientEmailSwitch and useSettingsPatch in TemplateField.tsx can be reused for any client-facing email switch.; MailCalendarSettings still exports OutlookSyncCard and AppointmentEmailsCard for pages/Settings.tsx.; The reminder cards are named exports of RemindersCard.tsx.

## Requirements Covered
(none)

## Token Usage
32 requests, 2806751 input tokens (2687774 cached), 44036 output tokens, $1.2753
