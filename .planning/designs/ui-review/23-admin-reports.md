# Phase 23 review: projects, reports, knowledge and admin

These pages sit around the daily service desk. **Techs** run projects (tasks, phases, the board) and set their own email alerts on Profile. **The owner or a manager** reads the SLA, utilisation, aging and profitability reports, schedules them by email, and checks the audit log. **The admin** adds users and sets cost rates, sets up the app (ticket lists, SLA targets, mail, billing notices, portal, sales stages, company details), connects NinjaOne and Hudu, and manages automation rules, webhooks and API keys.

**How captured (2026-12-16).**
- `UI_REVIEW_GROUP=admin-reports` captured every page signed in as the demo admin (Ada, `admin@example.com`).
- `UI_REVIEW_GROUP=admin-reports-tech` captured the pages a tech can open (Terry Tech, `tech@example.com`): Projects, project detail and Profile. Techs do not hold `report:read`, so `/reports/*` sends them to the Dashboard. 23-01 dropped the tech SLA capture for that reason.
- Every page is at 1280 px and 390 px, on seeded demo data (see the [README](README.md) for the command). The capture never clicks save, send, run, delete, revoke, rotate, test-send or connect.
- Screenshots live in `.triad/ui/review/admin-reports/` and `.triad/ui/review/admin-reports-tech/` (not committed).

**Reading the screenshots.**
- Captures are full-page. The sticky header and the phone bottom bar are drawn where they sit in the first screen, so on long pages (Settings: Tickets, Billing, Mail; Audit log) the bottom bar covers content partway down. That comes from the screenshot method.
- **No screenshot.** API keys and Setup timed out (see their sections), so they are judged from `frontend/src/pages/ApiKeys.tsx` and `frontend/src/pages/admin/Setup.tsx`.
- **Not captured.** On project detail, only the Tasks tab was captured; Board and Budget are judged from the code. Seed gaps: no report schedules, webhooks, automation rules, integrations or API keys exist, so those lists show only their empty state.
- The audit log is 12,438 px tall at 1280 px (one page of 50 entries), so it was read in crops.

Proposals refer to the agreed conventions **C1-C9**, **B1-B6** and **S1-S3** in the [README](README.md), and to two new proposals, **A1-A2**, which the README adds for this group. A1-A2 are agreed first. The kit already exists in `frontend/src/components/` (`PageHeader`, `DataTable`, `FilterBar`, `useUrlState`, `Skeleton`/`EmptyState`/`ErrorState`, `ConfirmInline`, `Toast`, `SaveStatus`, `StatusBadge`, `Money`, `MoneyInput`, `PercentInput`, `Panel`) with `frontend/src/format.ts`. **Only two places in this group use any of it:** the Hudu articles card (`Skeleton`, `fmtDate`) and the Aging report (`Money`). Most proposals below mean "move this page onto the kit", plus the page-specific decisions.

Severity:
- **Broken:** does not work, loses data, or a reader is likely to misread a value.
- **Confusing:** works, but users misread it or slow down.
- **Polish:** looks or reads worse than it should.

**Checker:** clean on every captured page at both widths, for both users: no console errors or warnings, no page errors, no failed requests, no page overflow and no unnamed controls. Two pages failed: `/api-keys` (404 on `GET /api-keys`) and `/setup` (404 on `GET /api/v1/onboarding/status`). Overflow reported below happens *inside* cards and tables, which the checker does not measure.

---

## Projects (/projects)

**Used for:** the list of client projects with status, billing mode and budget use, and creating a project. Techs and admins both use it.

**Screens:**
- admin: [projects-1280](../../../.triad/ui/review/admin-reports/projects-1280.png), [projects-390](../../../.triad/ui/review/admin-reports/projects-390.png)
- tech: [projects-1280 (tech)](../../../.triad/ui/review/admin-reports-tech/projects-1280.png), [projects-390 (tech)](../../../.triad/ui/review/admin-reports-tech/projects-390.png)

**Works well:**
- The table says what matters: name (link), client, status, mode, budget or fee, actual hours and remaining.
- Money is right-aligned, and "—" stands for "no value applies" on a fixed-fee project's Remaining, as B1 asks.
- The tech's create form leaves out Billing mode, so a tech cannot set how a project bills.

**Issues:**

- **I1 (Confusing).** "New project" is an always-open card under the list, with six fields and a filled "Create project" button. On a phone the list is pushed up but the form fills the next 600 px, and the bottom bar covers its middle (C1, B4).
- **I2 (Broken, at 390 px).** The table is cut after Mode ("Time & materi…"): Budget, Actual and Remaining are off screen. Names wrap onto three lines ("Microsoft / 365 / migration") (C2, C7).
- **I3 (Polish).** Status is plain text ("Active"); "Actual" mixes units with Budget ("5.0 h" next to "$1,000.00") and uses decimal hours (C8, C9). Each row's budget loads on its own and shows "…" until it arrives (C4).
- **I4 (Polish).** Client and Status filters are not in the URL and have no Reset (C3). Date pickers show "mm/dd/yyyy" (C9).

**Proposals:**

- **I1.** **A (Recommended).** "New project" becomes the `PageHeader` action (C1 A), opening the form in a panel, full screen on phones (B4 pattern). After saving, go to the new project with a toast. Trade-off: one click before typing.
- **I2-I3.**
  - **A (Recommended).** `DataTable` with a sticky Name column (C2 A); Status as a `StatusBadge` (Active → info · On hold → warning · Completed → success · Cancelled → neutral); Actual as "5h 00m" (C9 A); a `Skeleton` cell while a budget loads. Add a "Used" column with a thin bar (actual against budget) so over-budget projects stand out. Trade-off: one more column.
  - **B.** As A without the Used bar. Trade-off: less to build, and budget use stays a mental sum.
- **I4.** **A (Recommended).** `FilterBar` with Client and Status in the URL (C3 A) and C9 date pickers. Trade-off: none.

**Agreed (2026-12-16):** I1 A, I2-I3 A with the 'Used' bar, I4 A.

## Project detail (/projects/:id)

**Used for:** one project's tasks (each a ticket), phases, dependencies, the board and the budget; putting the project on hold, completing or cancelling it.

**Screens:**
- admin: [project-detail-1280](../../../.triad/ui/review/admin-reports/project-detail-1280.png), [project-detail-390](../../../.triad/ui/review/admin-reports/project-detail-390.png)
- tech: [project-detail-1280 (tech)](../../../.triad/ui/review/admin-reports-tech/project-detail-1280.png), [project-detail-390 (tech)](../../../.triad/ui/review/admin-reports-tech/project-detail-390.png)

**Works well:**
- The header gives the essentials in one line: "Active · Time & materials · 0/3 tasks done", with the description under it.
- Dependencies are visible: "Blocked" in an amber pill plus "Depends on #10010".
- Each task shows its owner and "2.0 h / 4.0 h" (logged against estimate). Edit buttons carry the task number for screen readers.
- Cancel asks first and says it cannot be undone.

**Issues:**

- **I1 (Confusing).** The header has three status buttons and no primary action. "Put on hold", "Complete" and "Cancel project" (danger) sit side by side under the description. Cancel uses `window.confirm`, and "Delete phase" too (C1, C5).
- **I2 (Confusing).** "Add task" and "Add phase" are two secondary buttons above the list, and one of them is drawn in a pressed grey (focus or hover state left from the page load) in both captures. Neither says which phase a task goes into (C5).
- **I3 (Polish).** Task status shows as grey "(New)" in brackets beside the subject; "Blocked" is the only badge. Hours are decimal ("2.0 h / 2.0 h") (C8, C9).
- **I4 (Polish).** The breadcrumb says "Service desk › Projects" and a second, page-level trail "Projects / Fabrikam Engineering" sits above the title. That is two trails with different separators (C1).
- **I5 (Polish, from the code).** The Tasks, Board and Budget tabs live in page memory (`useState` in `ProjectDetail.tsx`), not the URL, so a link to the budget cannot be shared (S1).

**Proposals:**

- **I1.**
  - **A (Recommended).** `PageHeader` (C1 A) with "← Projects" above, the project name as title, the status line as subtitle (with a `StatusBadge`), and **one** primary action that depends on the state: "Complete project" while active, "Resume" while on hold. "Put on hold" and "Cancel project" go into a "⋯" menu beside it; Cancel uses `ConfirmInline` ("Cancel Microsoft 365 migration? A cancelled project cannot be reopened. Its 3 tasks stay open."). Delete phase uses an Undo toast (C5 A). Trade-off: hold and cancel are one tap further away.
  - **B.** Keep three buttons, replace `window.confirm` with `ConfirmInline`. Trade-off: smallest change, and the header still has no main action.
- **I2.** **A (Recommended).** Each phase card gets its own "Add task" text action in its header (so the phase is implied), and "Add phase" sits under the last phase. Both open inline forms. Trade-off: none.
- **I3.** **A (Recommended).** Task status as a `StatusBadge` after the subject, flags ("Blocked") beside it (C8 A); hours as "2h 00m / 4h 00m" (C9 A). On phones each task is a card with the Edit action as "⋯" (C7 A). Trade-off: none.
- **I4-I5.** **A (Recommended).** One trail only: the client link moves into the subtitle ("Fabrikam Engineering · Active · Time & materials · 0/3 tasks done"). Tabs Tasks · Board · Budget each get a URL (`?tab=board` or `/projects/2/board`) (S1 A). Trade-off: none.

**Agreed (2026-12-16):** I1 A (one state-based primary action, hold/cancel in ⋯, Cancel via ConfirmInline, Delete phase with Undo), I2 A, I3 A, I4-I5 A.

## SLA report (/reports/sla)

**Used for:** how many tickets met their first-response and resolution targets in a date range, by priority (or another grouping), with p50 and p90 times, and a CSV.

**Screens:**
- [reports-sla-1280](../../../.triad/ui/review/admin-reports/reports-sla-1280.png), [reports-sla-390](../../../.triad/ui/review/admin-reports/reports-sla-390.png)

**Works well:**
- The footnote explains the maths: only met and breached tickets count (n), pending and no-SLA tickets are left out, durations are business time.
- Each "Met %" has its n beside it, and a bar.
- The table sits in its own scroll box with a caption, and Total is a bold row.

**Issues:**

- **I1 (Broken, at 1280 px).** The table is 70 rem wide inside a 1,135 px card, so the Resolution p90 column is hidden off the right edge with no shadow or scroll cue. On a phone only Priority, Tickets and Met % show (C2, C7).
- **I2 (Confusing).** Row labels are upper-case codes ("URGENT", "HIGH", "NORMAL", "TOTAL"); "100.00% (n=1)" carries two decimals; empty cells are a hyphen "-" (S3, B1 for zero and no value, C9).
- **I3 (Polish).** Title "SLA performance" vs breadcrumb "SLA report"; the card title "Tickets created in range" repeats the filter. "Download CSV" is a text link at the card's top right (C1).
- **I4 (Polish).** From, To and Group by are not in the URL, have no presets ("Last month") and show "12/01/2026" (C3, C9). Changing a date fades the table (`opacity-60`) with no other sign it is loading (C4).

**Proposals:**

- **I1-I4.** **A (Recommended).** Apply A2 (report pages): `PageHeader` "SLA report" with "Download CSV" as its action; a `FilterBar` with a period preset and From/To in the URL; `DataTable` with the sticky first column and a scroll shadow so p90 is clearly one swipe away. Labels through S3 ("Urgent"); percentages "100 %" with n as a muted second line ("of 1"); "—" where no value applies. Trade-off: none beyond A2.
- **I1, alternative. B.** Split the table into two cards, First response and Resolution, each 7 columns wide, so nothing scrolls at 1280 px. Trade-off: two tables to compare instead of one row.

**Agreed (2026-12-16):** A (A2 layout, one table with sticky Priority column and scroll shadow).

## Utilisation report (/reports/utilisation)

**Used for:** each technician's capacity, logged, billable and automation time in a range, with utilisation and billable percentages.

**Screens:**
- [reports-utilisation-1280](../../../.triad/ui/review/admin-reports/reports-utilisation-1280.png), [reports-utilisation-390](../../../.triad/ui/review/admin-reports/reports-utilisation-390.png)

**Works well:**
- The footnote says what capacity is (working hours minus holidays and time off) and that billable counts billable ticket time only.
- Durations already read "108h 00m" (C9 A), right-aligned.
- Automation time is shown but kept out of utilisation, with a hover note.

**Issues:**

- **I1 (Confusing).** "(n=6480)" next to every percentage is capacity in minutes, with no unit; the Team row reads "(n=12960)". A reader cannot tell 6480 is 108 hours (B1, C9).
- **I2 (Polish).** Technician names are in capitals ("ADA ADMIN", "TERRY TECH"), styled like headers. Percentages carry two decimals ("5.25%").
- **I3 (Polish).** At 390 px only Technician, Capacity, Logged and Billable show; Automation, Utilisation and Billable % are off screen (C2, C7).
- **I4 (Polish).** Same filter and header issues as SLA I3-I4.

**Proposals:**

- **I1-I4.** **A (Recommended).** A2 for header, filters and CSV. Drop "(n=…)": capacity is already its own column. Names in normal case; percentages with one decimal ("5.3 %"); `DataTable` with a sticky Technician column. Trade-off: none.
- **I1, alternative. B.** Keep n but say it: "of 108h 00m". Trade-off: repeats the Capacity column.

**Agreed (2026-12-16):** A (drop '(n=…)', normal-case names, one decimal, sticky Technician column).

## Aging report (/reports/aging)

**Used for:** open balances by client in past-due buckets, for export and history. Receivables is where they are worked.

**Screens:**
- [reports-aging-1280](../../../.triad/ui/review/admin-reports/reports-aging-1280.png), [reports-aging-390](../../../.triad/ui/review/admin-reports/reports-aging-390.png)

**Works well:**
- The subtitle points to where work happens: "The same balances, for export and history. Work these on Receivables".
- Money follows B1 already: "$0.00" for real zeros, right-aligned, a Total row. It is the only page here using the kit's `Money`.
- "Always as of today; there is no date range" stops anyone hunting for a filter.

**Issues:**

- **I1 (Polish).** Client names are in capitals ("CONTOSO DENTAL"), and the zeros are full black, the same weight as real balances (B1 asks for light grey).
- **I2 (Polish).** "Open balances as of 2026-12-16" is an ISO date; on a phone it breaks as "2026- / 12-16" (B6).
- **I3 (Polish).** At 390 px only Client and Current fit; the overdue buckets are cut (C2, C7). "Overdue/open" reads "1/1" like a date.

**Proposals:**

- **I1-I3.** **A (Recommended).** A2 header ("Aging report", CSV action, subtitle "As of Wed 16 Dec 2026 · Work these on Receivables"); `DataTable` with a sticky Client column; grey zeros (B1 A); names in normal case; "Overdue/open" becomes two columns, "Invoices" and "Overdue". Trade-off: none.

**Agreed (2026-12-16):** A.

## Profitability report (/reports/profitability)

**Used for:** revenue against labour, goods and expense cost per client or per agreement, with margin, time logged by people without a cost rate, and charges without a cost.

**Screens:**
- [reports-profitability-1280](../../../.triad/ui/review/admin-reports/reports-profitability-1280.png), [reports-profitability-390](../../../.triad/ui/review/admin-reports/reports-profitability-390.png)

**Works well:**
- The footnote is honest about the gaps: revenue is finalized invoices excluding tax; time by someone with no cost rate counts as $0 and is listed separately, with a link to Users.
- "No cost rate" time is amber, so a missing rate is hard to miss.
- A true minus on the negative margin ("−$1,440.00").

**Issues:**

- **I1 (Confusing).** With every technician missing a cost rate, Labour is $0.00 on every row and the margin looks better than it is. The amber "5h 40m" in a column at the far right is the only hint. The report does not say up front "Labour is incomplete" (see Out of scope, item 4, for the figures).
- **I2 (Polish).** Client names in capitals; "Margin %" shows "-" for no value; zeros in full black (B1). "Charges w/o cost" abbreviates.
- **I3 (Polish).** Client / Agreement is a pair of radio buttons under the dates, not a select like SLA's Group by (C3).
- **I4 (Polish).** At 390 px only Client, Revenue and Labour fit (C2, C7). Same header and filter issues as SLA I3-I4.

**Proposals:**

- **I1.**
  - **A (Recommended).** When any time in the range has no cost rate, an amber line above the table: "5h 40m of time has no cost rate, so labour and margin are understated. Set cost rates in Users." The column stays. Trade-off: none.
  - **B.** Keep the footnote only and move "No cost rate" next to Labour. Trade-off: still easy to miss.
- **I2-I4.** **A (Recommended).** A2 header and filters with "Group by: Client / Agreement" as a select in the `FilterBar`; `DataTable` with a sticky first column; B1 zeros and "—"; "Charges without cost" in full; names in normal case. Trade-off: none.

**Agreed (2026-12-16):** I1 A (amber line when time has no cost rate), I2-I4 A. Goods cost keeps counting on delivery; add a note under the table: 'Goods delivered but not yet invoiced lower the margin until billed.'

## Report schedules (/reports/schedules)

**Used for:** emailing a report as a CSV once a week or month to staff who hold `report:read`.

**Screens:**
- [reports-schedules-1280](../../../.triad/ui/review/admin-reports/reports-schedules-1280.png), [reports-schedules-390](../../../.triad/ui/review/admin-reports/reports-schedules-390.png)

**Checker:** clean. No schedule is seeded, so the table and the form are judged from the code.

**Works well:**
- The intro says what is sent, to whom and which period ("Weekly reports cover the previous Monday to Sunday"), and that schedules are deactivated, not deleted.
- "New schedule" is a filled button near the top, close to C1.

**Issues:**

- **I1 (Confusing).** The intro names a permission code: "to staff who hold report:read". Nobody outside the code knows which people that is (S3).
- **I2 (Polish).** "New schedule" sits under the intro, not in the header line (C1). The empty line has no action (C4).
- **I3 (Polish).** "Day of month (1-28)" puts the rule in the label (C6).

**Proposals:**

- **I1.** **A (Recommended).** Name the people: "…to everyone who can see reports (admins, managers and billing: 3 people)". The count comes from the users list. Trade-off: one small query. **B.** Name the roles only, without a count. Trade-off: no query.
- **I2-I3.** **A (Recommended).** `PageHeader` "Report schedules" with "New schedule" as its action, the form in a panel (B4 pattern); empty state "No scheduled reports yet." plus "New schedule" (C4 A); the 1-28 rule as a hint under the field (C6 A). Trade-off: none.

**Agreed (2026-12-16):** I1 A (name the people with a count), I2-I3 A.

## Audit log (/audit)

**Used for:** who changed what and when, filtered by person, record type, date and action, with the raw record on request.

**Screens:**
- [audit-1280](../../../.triad/ui/review/admin-reports/audit-1280.png) (12,438 px tall), [audit-390](../../../.triad/ui/review/admin-reports/audit-390.png) (14,182 px tall)

**Works well:**
- Each entry starts with a sentence ("Ada Admin created purchase order #1 for Contoso Dental"), then the action code in mono, then the changed fields as "before → after".
- "Show raw" keeps the full record one click away without cluttering the list.
- Paging says where you are ("1–50 of 90") with Newer / Older.

**Issues:**

- **I1 (Confusing).** Create entries list every field as "(empty) → value", and many values are raw ids or codes: "created by: (empty) → 1", "organization id: (empty) → 1", "status: (empty) → draft", "sla resolution due: … → 2026-12-18T21:40:29.002288+00:00", and a JSON blob for a quote snapshot. One page of 50 entries is 12,400 px tall (S3, C9).
- **I2 (Polish).** Some sentences read as code: "Ada Admin link quote opportunity #1", "signed in (auth)". Times are "12/16/2026, 3:40:35 PM" (C9).
- **I3 (Polish).** "Reset filters" shows even when nothing is filtered. On a phone the five filters stack and fill the first screen (C3).
- **I4 (Polish).** "Action starts with" asks for a code prefix ("ticket.") that users cannot know.

**Proposals:**

- **I1.**
  - **A (Recommended).** Each entry is one compact row: time (relative, full date on hover, C9 A) · person · sentence. The field changes fold under a "3 changes" toggle. For creates, show only "Created with: name, status Draft, client Contoso Dental" (non-empty fields, ids replaced by names where the API already returns them, codes through S3 labels). Raw JSON stays behind "Show raw". Trade-off: names for ids may need the API to resolve them; the build plan checks.
  - **B.** Keep the layout, hide "(empty) →" on creates and collapse entries longer than five lines. Trade-off: smaller change, still long.
- **I2.** **A (Recommended).** Past-tense verbs from a label map ("linked a quote to opportunity #1", "signed in") (S3 A). Trade-off: a map per action, set once.
- **I3-I4.** **A (Recommended).** `FilterBar` (C3 A): Person, Record type and a period in the row; "Action" becomes a select of known actions under "Filters (n)" on phones; Reset only when changed. Trade-off: the action list comes from a fixed list in the frontend or an API call.

**Agreed (2026-12-16):** I1 A, I2 A, I3-I4 A.

## Users (/admin/users)

**Used for:** adding staff before their first Microsoft sign-in, setting roles, deactivating, and setting each person's cost rate (used by the profitability report).

**Screens:**
- [admin-users-1280](../../../.triad/ui/review/admin-reports/admin-users-1280.png), [admin-users-390](../../../.triad/ui/review/admin-reports/admin-users-390.png)

**Works well:**
- The intro explains sign-in: "Staff sign in with Microsoft Entra ID, but only after an admin has added them here."
- The role picker in the add form describes the chosen role ("tech: Tickets, time, schedule, quotes and parts on tickets; no invoices or purchasing").
- You cannot change your own role or deactivate yourself (Ada's row has no controls).

**Issues:**

- **I1 (Broken, at 390 px).** The table squeezes: the role selects shrink to an empty 40 px box with no visible value, Ada's row reads "adminyes", and "Cost rate" is off screen (C2, C7).
- **I2 (Confusing).** Role changes save silently on change, and "Deactivate" acts on one click. Both change what a person can do at once (C5, C6). The Active column holds "yes" for Ada but a Deactivate button for everyone else, so the column mixes a value and an action.
- **I3 (Polish).** Roles are codes ("read_only", "billing"); "Pre-provision user" is jargon; the add form sits under the table, always open (S3, C1, B4).
- **I4 (Confusing).** "Cost rate" opens a form for a money value, with no sign in the table of who has one. Profitability depends on it (see Profitability I1).

**Proposals:**

- **I1-I3.**
  - **A (Recommended).** `PageHeader` "Users" with "Add user" as its action (panel, B4 pattern). `DataTable`: Name · Email · Role (`StatusBadge`-style label: Admin, Manager, Tech, Billing, Read only) · Status (Active / Deactivated badge) · Cost rate ("$45.00 / h" or "Not set" in amber) · "⋯" (Change role, Set cost rate, Deactivate). Role change and Deactivate use `ConfirmInline` naming the effect ("Make Bo Billing a Tech? Bo loses access to invoices and payments."). On phones, cards. Trade-off: role is one tap further away.
  - **B.** Keep inline role selects but add `SaveStatus` and an Undo toast; Deactivate gets `ConfirmInline`. Trade-off: less change, and the phone table still breaks.
- **I4.** **A (Recommended).** The Cost rate column (above) shows the value or "Not set"; the form uses a B5 money input ("$ … / h"). Trade-off: none. Who may see cost rates is in Out of scope, item 5.

**Agreed (2026-12-16):** I1-I3 A (DataTable with ⋯, ConfirmInline on role change and Deactivate, cards on phones), I4 A.

## Settings

Eight pages: the Settings index and seven sub-pages, each a tab. The admin sees all seven; a manager (`service:configure`) sees Tickets and Scheduling.

**Shared issues on every settings page:**
- **SI1 (Confusing).** Three navigation levels on one screen: the rail, the Admin sub-nav (Users, Setup, Settings, Integrations…) and the Settings tabs (Tickets, Scheduling…). On a phone the two link rows wrap to five lines (Users … Audit log, then Tickets … General) before the title (S1).
- **SI2 (Confusing).** The breadcrumb always says "Admin › Settings", never the sub-page, and the bookmark star disappears on sub-pages.
- **SI3 (Confusing).** Saving is different per card (C6, B5):
  - forms show "Save" only after a change and then hide it again with no "Saved" (General, Sales, Mileage);
  - checkboxes save on tick with no feedback (Portal, Outlook sync, appointment emails, sales stage Active);
  - rows "Archive" on one click and turn struck through (every list).
- **SI4 (Polish).** Every list card ends with its own filled "Add" button, so Tickets has six filled primary buttons on one page (C5).

**Proposals for SI1-SI4:**
- **SI1-SI2.**
  - **A (Recommended).** Admin pages use one level of navigation. The Admin sub-nav is the only side list, and Settings' seven sub-pages become entries in it, indented under "Settings" (Settings › Tickets, Scheduling, Mail and calendar, Billing, Portal, Sales, General). The tab row goes. The breadcrumb names the page ("Admin › Settings › Tickets"), and on phones the whole list becomes one select ("Admin: Settings › Tickets ▾") (S1 A). Trade-off: a taller side list (15 entries).
  - **B.** Keep the Settings tabs and drop the Admin sub-nav on settings pages; the rail and breadcrumb lead back. Trade-off: two different admin layouts.
- **SI3-SI4.** **A (Recommended).** Apply A1 (settings lists and forms). Trade-off: none beyond A1.

**Agreed (shared SI1-SI4, 2026-12-16):** SI1-SI2 A (one Admin side list with Settings sub-pages indented; tab row removed; breadcrumb names the page; one select on phones), SI3-SI4 A (A1).

### Settings index (/admin/settings)

**Screens:** [settings-1280](../../../.triad/ui/review/admin-reports/settings-1280.png), [settings-390](../../../.triad/ui/review/admin-reports/settings-390.png)

**Works well:** seven cards, each naming what is inside ("Queues, categories, work types, priorities and SLA targets…"). The same text is used by the command palette.

**Issues:**
- **I1 (Polish).** The tab row above the title and the cards below list the same seven pages twice.
- **I2 (Confusing).** Nothing shows what needs attention. Mail "Not configured" and "Worker last seen: never" are only seen by opening Mail and calendar.

**Proposals:**
- **I1-I2.** **A (Recommended).** With SI1 A the tabs go, so the cards are the only list. Each card can carry one status badge where it matters ("Not configured" warning on Mail; "Off" on Portal). Trade-off: the index reads two status endpoints. **B.** Drop the index; /admin/settings opens Tickets. Trade-off: loses the one-line descriptions.

**Agreed (2026-12-16):** A (cards with a status badge where it matters).

### Tickets (/admin/settings/tickets)

**Screens:** [settings-tickets-1280](../../../.triad/ui/review/admin-reports/settings-tickets-1280.png) (2,461 px), [settings-tickets-390](../../../.triad/ui/review/admin-reports/settings-tickets-390.png) (3,197 px)

**Works well:** statuses explain how they behave ("Waiting on customer pauses the SLA clock (waiting)"); the intro on ticket types says fields are hidden, never deleted; the default queue and priority are marked.

**Issues:**
- **I1 (Broken, at 390 px).** The SLA targets table overflows its card: "Make default" is cut to "Make / defaul". "Normal default3" runs together.
- **I2 (Confusing).** SLA targets are bare minutes in 290 px inputs ("1440", "4320") under "(business minutes)". 4320 minutes is three business days at 24 h, or nine at 8 h; nobody reads that at a glance.
- **I3 (Confusing).** Rename for statuses, types and fields uses `window.prompt` (C5).
- **I4 (Polish).** A 2,461 px page of seven cards; the "Behaves like" select reads "open (counts as Open)" (S3).

**Proposals:**
- **I1-I2.** **A (Recommended).** A1 list rows; SLA targets as a small `DataTable` (Priority · First response · Resolution · ⋯), each target edited as hours and minutes ("4h 00m") with the business-hours equivalent beside it ("≈ 3 business days"). Trade-off: a duration input. **B.** Keep minutes, narrow the inputs and add "min" as a suffix. Trade-off: still minutes.
- **I3.** **A (Recommended).** Rename edits the name in place (Edit → Save / Cancel) (A1). Trade-off: none.
- **I4.** **A (Recommended).** An in-page index at the top (Queues · Categories · Work types · Priorities · Statuses · Types · Canned responses) linking to each card; S3 labels. Trade-off: none.

**Agreed (2026-12-16):** I1-I2 A (SLA targets as '4h 00m' with business-days equivalent), I3 A, I4 A.

### Scheduling (/admin/settings/scheduling)

**Screens:** [settings-scheduling-1280](../../../.triad/ui/review/admin-reports/settings-scheduling-1280.png), [settings-scheduling-390](../../../.triad/ui/review/admin-reports/settings-scheduling-390.png)

**Works well:** the intro states the rule (closed days stop the SLA clock, half days run shortened hours) and its limit (existing due dates keep until recomputed).

**Issues:**
- **I1 (Polish).** One card with one list; "No holidays yet." offers no shortcut such as "Add next year's public holidays".
- **I2 (Polish).** Date picker "mm/dd/yyyy" (C9).

**Proposals:**
- **I1-I2.** **A (Recommended).** A1 list with C9 dates ("Fri 25 Dec 2026 · Christmas Day · Closed"); the add row as in A1. Trade-off: none. **B.** A plus a "Copy last year's holidays" action. Trade-off: one more endpoint.

**Agreed (2026-12-16):** A (no copy-last-year action).

### Mail and calendar (/admin/settings/mail)

**Screens:** [settings-mail-1280](../../../.triad/ui/review/admin-reports/settings-mail-1280.png) (1,509 px), [settings-mail-390](../../../.triad/ui/review/admin-reports/settings-mail-390.png)

**Works well:** the mailbox status block shows health at a glance (status, last poll, worker last seen, outbound pending/failed). Each switch says what it sends and its limits ("at most 3 per address per day; one per ticket").

**Issues:**
- **I1 (Confusing).** Status uses coloured words only ("Not configured" orange, "never (is the worker container running?)" red), with a question to the reader instead of a next step (C8).
- **I2 (Confusing).** Help points to repository files ("see docs/MAIL_SETUP.md", "docs/CALENDAR_SETUP.md") that an admin in the browser cannot open.
- **I3 (Confusing).** Placeholders differ from Tickets settings: here `{ticket_number}`, in canned responses `{{ticket_number}}`.
- **I4 (Polish).** No visible save for subject, message and escalation address; checkboxes save on tick (SI3).

**Proposals:**
- **I1-I2.** **A (Recommended).** Status as `StatusBadge` (Connected → success, Not configured → warning, Worker not running → danger) with one line saying what to do ("The background worker has not checked in. Ask whoever runs the server to start it."). Links to the setup guides go to a page the app serves, or to Setup. Trade-off: the guides must be reachable from the app; the build plan checks how. **B.** Badges only, keep the doc paths. Trade-off: still points to files.
- **I3.** **A (Recommended).** One placeholder style across the app, shown as insertable chips under each template field. Which style wins (single or double braces) is a server question, listed in Out of scope, item 7. Trade-off: none here.
- **I4.** **A (Recommended).** A1 forms. Trade-off: none.

**Agreed (2026-12-16):** I1-I2 A (badges plus a next step; setup guides reachable from the app), I3 A (chips inserting {{x}}; the server accepts both {x} and {{x}}), I4 A. Turning a client-email switch on shows an inline confirm with a rendered preview.

### Billing (/admin/settings/billing)

**Screens:** [settings-billing-1280](../../../.triad/ui/review/admin-reports/settings-billing-1280.png) (2,208 px), [settings-billing-390](../../../.triad/ui/review/admin-reports/settings-billing-390.png) (3,054 px)

**Works well:** "Nothing here sends by itself" and "Nothing is charged by itself" open the two money cards. The reminder schedule folds into four rows ("Follow-up · 15 days past due").

**Issues:**
- **I1 (Confusing).** The first card is a three-column grid mixing switches, a number, subjects and two message bodies; "Email staff about their tickets (assigned, SLA, customer reply)" is a staff notification switch inside the client billing card. Subject inputs cut the template ("Invoice {invoice_number} from {compan").
- **I2 (Polish).** Units in labels: "Percent of balance (%)", "Flat fee ($)", "Cents per mile" (enter 67 for $0.67) (B5, S2).
- **I3 (Polish).** "1 days past due" (plural).
- **I4 (Polish).** Internal time and expense categories repeat the Tickets list pattern (A1).

**Proposals:**
- **I1.** **A (Recommended).** Split into cards in order of use: **Invoice email** (switch, subject, body), **Payment reminders** (switch, minimum days, the schedule), **Statements** (switch, subject, body). Template fields full width with placeholder chips (Mail I3). The staff-email switch moves to Mail and calendar beside the other staff mail. Trade-off: a longer page, one topic per card.
- **I2-I3.** **A (Recommended).** B5 money inputs ("$ 0.67 / mile", "$ 25.00"), S2 percent input; plural fixed. Trade-off: mileage converts dollars to cents in the browser, which the build plan checks against the server's whole-cents rule.
- **I4.** **A (Recommended).** A1. Trade-off: none.

**Agreed (2026-12-16):** I1 A (Invoice email, Payment reminders, Statements cards; staff-email switch moves to Mail and calendar), I2-I3 A (mileage as dollars per mile, converted to whole cents per the server rule), I4 A.

### Portal (/admin/settings/portal)

**Screens:** [settings-portal-1280](../../../.triad/ui/review/admin-reports/settings-portal-1280.png), [settings-portal-390](../../../.triad/ui/review/admin-reports/settings-portal-390.png)

**Works well:** one switch with its consequences written under it, including "Turning this off signs everyone out at once."

**Issues:**
- **I1 (Broken).** That switch signs every client out on one click, with no confirmation and no "Saved" (C5, C6). It also turns on silently while the mailbox is "Not configured", although sign-in needs mail.
- **I2 (Polish).** Help says "(Organizations > contact)" where the app says Clients.

**Proposals:**
- **I1.** **A (Recommended).** Turning the portal on shows a warning when mail is not configured ("Clients cannot sign in until the mailbox is set up"); turning it off uses `ConfirmInline` ("Turn the portal off? 4 signed-in clients are signed out now."). `SaveStatus` after either. Trade-off: the count needs the server; without it the sentence drops the number.
- **I2.** **A (Recommended).** "(Clients › contact)". Trade-off: none.

**Agreed (2026-12-16):** I1 A (warn when mail is not configured; ConfirmInline on turning off, with the count if the server can give it), I2 A.

### Sales (/admin/settings/sales)

**Screens:** [settings-sales-1280](../../../.triad/ui/review/admin-reports/settings-sales-1280.png), [settings-sales-390](../../../.triad/ui/review/admin-reports/settings-sales-390.png)

**Works well:** "The kind of a stage is fixed once created" and "opportunities in it keep their stage" answer the two worries before they come up.

**Issues:**
- **I1 (Broken, at 390 px).** Stage names are cut to "Qua", "Site", "Prop" in their inputs.
- **I2 (Confusing).** Every stage is an always-open row of inputs (name, probability, position) with a Save that appears per row; "Position" is a typed number (1-6, new stage 10).
- **I3 (Polish).** "Renewal reminder days before an agreement ends (comma list)" and "(blank = none)" put rules in labels (C6). Card title "Sales" repeats the page title.

**Proposals:**
- **I1-I2.** **A (Recommended).** A1 rows: name, probability as "10 %" (S2), kind badge, Active switch; Edit → Save / Cancel per row; order by "Move up / Move down" in the row's "⋯" instead of position numbers. Trade-off: no drag and drop. **B.** Keep inputs, fix widths. Trade-off: the phone still crowds.
- **I3.** **A (Recommended).** "Renewal reminders" card with days as small chips ("90 days", "30 days", "+ Add") and the email field with a hint "Leave empty for no email". Trade-off: none.

**Agreed (2026-12-16):** I1-I2 A (A1 rows, Move up/down), I3 A.

### General (/admin/settings/general)

**Screens:** [settings-general-1280](../../../.triad/ui/review/admin-reports/settings-general-1280.png), [settings-general-390](../../../.triad/ui/review/admin-reports/settings-general-390.png)

**Works well:** both cards say what a change affects ("existing due dates are recomputed only when…", "later changes never alter old invoices").

**Issues:**
- **I1 (Broken, at 390 px).** Inputs overflow the card's right edge (time zone select, time pickers, "Sun" cut off).
- **I2 (Confusing).** The time zone is a filter box plus a separate select, and the select cuts its value at 1280 px ("America/Chicago (UTC−0").
- **I3 (Polish).** "Billing increment (min)" and "'At risk' when this % of SLA time is left" (S2, C6); one card mixes business hours, SLA and billing.

**Proposals:**
- **I1-I3.** **A (Recommended).** Three cards: **Business hours** (time zone as one searchable picker, days, opens, closes), **Service levels** ("At risk" as an S2 percent input), **Billing** (increment as "15 min" with a suffix). Fields one per row on phones (C7 A). Company details stays as is. Trade-off: one searchable picker. **B.** Fix the overflow only. Trade-off: smallest.

**Agreed (2026-12-16):** A (Business hours, Service levels, Billing cards).

## API keys (/api-keys)

**Used for:** keys for scripts and tools, each with chosen permissions and an expiry; revoking them.

**Screens:** none. The capture loaded `/api-keys` directly and got a 404 from the API: in development, Vite's proxy rule `"/api"` (`frontend/vite.config.ts`) matches any path starting with `/api`, so `/api-keys` is sent to the backend instead of the app. In production Caddy proxies `/api/*` only, so the page loads there. Reaching it by clicking in the app works in both. Judged from `frontend/src/pages/ApiKeys.tsx`.

**Works well (from the code):**
- The new key is shown once, in an amber "Copy this key now. It will not be shown again." panel with Copy, and a fallback when copying fails.
- Keys can only carry the creator's own permissions, minus user, key and portal management.
- Revoke says what breaks ("Anything using it stops working immediately").

**Issues:**
- **I1 (Broken, development only).** A direct load or refresh of `/api-keys` shows the API's 404 in dev and in the UI review capture (above).
- **I2 (Confusing).** Permissions are offered as raw codes in a three-column checkbox grid ("audit:read", "ticket:write") with no grouping or words (S3).
- **I3 (Polish).** Revoke uses `window.confirm`; state is a coloured lowercase word ("active", "expired"); Expires and Last used use the old `fmt` (C5, C8, C9). The create form is always open under the list (B4).

**Proposals:**
- **I1.**
  - **A (Recommended).** Fix the dev proxy so only `/api/` (with the slash) goes to the backend. Trade-off: a one-line config change in `frontend/vite.config.ts`, outside this phase's files; the build plan makes it.
  - **B.** Rename the route to `/admin/api-keys` (with a redirect from `/api-keys`), which also puts it under the Admin sub-nav (Menus M3). Trade-off: bookmarks follow the redirect.
- **I2.** **A (Recommended).** Permissions grouped by area with words, codes in small grey text ("Tickets: read, write · Reports: read"), plus "Same as my role" as a quick choice. Trade-off: a permission label map (S3).
- **I3.** **A (Recommended).** `PageHeader` with "Create key" (panel, B4 pattern); `DataTable`; state as `StatusBadge` (Active → success, Expired → warning, Revoked → neutral); Revoke in "⋯" with `ConfirmInline` naming the key and its last use; C9 dates. Trade-off: none.

**Agreed (2026-12-16):** I1 via Menus M3 A (/admin/api-keys with redirect), I2 A, I3 A. Keys may not carry config:manage or audit:read (server rule, with tests).

## Webhooks (/webhooks)

**Used for:** sending ticket and alert events to Teams, n8n or any signed HTTPS endpoint.

**Screens:** [webhooks-1280](../../../.triad/ui/review/admin-reports/webhooks-1280.png), [webhooks-390](../../../.triad/ui/review/admin-reports/webhooks-390.png)

**Checker:** clean. No webhooks are seeded; the endpoint list, rotate and delivery state are judged from the code.

**Works well:**
- The intro sets the privacy rule: "Each message carries facts and a link, never the ticket text."
- Events are plain sentences ("A ticket breaches its SLA"), in two columns.
- "Add webhook" stays disabled until the form is complete.

**Issues:**
- **I1 (Confusing).** The disabled "Add webhook" does not say what is missing (C6).
- **I2 (Polish).** The add form is always open under an empty list (C1, B4). "Rotate secret" uses `window.confirm` (C5).
- **I3 (Polish).** The page has the "Admin" breadcrumb but no Admin sub-nav, unlike Users and Settings (Menus M3).

**Proposals:**
- **I1-I2.** **A (Recommended).** `PageHeader` "Webhooks" with "Add webhook" (panel, B4 pattern); the disabled button gets a hint ("Name, URL and at least one event"); empty state "No webhooks yet." plus "Add webhook" (C4 A); Rotate secret behind `ConfirmInline` ("Replace the signing secret for Teams alerts? The old one stops working now."). Trade-off: none.

**Agreed (2026-12-16):** A. After 'Rotate secret' the old signing secret stays valid for 24 hours (server change).

## Automation (/automation)

**Used for:** rules that assign, re-queue, escalate, notify, call a webhook or open a related ticket when an event happens and every condition holds.

**Screens:** [automation-1280](../../../.triad/ui/review/admin-reports/automation-1280.png), [automation-390](../../../.triad/ui/review/admin-reports/automation-390.png)

**Checker:** clean. No rules are seeded.

**Works well:**
- The intro states the safety limits: rules never trigger other rules, and a rule firing more than 200 times an hour is switched off.
- The builder reads as a sentence: When … Only if all of these are true … Then do.
- "Save rule" explains why it is disabled ("Enter a name to save."), as C6 asks. "Test against ticket #" lets you try a rule without running it.

**Issues:**
- **I1 (Confusing).** The builder is an always-open card under the list, the same size as the list; editing a rule loads it into that card, and a `window.confirm` asks before replacing unsaved changes. Archive also uses `window.confirm` (C5, B4).
- **I2 (Polish).** "Order (lower runs first)" is a typed number defaulting to 0 (Sales I2 has the same pattern).
- **I3 (Polish).** No Admin sub-nav (Menus M3).

**Proposals:**
- **I1.** **A (Recommended).** The list is the page: `PageHeader` with "New rule"; each rule opens in its own panel (full screen on phones), so editing one never overwrites another. Archive in the row's "⋯" with an Undo toast (C5 A). Trade-off: the builder needs a panel layout. **B.** Keep the card, add `ConfirmInline` for replace and archive. Trade-off: smallest change.
- **I2.** **A (Recommended).** Order by "Move up / Move down" in the list, as Sales I1-I2 A. Trade-off: none.

**Agreed (2026-12-16):** I1 A (each rule in its own panel, archive with Undo), I2 A.

## Integrations (/integrations)

**Used for:** connecting NinjaOne (devices and alerts) and Hudu (documentation), mapping their clients to PSA clients.

**Screens:** [integrations-1280](../../../.triad/ui/review/admin-reports/integrations-1280.png), [integrations-390](../../../.triad/ui/review/admin-reports/integrations-390.png)

**Checker:** clean. No integration is connected; the client mapping is judged from the code.

**Works well:**
- The intro sets expectations: read-only, use a dedicated read-only account, credentials are encrypted and never shown again.
- The form changes its fields by vendor (NinjaOne: client ID and secret; Hudu: API key), with the NinjaOne address prefilled.

**Issues:**
- **I1 (Confusing).** "No vendors connected yet." sits as loose text above the form, and the form is always open (C4, B4). "Vendor" collides with procurement vendors (Northline Distribution).
- **I2 (Polish).** The client secret is a plain text input (shown as typed) (see Out of scope, item 6).
- **I3 (Polish).** No Admin sub-nav (Menus M3).

**Proposals:**
- **I1.** **A (Recommended).** One card per available system (NinjaOne, Hudu) with its state (`StatusBadge`: Not connected / Connected / Error) and one action ("Connect" or "Manage"). Connecting opens the form in a panel. Call them "systems" or by name, never "vendors". Trade-off: none. **B.** Keep the form; move the empty line into a "Connections" card. Trade-off: smaller.

**Agreed (2026-12-16):** I1 A (one card per system with status and Connect/Manage; never 'vendors'). Secret fields masked with a Show toggle.

## Setup (/setup)

**Used for:** the first-run Azure / Microsoft onboarding wizard (app consent, mailbox, secrets), shown only to admins with `config:manage`, and only when the install enables it.

**Screens:** none. The demo install runs with `ONBOARDING_ENABLED` off, so `GET /api/v1/onboarding/status` returns 404 by design. The page then shows one line, "Setup is not enabled on this install." (`Setup.tsx`), and the capture timed out waiting for a page title. Judged from the code.

**Issues:**
- **I1 (Confusing).** Setup stays in the rail, All pages and the Admin sub-nav when it is not enabled, and opens to one bare line with no title. The browser logs a 404 each time.
- **I2 (Confusing).** The menu lists Setup for anyone with `user:manage`, but the page needs `config:manage` and the admin role; a role with one but not the other is sent away.
- **I3 (Polish).** "Finish" removes the setup permission from your account through `window.confirm` (C5).

**Proposals:**
- **I1-I2.** **A (Recommended).** List Setup only when it is enabled and the person can open it (the menu reads the same check as the route). When reached anyway, show a `PageHeader` "Setup" and the line as an empty state with a link to Settings. Trade-off: the menu needs the enabled flag from `/me` or the status call; the build plan checks which.
- **I3.** **A (Recommended).** `ConfirmInline` ("Finish setup? Your account loses the setup permission. An admin can grant it again."). Trade-off: none.

**Agreed (2026-12-16):** I1-I2 A, I3 A.

## Profile (/profile)

**Used for:** each person's own email alerts (assigned, SLA at risk or breached, customer reply).

**Screens:**
- admin: [profile-1280](../../../.triad/ui/review/admin-reports/profile-1280.png), [profile-390](../../../.triad/ui/review/admin-reports/profile-390.png)
- tech: [profile-1280 (tech)](../../../.triad/ui/review/admin-reports-tech/profile-1280.png), [profile-390 (tech)](../../../.triad/ui/review/admin-reports-tech/profile-390.png)

**Works well:**
- Each switch says when it is sent and what it holds ("Once for each state", "The email has a link, not the customer's message").
- It names the address and the mailbox it sends from.

**Issues:**
- **I1 (Confusing).** Switches save on tick with no "Saved" (C6).
- **I2 (Polish).** The page is "Your settings" while the rail entry is the person's first name ("Ada", "Terry") and the admin area has "Settings"; there is no breadcrumb and no bookmark star.
- **I3 (Confusing).** These alerts only send when the admin switch "Email staff about their tickets" (Settings › Billing) is on. The page does not say so.

**Proposals:**
- **I1-I3.** **A (Recommended).** Title "My profile" with the name, email and role as subtitle (C1 A); `SaveStatus` beside each switch; when the company switch is off, an amber line "Your admin has turned staff emails off." Trade-off: Profile reads one company setting. **B.** `SaveStatus` only. Trade-off: the title mismatch and the hidden dependency stay.

**Agreed (2026-12-16):** A ('My profile', SaveStatus per switch, amber line when the company staff-email switch is off).

## Knowledge

**Used for:** related Hudu articles while working a ticket. There is no knowledge base page: `/kb/*` now redirects to `/tickets` (`App.tsx`).

**Screens:** none of their own. The Hudu articles card is part of ticket detail (captured in phase 20, `.triad/ui/review/service-desk/`). The demo has no Hudu connection, so the card shows its "not connected" line.

**Where articles appear (from the code):**
- **Ticket detail only.** `HuduArticlesCard` is used once, in `TicketDetail.tsx`. It is **not** on the client page; phase 23's context expected "ticket and client cards", but the code has the ticket card only.
- The card lists up to five articles, each with a "Client" or "Global" pill and "Updated …" (C9 already), opening in Hudu in a new tab.

**Works well:**
- Loading uses the kit's `Skeleton`, and errors say "Could not reach Hudu: …".
- An admin gets a link to Integrations; others get plain text.

**Issues:**
- **I1 (Confusing).** For a tech, "Connect Hudu on the Integrations page to see related articles" is an instruction they cannot follow, on every ticket, for as long as Hudu is not connected.
- **I2 (Confusing).** A tech looking for a client's documentation from the client page finds nothing; only tickets show articles.
- **I3 (Polish).** Old links to `/kb/...` land on the Tickets list without a word of explanation.
- **I4 (Polish).** "No related Hudu articles" has no next step (open Hudu, search there).

**Proposals:**
- **I1.** **A (Recommended).** When Hudu is not connected, non-admins see no card at all; admins see the one-line link. Trade-off: techs do not learn Hudu could be connected.
- **I2.**
  - **A (Recommended).** Add the same card to the client page (Overview tab, agreed in 22 Client page I1), listing that client's articles plus "Open in Hudu". Trade-off: needs a per-client articles endpoint; the build plan checks whether one exists.
  - **B.** No client card; the ticket card stays the only place. Trade-off: none to build.
- **I3.** **A (Recommended).** Keep the redirect, and show a one-time toast "The knowledge base moved to Hudu. Related articles show on each ticket." Trade-off: none. **B.** Leave as is. Trade-off: none.
- **I4.** **A (Recommended).** "No related articles. Search Hudu ↗" linking to the Hudu search for the ticket's client. Trade-off: needs the Hudu base URL, which the integration already stores.

**Agreed (2026-12-16):** I1 A, I2 A (articles card on the client page Overview; the build plan checks for a per-client endpoint), I3 A, I4 A.

## Menus

Phase 22 left this here (Sales and procurement navigation I4, agreed A): where Procurement and Warranty sit in the navigation. The captures add three menu questions for this group.

**Today (`frontend/src/nav/navConfig.ts`):** six sections: Service desk, Scheduling, Clients & sales, Finance, Reports, Admin.
- **Procurement** is three entries under **Finance**: "Orders and vendors", "Inventory", "Markup rules". Only admin and billing hold `procurement:read`.
- **Warranty** is under **Reports**, beside SLA, Utilisation, Aging, Profitability and Report schedules, gated by `report:read` (admin, manager, billing).
- **Projects** is under Service desk.
- **Admin** lists Users, Setup, Settings, Integrations, Automation, Webhooks, API keys and Audit log. The Admin sub-nav shows only on `/admin/*` pages (Users, Settings); Integrations, Automation, Webhooks, API keys and Audit log live at top-level URLs and show no sub-nav, though the breadcrumb says "Admin".
- **Profile** is in no menu: it is reached from the person's name at the foot of the rail.
- Nav ids are saved in bookmarks; they can be retired, never renamed.

**Issues:**

- **M1 (Confusing).** Procurement takes three Finance entries for one area that already has tabs (S1 agreed: Purchase orders · Vendors · Inventory · Markup rules). Finance then lists 14 entries.
- **M2 (Confusing).** Warranty is a device list used to sell replacements, but sits among the money and service reports, and only roles with `report:read` see it.
- **M3 (Confusing).** Admin pages have two layouts: with the sub-nav (Users, Settings) and without (the five top-level pages).
- **M4 (Polish).** Reports has no tab row, while every other multi-page section has one (Billing, Sales, Procurement).

**Proposals:**

- **M1.**
  - **A (Recommended).** Procurement stays in **Finance**, as **one** entry, "Procurement", opening Purchase orders with the S1 tabs. Only admin and billing use it, and both work in Finance. The old ids `inventory` and `markup-rules` are retired (bookmarks to them drop); `purchase-orders` keeps its id with the new label. Trade-off: Inventory is one tab away instead of in the menu.
  - **B.** Move it to **Clients & sales** as one entry, because orders often end at a client. Trade-off: billing staff, who raise orders, look for it in Finance today.
  - **C.** Leave the three entries in Finance. Trade-off: none to build.
- **M2.**
  - **A (Recommended).** Move **Warranty** to **Clients & sales**, after Clients (the same devices sit on each client page), keeping its `report:read` gate and its id. Trade-off: the Reports section shrinks to five entries.
  - **B.** Keep Warranty in Reports. Trade-off: none to build.
- **M3.**
  - **A (Recommended).** Every Admin page uses the Admin layout with the sub-nav (Settings' sub-pages indented in it, as Settings SI1 A). URLs move under `/admin/` (`/admin/integrations`, `/admin/automation`, `/admin/webhooks`, `/admin/api-keys`, `/admin/audit`) with redirects from the old ones, like `/settings` and `/users` today. This also fixes the dev `/api-keys` proxy clash (API keys I1 B). Trade-off: five redirects.
  - **B.** Keep URLs and show the sub-nav on those five pages too. Trade-off: no redirects, and the URLs stay mixed.
- **M4.** **A (Recommended).** Reports get an S1 tab row (SLA · Utilisation · Aging · Profitability · Schedules), with the page name as `PageHeader` title. Billing reports stays under Finance. Trade-off: none.

**Agreed (2026-12-16):** M1 A (one Finance entry 'Procurement'), M2 A (Warranty to Clients & sales after Clients), M3 A (admin pages under /admin/ with redirects), M4 A (Reports tab row).

---

## Out of scope: needs a separate decision

Permission, figure, secret and email questions seen during the review. None are judged here. Each gives the page and the value seen, so the owner can decide whether it needs its own task.

1. **Techs see project budgets and money.** Terry Tech (no `invoice:read`, no `report:read`) sees "Budget / fee $1,000.00", "$2,500.00" and "Remaining $250.00" on `/projects`, and the Budget tab on project detail. Phase 21 hid agreement prices from roles without `invoice:read`. Should techs see project hours only, with money for finance roles?
2. **Techs can cancel and complete projects.** Terry sees "Put on hold", "Complete" and "Cancel project" on Microsoft 365 migration (`project:write`). Cancel cannot be undone. Should cancelling need an admin, like archiving a client (22, decision 4)?
3. **Who sees which report and the audit log.** Reports need `report:read` (admin, manager, billing): a manager sees Aging and Profitability (client revenue and margin), and a tech sees no report at all, not even their own utilisation. The audit log (`audit:read`: admin, manager) shows every change, including invoice and payment amounts, to managers who cannot open payments. Are these the intended audiences?
4. **Profitability figures look wrong for the demo month.** On `/reports/profitability` (1–16 Dec 2026): Revenue is **$0.00** for every client, while Aging shows **$3,355.88** open (Contoso Dental $2,605.88, Northwind Legal $750.00), so those invoices were finalized before 1 December. Fabrikam Engineering shows Goods **$1,440.00**, Revenue $0.00 and Margin **−$1,440.00**, and **5h 40m** of time has no cost rate, so Labour is $0.00 everywhere. Is the −$1,440.00 expected (goods delivered but not yet invoiced), or should goods cost wait for the invoice that bills them? And should the seed give the demo users cost rates?
5. **Project "Remaining" (please confirm).** `/projects` shows Microsoft 365 migration: budget $1,000.00, actual 5.0 h, remaining **$250.00**. The server computes remaining as budget minus the larger of cost or billed (`backend/app/projects.py`), which here implies $750.00 for 5 hours ($150 / h), while the client page shows a default rate of $225.00. Confirm which rate a project's cost uses.
6. **Secrets on screen.** API keys: shown once with Copy, which is right; key permissions may include `audit:read` and `config:manage`. Webhooks: "Rotate secret" replaces the signing secret at once. Integrations: the NinjaOne client secret and Hudu API key are typed into plain, visible text inputs. Should secret fields be masked with a "Show" toggle, should key permissions exclude config and audit, and should rotation keep the old secret valid for a grace period? None was changed in the capture.
7. **Email sending settings.** Several switches send email to clients the moment they are ticked, without a preview or test: auto-acknowledgement, satisfaction surveys, appointment emails (Mail and calendar), and the portal (sign-in links). Placeholders differ between canned responses (`{{ticket_number}}`) and mail templates (`{ticket_number}`). Should client-facing email switches require a test send or preview first, and which placeholder style should the server accept?
8. **Cost rates are visible to every user manager.** Users shows a "Cost rate" (pay-related) button for each person to anyone with `user:manage`. Is that the right audience?
9. **Defaults that silently disable features.** Mileage rate "0" ("At 0, mileage cannot be entered"), late fees 0 % and $0.00, and an empty SLA escalation address. Like the 0 % markup in 22 (decision 3), should these warn until set, or should the seed set them?
10. **Pages not captured.** API keys and Setup (no screenshot, see their sections), the project Board and Budget tabs, and lists with no seed data (report schedules, webhooks, rules, integrations, keys). Options: fix the dev proxy and add a small admin seed (one schedule, webhook, rule and key), then capture them before the build plans, as done for phase 22's detail pages.

**Owner decisions (2026-12-16):**
1. Techs see project hours only: budget, fee, remaining and the Budget tab need `invoice:read`. Cancelling a project needs an admin; techs can still hold and complete. Server permission change on the main model, with tests.
2. Techs can hold and complete projects (see 1).
3. Report and audit audiences stay as they are; cost rates stay visible to user managers (item 8).
4. Goods cost keeps counting on delivery; the Profitability report notes that uninvoiced goods lower the margin until billed. The admin demo seed gives demo users cost rates.
5. Project "Remaining" checked by Claude: a time-and-materials budget is used at the client's billing rate per work type (`billing.hourly_rate`); the logged time is on a $150/h work type, so $250 is correct. No change.
6. Secrets: integration secret fields are masked with a Show toggle; API keys may not carry `config:manage` or `audit:read`; a rotated webhook secret keeps the old one valid for 24 hours.
7. Client-facing email switches confirm with a rendered preview when turned on; the server accepts both `{x}` and `{{x}}` placeholders and the UI inserts `{{x}}`.
8. See 3.
9. Settings that silently disable a feature (mileage rate 0, late fees 0, empty SLA escalation address) warn until set.
10. Add a small admin demo seed (cost rates for demo users, one report schedule, webhook, automation rule and API key), fix the capture for API keys, capture the uncaptured pages (API keys, Setup, project Board and Budget, the seeded lists) and review them with the owner before phase 23's build plans.

## Follow-up: pages captured after the admin demo seed (decision 10)

Captured 2026-12-16 at 1280 and 390 px as admin (and tech for projects) after `seed_admin` added cost rates, a "Weekly SLA" schedule, a disabled "Teams alerts" webhook, a disabled "Escalate critical alerts" rule and a "Monitoring script" key. No console errors, failed requests or overflow on any row (admin 48, tech 10). Setup is not captured: it is the first-run wizard and the demo is already set up. Screenshots: `.triad/ui/review/admin-reports/` and `admin-reports-tech/`.

- **K1 API keys list.** One row: name, masked prefix `psa_5d46f359_…`, permissions, owner, state, expiry as "12/16/2027, 5:21:15 PM", last used "—", and a red Revoke. Proposal: show the expiry as a date only ("16 Dec 2027"), and confirm Revoke (it cannot be undone).
- **K2 Create a key.** All 37 permissions appear as a flat three-column checkbox list in alphabetical order, including `audit:read` and `config:manage`. Proposal: drop those two (decision 6) and group the rest by area (Tickets, Clients, Billing, Sales, Admin), with "read only" presets.
- **H1 Webhooks list.** The endpoint shows events in plain words, "Last success: —", and Send test, Rotate secret and Deliveries side by side. The "Enabled" checkbox saves at once. Proposal: put Rotate secret behind a confirm that states the 24-hour grace (decision 6), and show "Never sent" instead of "—".
- **R1 Automation rules.** The rule shows its trigger, "Fired 0 times", "Last fired: —" and an "Enabled" checkbox that saves at once, but not its conditions or actions. Proposal: one summary line ("If severity is Critical → escalate"), and "Never fired".
- **R2 New rule form.** The form starts with "Enabled" ticked, so a new rule runs as soon as it is saved. Proposal: start unticked, and suggest "Test rule" before enabling.
- **S1 Report schedules.** One row, "Weekly SLA · SLA performance · Weekly, Monday · active · To: Ada Admin", with Runs, Edit and Deactivate. Fine as is; proposal: show the next run date ("Next: Mon 21 Dec").
- **P1 Project Board.** Four columns (New 3, Open 0, Waiting 0, Resolved 0). Each card has a full-width status dropdown, and the "Blocked" badge shows. Fine as is; at 390 px the columns stack. Proposal: none beyond the agreed project changes.
- **P2 Project Budget.** Six tiles (Estimated 8.0 h, Actual 5.0 h, Billable 5.0 h, Cost at rates $750.00, Billed $750.00, Remaining $250.00) plus "budget $1,000.00". Terry Tech sees the same money tiles and Cancel project, which confirms decision 1 is needed. Proposal: tech sees only the three hour tiles; the "Used" bar agreed for the list also goes on this tab.

**Agreed (2026-12-16):**
- K1 + K2: full tidy-up. Expiry shows as a date only; Revoke asks to confirm; `audit:read` and `config:manage` are not offered (and refused by the server, decision 6); permissions are grouped by area (Tickets, Clients, Billing, Sales, Admin) with a "read only" preset.
- H1: Rotate secret asks to confirm and says the old secret keeps working for 24 hours; "—" becomes "Never sent".
- R1 + R2: each rule shows a one-line summary of its conditions and actions and "Never fired" when unused; new rules start disabled, with a hint to use Test rule first.
- P1: no change. P2: techs see only the three hour tiles; money roles also get the "Used" bar on the Budget tab. S1: schedules show the next run date.
