# UI review

A page-by-page review of the staff app and the client portal, done with the owner one group at a time.

## Process

Owner decision, 2026-12-13:

1. The app is reviewed in five groups, one phase each (list below). A group is reviewed, agreed, built and checked in a browser before the next group starts.
2. For each group, Claude brings screenshots, the automatic checker findings and, per page, what works, numbered issues and 1-3 proposals per issue with one marked **(Recommended)**. There are no HTML mockups.
3. Claude and the owner go through the document together in a review session. The **Cross-page conventions** below are agreed first, because the page proposals refer to them as C1, C2 and so on.
4. The owner's decision for each convention and each page goes in its **Agreed** line. Until then the line reads _To be agreed with the owner._
5. Only then are the build plans for the group written (for phase 20: plans 20-03 onward), built only from the Agreed lines, and checked in a browser.

Capture plans never change the app. Fixes come only from agreed decisions.

### Capturing screenshots

From the repository root:

```
UI_REVIEW_GROUP=service-desk CHROMIUM_PATH=/opt/pw-browsers/chromium bash scripts/e2e.sh e2e/ui-review.spec.ts
```

Swap the group name to capture a different group (for example `UI_REVIEW_GROUP=service-desk-admin`). The spec starts a throwaway stack (its own database seeded with demo data, the API with dev login, and Vite). It signs in as the group's demo user and saves each page at 1280 px (desktop) and 390 px (phone).

- Groups are defined in `frontend/e2e/ui-review-groups.ts`. To add a group for a later phase, add an entry to `GROUPS`.
- Output goes to `.triad/ui/review/<group>/`: `<slug>-<width>.png`, plus `findings.json` and `findings.md` (console errors and warnings, page errors, failed requests, horizontal overflow and unnamed controls per page). Each run first deletes that group's old files.
- `.triad/` is git-ignored, so **screenshots are not committed**. The owner can open them locally. To see the pages as they are now, run the command again.
- Screenshots are full-page. Fixed and sticky parts of the page (header, phone bottom bar, desktop rail) are drawn where they sit in the first screen, so they can show up halfway down a long capture. That comes from the screenshot method, not from the app.

## Groups

Page lists for phases 21-24 are indicative. Each is fixed when its phase is planned.

| Phase | Group | Pages | Document |
|---|---|---|---|
| 20 | Daily service desk | App shell, dashboard, search, tickets, ticket detail, dispatch, on-call, timesheet, expenses | [20-service-desk.md](20-service-desk.md) |
| 21 | Billing and finance | Monthly runs, invoices, receivables, payments, credit memos, late fees, agreements, products, rates, procurement | _to come_ |
| 22 | Clients and sales | Organizations, organization detail, pipeline, leads, forecast, renewals, quotes, rate card | _to come_ |
| 23 | Projects, reports, knowledge and admin | Projects, reports, audit, settings, users, integrations, automation | _to come_ |
| 24 | Client portal | Portal sign-in, tickets, devices, invoices | _to come_ |

## Cross-page conventions (proposed)

Each convention gives what the app does today (with an example page), the options, and a recommendation. Once agreed, they apply to every group (20-24). Shared parts already exist in `frontend/src/ui.tsx` (`Card`, `Button`, `Field`, `ErrorMsg`, `StatTile`, `SlaBadge`, `inputCls`), so most conventions mean "use the shared part everywhere", not new design.

### C1. Page header

**Today:** each page renders its own `h1`. A primary action sits on the right on On-call ("New rotation"). On Dispatch ("New booking") it sits at the end of a toolbar row. On Timesheet the week controls take that place and "Submit week" sits inside the Hours card. On Tickets there is no action in the header at all: the "New ticket" form is at the bottom of the page, below the pagination. Ticket detail has a "← Back" link above the title and a one-line subtitle under it. No other page has a subtitle.

- **A (Recommended).** One shared page header: title on the left; an optional one-line subtitle under it (context such as client, week or count); the page's single primary action on the right, on the same line. At 390 px the action drops under the title at full width. Back links (detail pages only) sit above the title. Trade-off: every page needs a small edit, but each edit is mechanical.
- **B.** Same as A, but the action stays wherever each page puts it now. Only title and subtitle are standardised. Trade-off: less work, but users still hunt for the main action page by page.
- **C.** Put primary actions in the global header bar (next to "Go to"). Trade-off: always in the same place, but the global bar is already crowded at 390 px.

**Agreed (2026-12-13):** A, one shared page header (title, optional subtitle, single primary action on the right; full width under the title on phones; back links above the title).

### C2. Tables

**Today:** tables are plain `<table>` elements, styled page by page. On the Tickets list, the `#`, Priority and SLA due headers are sort buttons that render in mixed case, while the other headers are uppercase, so the row reads unevenly. Money and minutes are left-aligned (Expenses "Cost", Timesheet "Minutes"). At 390 px, columns squeeze until subjects wrap onto 3-4 lines (Dashboard, Tickets) and the right-hand columns are cut off. The quick UI pass on 2026-12-13 made `main` scroll sideways, so the filters scroll with the table. About 52 raw tables in the app share this problem.

- **A (Recommended).** One shared table wrapper. Each table scrolls sideways in its own box with a soft edge shadow, so filters and headings stay still. The first column (the identifier, such as ticket # or subject) stays put while the rest scrolls. Headers are all one case (sentence case). Sortable headers show a faint sort icon that turns solid when that column is sorted. Numbers, money and durations are right-aligned with tabular figures. Long text is cut to one line with "…" and the full text appears on hover (desktop) or opens in the detail page. Row actions sit in the last column: text buttons for one or two actions, a "⋯" menu for three or more. Trade-off: one new shared part, then about 52 call sites to move over, group by group.
- **B.** Same as A without the sticky first column. Trade-off: simpler, but on a phone the row loses its identifier once you scroll right.
- **C.** Keep plain tables and turn every table into cards on phones (see C7). Trade-off: best phone reading, but every table needs a second layout.

**Agreed (2026-12-13):** A, one shared table with its own horizontal scroll and a sticky first column, sentence-case headers with sort icons, right-aligned numbers with tabular figures, one-line truncation, row actions in the last column (⋯ menu for three or more).

### C3. Filters

**Today:** filters are labelled fields in a wrapping row above the table, with checkboxes at the end (Tickets: Search, Status, Queue, Assignee, "Open only", "Needs triage"). Filter values live only in page memory, so opening a ticket and pressing Back resets them. There is no "Reset" and no summary of what is filtered. Dispatch keeps date and view in the URL. Tickets does not.

- **A (Recommended).** A filter row above the table: search first, then up to four selects, then a "Reset filters" text button that shows only when something differs from the default. Filter values go into the URL, so Back, refresh and bookmarks keep them (Dispatch already works this way). At 390 px the row collapses to the search box plus a "Filters (n)" button that opens the rest. Trade-off: each list page needs URL wiring.
- **B.** A plus removable chips under the row ("Status: Open ×"). Trade-off: clearer, but takes a line of height on every list.
- **C.** A side filter panel on desktop. Trade-off: suits pages with many filters, and is too heavy for this app's lists of 3-5 filters.

**Agreed (2026-12-13):** A, filter row (search, up to four selects, Reset when changed) with values in the URL; on phones a search box plus a 'Filters (n)' button.

### C4. Empty, loading and error states

**Today:**
- **Loading:** the bare text "Loading…" at the top left (Ticket detail, Dispatch, On-call). On the Tickets list, nothing shows while loading: the table says "No tickets." and the footer says "No tickets" until the data arrives.
- **Empty:** varies by page. Dashboard tables keep their header row with one grey line ("Nothing at risk."). On-call shows a bordered panel ("No rotations yet. Create one to start scheduling on-call."). Expenses shows a grey line under the header row ("No expenses yet.").
- **Error:** the shared `ErrorMsg`, a red box with the raw message. It is consistent and works.

- **A (Recommended).** Use one pattern for each state:
  - **Loading:** grey placeholder rows or blocks in the shape of the content. Never show "No …" before the data has arrived.
  - **Empty:** one line saying what would appear here, plus the action that fills it if the user can take it ("No rotations yet." plus a "New rotation" button). Inside a dashboard card it is just the line, with no table header.
  - **Error:** keep `ErrorMsg` and add a "Try again" button when the request can be repeated.

  Trade-off: needs a small shared `Skeleton` and `EmptyState`.
- **B.** Keep "Loading…" text but put it in the content area with a spinner. Empty and error as in A. Trade-off: less work, but the page still jumps when data arrives.

**Agreed (2026-12-13):** A, skeleton placeholders while loading (never 'No …' before data), one empty pattern (a line plus the action that fills it), ErrorMsg plus 'Try again'.

### C5. Buttons and destructive actions

**Today:** `Button` has primary (filled accent), secondary (outlined) and danger (red outline) variants. Ticket detail shows five filled primary buttons on one screen ("Add note", "Log time", "Book", "Add to ticket", and "Link" when enabled). Destructive row actions are red text links that act on the first click with no confirmation: "Void" on time entries (Ticket detail, Timesheet), expenses and parts. Yet "Submit week" and "Discard" on the timer ask through the browser's `window.confirm`.

- **A (Recommended).** One filled primary button per view (card or dialog): the action the user came for. Everything else is secondary. Destructive actions use the danger style and always confirm, with a small in-page confirmation that names the item ("Void 60 min on #10012? This cannot be undone." with "Void" and "Cancel" buttons), not the browser dialog. Where the server allows it, offer an "Undo" toast for 5-10 seconds instead of asking first. Trade-off: needs a shared confirm pattern, and touches every Void.
- **B.** Same hierarchy as A, but keep `window.confirm` and add it to every destructive action. Trade-off: fastest fix, but the browser dialog looks foreign and cannot name the item well on a phone.

**Agreed (2026-12-13):** A, one filled primary per view; destructive actions confirm in the page naming the item, or offer an Undo toast where the server allows it.

### C6. Forms

**Today:** labels sit above fields (the shared `Field`), which works well. Validation is the browser's own required-field bubble, and server errors show in one `ErrorMsg` under the form. Some forms save on every change with no feedback (the Ticket detail Details selects). Others have an explicit button. Inline "add" forms sit in a row with their submit button at the end ("Log time", "Add", "Add to ticket"), and wrap unpredictably on phones. Disabled buttons give no reason ("Start timer", "Bill to client").

- **A (Recommended).** Labels above fields (keep as is). Required fields are marked, and errors show under the field they belong to, in red text with an icon, after the first submit attempt. Forms that save as you change them (single selects such as Status) show a small "Saved" or "Could not save" next to the field. Multi-field forms keep an explicit submit button, placed under the fields on the left. A disabled control always has a visible hint saying what enables it ("Choose a work type first"). Trade-off: per-field errors need the API error mapped to fields, so start with required fields only.
- **B.** A plus a sticky save bar ("Unsaved changes: Save / Discard") on long edit forms. Trade-off: useful for settings pages (phase 23), unnecessary for the short service desk forms.

**Agreed (2026-12-13):** A, labels above, required marked, per-field errors after the first submit, 'Saved' / 'Could not save' on auto-saving fields, disabled controls say what enables them.

### C7. Phone layout (390 px)

**Today:** under 768 px the rail becomes a fixed bottom bar with 6 targets. `main` has `pb-24`, so content clears the bar. The global header wraps onto two rows: "Go to (Ctrl K)" breaks across 2-3 lines and "Sign out" drops to its own row, using about 100 px before the page title. Cards stack in one column and multi-column forms stack too, which works. Tables squeeze (see C2). Many targets are under 44 px: table checkboxes, "Void" links, All pages stars (24 px) and rows (about 28 px).

- **A (Recommended).**
  - **Header:** one row with the page title (or breadcrumb), a search icon button and a "⋯" menu holding Bookmark and Sign out. "Ctrl K" is not shown on touch devices.
  - **Stacking:** form fields one per row. A row of buttons becomes full-width buttons, primary first.
  - **Tables:** scroll sideways in their own box with the first column fixed (C2 A). Tables a tech uses on site (Tickets, Ticket time, Timesheet entries) become cards.
  - **Spacing:** content always clears the bottom bar.
  - **Touch:** every tap target at least 44 x 44 px.

  Trade-off: two layouts for a handful of key tables.
- **B.** Tables always scroll sideways, never cards. The rest as in A. Trade-off: one layout, but harder to read in the field.

**Agreed (2026-12-13):** A, one-row phone header (title, search icon, ⋯ menu with Bookmark and Sign out), stacked full-width buttons, 44 px targets; tables scroll with a sticky first column, and Tickets, ticket time and timesheet entries become cards on phones.

### C8. Status colours and badges

**Today:** `SlaBadge` (pill, colour plus text: "SLA ok", "SLA paused") is consistent and readable. Other statuses are plain text in mixed styles:
- ticket status "New" in tables, but lowercase "open" in Search results;
- timesheet status in a lowercase grey pill ("open");
- "Needs triage" as bold amber text that replaces the client name;
- "unassigned" as grey lowercase text;
- "Void" as red text.

DESIGN.md already requires colour to come with text.

- **A (Recommended).** One `StatusBadge` with four tones: neutral (grey: New, Open, Draft), info (accent: In progress, Submitted), warning (amber: SLA at risk, Needs triage, Waiting), danger (red: SLA breached, Overdue). Badge text is in sentence case and is the same word everywhere the status appears. Flags such as "Needs triage" are a badge next to the value, never instead of it. Trade-off: each status needs a tone, set once in a map.
- **B.** Badges only for SLA and alerts. Statuses stay plain text but in sentence case. Trade-off: calmer tables, but status is harder to scan.

**Agreed (2026-12-13):** A, one StatusBadge with neutral / info / warning / danger tones, the same sentence-case word everywhere, flags beside the value, never replacing it.

### C9. Dates, times and durations

**Today:**
- **Dates:** the same screen shows "opened 12/13/2026, 5:29:43 AM" (browser locale, with seconds), time entries dated "2026-12-12", and a date picker showing "12/13/2026".
- **Durations:** "5h 40m" on the Dashboard, "5.67" (decimal hours, no unit) in the Timesheet grid, and "60 min" or "120" (no unit) in entry tables.

- **A (Recommended).**
  - **Dates:** one date format across the staff app ("Sat 12 Dec 2026"), plus the time without seconds when it matters ("Sat 12 Dec, 14:30"). Relative time ("2 h ago") in lists, with the full date on hover.
  - **Durations:** always "1h 05m", with decimal hours only in a billing column labelled "hours".

  Trade-off: the date format should follow the company's locale setting, if one exists.
- **B.** Keep the browser locale for dates but drop seconds. Use "h m" for all durations. Trade-off: smaller change, and dates still differ between users.

**Agreed (2026-12-13):** A, one app-wide format: 'Sat 12 Dec 2026', 'Sat 12 Dec, 14:30' (24-hour, no seconds), relative times in lists with the full date on hover; durations '1h 05m', decimal hours only in billing columns labelled 'hours'.
