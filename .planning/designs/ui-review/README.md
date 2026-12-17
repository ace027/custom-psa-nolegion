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
| 21 | Billing and finance | Monthly runs, invoices, receivables, client emails, payments, credit memos, late fees, agreements, products, rates, billing reports (procurement moved to phase 22 (owner 2026-12-14)) | [21-billing.md](21-billing.md), In review |
| 22 | Clients and sales | Clients, client page, pipeline, leads, forecast, renewals, quotes, rate card, purchase orders, inventory, markup rules, warranty (opportunity, quote, survey and PO detail, and Vendors not captured: no seed data or URL) | [22-clients-sales.md](22-clients-sales.md), Agreed 2026-12-16 (all pages, including detail pages and Vendors) |
| 23 | Projects, reports, knowledge and admin | Projects, project detail, SLA, utilisation, aging and profitability reports, report schedules, audit log, users, settings (index and seven sub-pages), API keys, webhooks, automation, integrations, setup, profile, Hudu articles (knowledge), menu placement of Procurement and Warranty (API keys and Setup judged from the code: no screenshot) | [23-admin-reports.md](23-admin-reports.md), Agreed 2026-12-16 (follow-up pages agreed too) |
| 24 | Client portal | Portal sign-in, tickets, ticket detail, appointments, invoices, invoice detail, devices, my details (as a billing contact and as a limited contact with no Invoices or Devices; invoice detail captured blank, judged from the code) | [24-portal.md](24-portal.md), Agreed 2026-12-17 |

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

## Billing conventions (proposed)

Phase 21 adds these on top of C1-C9. They apply to the billing and finance pages ([21-billing.md](21-billing.md)), and to money shown anywhere else (dashboard tiles, client pages, the portal in phase 24). Each gives what the app does today, the options, and a recommendation. No convention changes how amounts are calculated, rounded or taxed. They are about display, wording and confirmation only.

### B1. Money display

**Today:** one formatter, `money()` in `frontend/src/money.ts`, gives "$1,234.56". Around it:
- **Negatives:** a hyphen ("-$50.00") from `money()`, but a true minus ("−$1,440") on the Dashboard tiles. Invoice credits are negative lines ("negative for a credit"); credit memos are entered as positive amounts.
- **Zero:** shown four ways:
  - "–" (an en dash) on Receivables, Payments, Credit memos and the Invoices balance;
  - "$0.00" on Billing reports;
  - blank on Products cost and Runs warnings;
  - "$0" on the Dashboard.

  On Receivables the en dash sits right against the next amount, so "– $750.00" reads as "–$750.00", and the totals row reads "–$855.88".
- **Alignment:** money is right-aligned in most tables, but left-aligned on Monthly runs ("Total"). Tabular figures are used only on Billing reports. Columns touch on Agreements ("$1,500.001", "$144.002026-01-01") and Products ("$720.00taxable").
- **Totals rows:** Receivables, Invoice detail, Agreements and Billing reports have one. Run detail, which is the page where totals are checked before finalizing, has none.
- **Precision:** Dashboard tiles round to whole dollars ("$856"); billing shows cents ("$855.88") for the same balance.

- **A (Recommended).**
  - **Format:** every amount in billing tables, forms and summaries is "$1,234.56": currency symbol, thousands separator, two decimals.
  - **Negatives:** a true minus ("−$50.00"). Where a negative means a credit to the client, add the word ("Credit −$50.00", or a "Credit" label on the line).
  - **Zero:** "$0.00" in light grey where zero is a real value (aging buckets, totals); "—" (em dash, grey, with the screen-reader text "none") only where no value applies (a draft's balance). Never an en dash, never blank.
  - **Alignment:** amounts are right-aligned with tabular figures and never wrap, with at least 16 px before the next column.
  - **Totals rows:** any table whose money columns are summed (run invoices, aging, revenue, unbilled, agreements) ends with a "Total" row with a top border, in semibold, under the same columns.
  - **Dashboard tiles** may round to whole dollars, with the exact amount on hover and in the screen-reader label.

  Trade-off: `money()` changes its minus sign and gains a zero style. Every billing table moves to `DataTable` with `numeric` columns, which C2 already requires.
- **B.** As A, but negatives in accounting style: "($50.00)". Trade-off: familiar to accountants, but less obvious to everyone else, and harder to read on phones.
- **C.** Keep today's formatter and fix only the column gaps and the Receivables dash. Trade-off: least work, and the four zero styles and two minus signs stay.

**Agreed (2026-12-14):** A (one format: '$1,234.56'; true minus, 'Credit' where a credit; '$0.00' grey for real zero, '—' only where no value applies; right-aligned tabular figures; Total row on summed tables; dashboard tiles may round with exact value on hover).

### B2. Invoice, run, payment and email statuses

**Today:** billing has its own lowercase pills (`StatusPill` in `Runs.tsx`, `PayPill` in `Invoices.tsx`), not the shared `StatusBadge` (C8).
- **Words:** the same idea is "final" for invoices and "finalized" for runs. Draft is amber, though C8 lists Draft as neutral.
- **Invoices list:** shows up to three pills per row in two columns ("final" | "partial" "10d overdue").
- **Strikethrough:** voided payments, voided credit memos and archived products are only struck through, with no word.
- **Client emails:** kinds and statuses are grey chips or plain text ("Reminder: Stage 1", "sent … · email delivered").

- **A (Recommended).** One `StatusBadge` map for billing, sentence case, the same word everywhere:

  | Thing | Status → tone |
  |---|---|
  | Run | Draft → neutral · Reviewed → info · Finalized → success · Cancelled → neutral |
  | Invoice (one combined badge) | Draft → neutral · Unpaid → info · Partly paid → info · Paid → success · Written off → neutral · Void → neutral |
  | Invoice flag (beside the badge) | Overdue 10 d → danger |
  | Payment, credit memo | Void → neutral (active ones show no badge) |
  | Product | Archived → neutral |
  | Client email | Pending review → warning · Sent → success · Dismissed → neutral · Expired → neutral |
  | Client email flags | Blocked → danger · Out of date → warning |

  A finalized invoice shows its payment state, because "final" is implied by its number. Voided and archived rows are grey with the badge, not struck through. Trade-off: the Invoices list loses its separate lifecycle column.
- **B.** As A, but invoices keep two badges (lifecycle: Draft / Finalized / Void; payment: Unpaid / Partly paid / Paid / Written off), in two columns. Trade-off: more precise, but busier rows.

**Agreed (2026-12-14):** A (one StatusBadge map, sentence case; invoices show one combined badge Draft/Unpaid/Partly paid/Paid/Written off/Void plus an 'Overdue n d' danger flag; runs Draft/Reviewed/Finalized/Cancelled; emails Pending review/Sent/Dismissed/Expired; void rows grey, not struck through).

### B3. Irreversible and destructive finance actions

**Today:** three patterns, none of them C5's.
- **`window.confirm`:** Finalize all invoices and Cancel run (Run detail), Finalize invoice and Discard draft (Invoice detail).
- **`window.prompt` for a reason:**
  - Void invoice, Write off balance, undo payment and reverse write-off (Invoice detail);
  - Void payment and void refund (Payments);
  - Void credit memo and undo application (Credit memos);
  - End agreement, which asks for a typed "YYYY-MM-DD" date (Agreements).
- **No confirmation:**
  - Remove invoice line;
  - Charge N late fees;
  - Approve & send and Send N selected (Client emails);
  - Issue credit memo;
  - the All-inclusive and rollover controls on Agreements, which save on change.

The one in-page pattern that works is Dismiss on Client emails (reason field, then "Confirm dismiss").

- **A (Recommended).** Three tiers, all in the page (C5 A), never browser dialogs:
  1. **Client-facing or permanent:** finalize (run or invoice), send or bulk-send an email, issue a credit memo, charge late fees, void a finalized invoice, write off a balance. An in-page confirmation panel (`ConfirmInline`, extended with an optional summary and reason field) says what will happen, with count, client and amount ("Finalize 3 invoices for December 2026, total $4,843.88. Invoices are numbered and can no longer be edited."). The confirm button repeats verb and object ("Finalize 3 invoices"). Focus starts on Cancel. A required reason is a field inside the panel.
  2. **Reversible with a record:** void a payment, refund or memo; undo an application; reverse a write-off; end an agreement; change a rate. The same panel with the reason or date field, and no summary when the item is already named on screen.
  3. **Draft edits:** remove an invoice line, discard a draft, archive a product. An Undo toast for about 10 seconds where the server allows it. Otherwise a short inline confirmation.

  Destructive actions are in danger style and sit apart from the primary action (in a "⋯" menu or at the far end), never next to it. Trade-off: every finance action above changes, but they all use one extended shared part.
- **B.** As A, but tier 1 uses a centred modal dialog instead of an in-page panel. Trade-off: more weight for the few actions that deserve it, at the cost of a second confirmation style in the app.

**Agreed (2026-12-14):** A (three tiers in the page, no browser popups: client-facing or permanent actions get a ConfirmInline panel with count, client, amount and reason where needed; reversible removals confirm inline; small edits get an Undo toast).

### B4. Create forms on billing pages

**Today:** each create form is always open, in a different place:
- Payments ("Record a payment") and Credit memos ("Issue a credit memo"): above the list;
- Agreements ("New agreement") and Products (the add row): below the list;
- Invoices ("New one-off invoice for"): inside the filter row;
- Monthly runs ("Month (YYYY-MM)" + "Start billing run"): inline above the table.

On phones the open forms push the list 450-700 px down. `?new=1` on Payments, used by every "Record payment" link, changes nothing, because the form is always open.

- **A (Recommended).** The create action is the page's primary button in the page header (C1 A): "Record payment", "Issue credit memo", "New agreement", "Add product", "New invoice", "Start billing run". It opens the form in a panel above the list, full screen on phones. `?new=1` (with `org=`, `invoice=` where relevant) opens it directly, so links from Receivables and Invoice detail keep working. After saving, the panel closes, a toast names what was created, and the new row is highlighted. Trade-off: one click before typing, except when arriving from a link.
- **B.** Keep forms inline but collapsed to a one-line bar ("+ Record a payment") in the same place on every page (above the list). Trade-off: no header action, so the pages differ from phase 20.

**Agreed (2026-12-14):** A (primary header button opens the create form in a panel, full screen on phones; ?new=1 with org/invoice keeps working).

### B5. Money inputs and edits that change billing

**Today:**
- **Labels:** money fields put the unit in the label ("Amount received ($)", "Unit price ($)", "Price ($)") or the column header ("Hourly rate ($)"). Inputs are plain, left-aligned text boxes, mostly full width (the rate box is about 480 px wide).
- **Validation:** parsing is careful (`parseMoney`), but errors appear in one message under the form ("Enter valid amounts"). Only Rates shows the error under the field.
- **Silent saves:** controls that change what a client is billed save silently (Rates on blur, Agreements' All-inclusive and rollover on change). Others need a per-row "Save" that appears only after a change (Agreements quantity, invoice lines).

- **A (Recommended).**
  - **Inputs:** money inputs are narrow (about 9 characters), right-aligned, with a "$" prefix inside the field (and a suffix where useful: "/ h", "per user"). The label has no unit. The value is shown formatted ("1,500.00") after leaving the field.
  - **Errors:** shown under the field (C6 A).
  - **Edits that change billing** (rates, quantities, included hours, rollover, all-inclusive, line prices) are never silent:
    - single controls save on change with `SaveStatus` ("Saved" / "Could not save") and an Undo toast;
    - multi-field edits use an explicit row "Edit" → "Save / Cancel", with a one-line effect where it can be shown ("Monthly: $240.00 → $256.00 from the next run").

  Trade-off: a small money-input variant of `inputCls`, and Agreements and Invoice detail move from always-open inputs to an edit mode.
- **B.** Keep today's inputs and add only `SaveStatus` to the silent saves. Trade-off: fixes the silent saves, and the forms still look and validate unevenly.

**Agreed (2026-12-14):** A (narrow right-aligned '$' money inputs, errors under the field, billing-changing edits never silent: SaveStatus and Undo for single controls, Edit → Save/Cancel with the effect shown for multi-field edits).

### B6. Billing periods and dates in tables

**Today:**
- **ISO dates:** billing shows ISO dates everywhere ("2026-11-04" on Invoices, Payments, Credit memos, Late fees, Agreements). Periods and months are "2026-12" (Monthly runs, Billing reports).
- **Timestamps:** footnotes use the browser locale with seconds ("Created 12/14/2026, 5:45:13 PM").
- **Phones:** two ISO dates side by side break into "2026-2026- / 11-04 12-04" on Invoices.

C9 is agreed, but no billing page uses `format.ts`.

- **A (Recommended).** Apply C9:
  - **Detail pages and footnotes:** "Wed 4 Nov 2026", or "Mon 14 Dec, 17:45" for times.
  - **Dense money tables** (invoice, due, received and memo dates): the same format without the weekday ("4 Nov 2026"), so columns stay narrow.
  - **Billing periods and months:** "Dec 2026" in tables and "December 2026" in titles ("December 2026 run").
  - **Due dates:** keep the date, with the overdue state as a badge (B2) rather than red text.

  Trade-off: one small extra format (`fmtDateShort`, `fmtMonth`) in `format.ts`.
- **B.** Use the full C9 format everywhere, weekday included. Trade-off: one format only, and date columns get about 30 % wider.

**Agreed (2026-12-14):** A (C9 formats; periods 'Dec 2026' in tables, 'December 2026 run' in titles).

## Clients and sales conventions (proposed)

Phase 22 adds these on top of C1-C9 and B1-B6. Each one repeats on three or more pages that no earlier convention covers. They apply to every group from here on. As with B1-B6, none changes a calculation or a permission.

### S1. Section tabs

**Today:** three sections use a section title plus a row of tabs: Billing (agreed in 21 as Billing navigation I1-I2), Sales (Pipeline, Leads, Forecast, Renewals) and Procurement (Orders and vendors, Inventory, Markup rules). The `h1` is the section ("Sales", "Procurement"), while the breadcrumb names the page. Procurement adds a second level of pill buttons (Purchase orders | Vendors) with no URL. On phones, long tab labels wrap onto two lines ("Orders and / vendors").

- **A (Recommended).** Generalise the billing decision:
  - **Title:** the page's own name is the `PageHeader` title, with its primary action (C1 A); the section name lives only in the breadcrumb.
  - **Levels:** one level of tabs, each a link with its own URL; never a second row of sub-tabs.
  - **Phones:** under 768 px the row becomes one full-width select ("Sales: Leads ▾").

  Trade-off: Procurement gains a `/procurement/vendors` route.
- **B.** Keep the section `h1` and add the page name as a subtitle; allow sub-tabs if their choice is in the URL. Trade-off: less change, and the title never matches the page.

**Agreed (2026-12-16):** A (page name is the PageHeader title with its primary action; section name only in the breadcrumb; one tab row, each tab its own URL; phones get a full-width select; Procurement gains /procurement/vendors).

### S2. Percent inputs

**Today:** percentages are typed in plain, mostly full-width text boxes, with "(%)" in the label or legend: the client tax rate ("Sales tax rate (%)", client page), quote uplifts ("Difficulty uplifts (%)", Rate card), markup ("Default markup (%)", "New rule markup (%)", Markup rules) and the PO line markup ("Line 1 markup (%)"). Values show as "0.00", "25" or "8.25". B5 covers money inputs only.

- **A (Recommended).** A percent variant of B5's money input:
  - **Shape:** narrow (about 7 characters), right-aligned, with a "%" suffix inside the field;
  - **Label:** no unit;
  - **Display:** the value shown as typed with trailing zeros dropped ("15 %", "8.25 %");
  - **Errors:** under the field (C6 A).

  Read-only places show "15 %" as text. Trade-off: a small `PercentInput` beside `MoneyInput`.
- **B.** Keep the plain inputs and only move "%" from the label into a suffix. Trade-off: smaller, and widths and alignment still vary.

**Agreed (2026-12-16):** A (PercentInput beside MoneyInput: narrow, right-aligned, '%' suffix, no unit in the label, trailing zeros dropped, errors under the field; read-only shows '15 %').

### S3. Stored codes shown to users

**Today:** some stored values appear as raw lowercase codes:
- device types "computer", "network" (client page, Warranty);
- client status options "active / inactive / prospect" (client page, Clients);
- product categories "hardware" (Markup rules);
- quote statuses with the underscore replaced ("needs approval", Quotes).

Other pages already map codes to words ("Partly received", "Used internally", "In warranty"). C8 covers statuses shown as badges, but not types, categories or select options.

- **A (Recommended).** Every stored code reaches the screen through one label map, the same word everywhere, in sentence case ("Computer", "Network device", "Hardware", "Needs approval"). This covers select options, table cells, badges and CSV headers. The maps live next to the existing ones in `api.ts` (`WARRANTY_LABEL`, `PO_STATUS_LABEL`). Trade-off: a map per code list, set once.
- **B.** Capitalise the code with CSS where it shows (`capitalize`, as Markup rules does). Trade-off: no maps, but "network" never becomes "Network device", and the underscore cases stay.

**Agreed (2026-12-16):** A (one label map per code list next to WARRANTY_LABEL/PO_STATUS_LABEL in api.ts, sentence case, used in selects, tables, badges and CSV headers).

## Projects, reports and admin conventions (proposed)

Phase 23 adds these on top of C1-C9, B1-B6 and S1-S3. Each repeats on three or more pages that no earlier convention covers. As before, none changes a calculation or a permission.

### A1. Settings lists and forms

**Today:** settings pages repeat one list pattern and three save patterns.
- **Lists:** Queues, Categories, Work types, Ticket statuses (Settings › Tickets), Internal time and Expense categories (Settings › Billing), Holidays (Settings › Scheduling) and Pipeline stages (Settings › Sales). Each is a card of names, each with a full outlined "Archive" button that acts on one click, then the name is struck through. An "Add" text box with its own filled "Add" button sits under each list, so Settings › Tickets shows six filled buttons. Rename uses `window.prompt`.
- **Forms:** General, Sales and Mileage show "Save" only after a change and hide it again with no "Saved". Portal, Outlook sync, appointment emails and stage Active save on tick with no feedback.

C5 and C6 cover the principles, but not the shape of these lists.

- **A (Recommended).**
  - **List rows:** name, an optional badge (Default, Archived, kind), and one "⋯" menu (Rename, Make default, Archive or Restore). Archived rows are grey with an "Archived" badge, not struck through (as B2), and hidden behind "Show archived (n)".
  - **Rename:** edits the name in place (Edit → Save / Cancel), never a browser prompt.
  - **Archive:** an Undo toast naming the item ("Category Hardware archived · Undo"), since Restore exists.
  - **Add:** a "+ Add category" text action at the foot of the list opens one inline row with Save / Cancel; the card has no filled button.
  - **Forms:** one card, one explicit "Save" under the fields, always visible and disabled until something changes, followed by `SaveStatus`. Single switches save on change with `SaveStatus` (C6 A); a switch that reaches clients or signs people out confirms first (C5 A).

  Trade-off: every settings list changes, all through one shared list part.
- **B.** Keep today's lists; only add `SaveStatus` and replace `window.prompt` with an inline edit. Trade-off: smaller, and the pages keep their wall of buttons.

**Agreed (2026-12-16):** A (rows with one ⋯ menu, inline rename, archive with Undo, 'Show archived (n)', inline '+ Add'; one always-visible Save + SaveStatus; switches save on change, client-reaching ones confirm).

### A2. Report pages

**Today:** the SLA, Utilisation, Aging and Profitability reports share one shape: an `h1` that differs from the breadcrumb ("SLA performance" vs "SLA report"), one card titled with a description of the data, From and To date pickers ("12/01/2026") in page memory, a footnote on how figures are computed, a wide table in a scroll box with no visible edge, a bold total row, and "Download CSV" as a text link in the card's corner. Percentages show two decimals with "(n=…)"; row labels are upper case; "-" marks no value.

- **A (Recommended).**
  - **Header:** `PageHeader` with the menu name as title ("SLA report"), the period as subtitle ("1–16 Dec 2026"), and "Download CSV" as the page's action (secondary, since reports are read, not acted on).
  - **Filters:** a `FilterBar` with a period preset (This month, Last month, This quarter, Custom) that fills From and To; all values in the URL (C3 A), so a report link opens the same view.
  - **Method note:** the footnote stays, under the filters, in one muted paragraph.
  - **Table:** `DataTable` with a sticky first column and a scroll shadow (C2 A); labels in normal case through S3; percentages with one decimal and a space ("95.0 %"); n, when needed, as a muted second line ("of 20"); "—" for no value and grey "$0.00" for real zero (B1 A); a Total row.
  - **Loading:** `Skeleton` rows on first load; on a filter change the old table stays with a small "Updating…" note (C4 A).

  Trade-off: one shared report layout; Billing reports (agreed in 21) is moved onto it too.
- **B.** As A, without presets. Trade-off: every period is typed as two dates.

**Agreed (2026-12-16):** A (PageHeader with menu name, period subtitle, Download CSV action; period presets with dates in the URL; DataTable with sticky first column; '95.0 %' with muted n; '—' vs grey $0.00; 'Updating…' on change; Billing reports moves onto it).

## Client portal conventions (proposed)

Phase 24 adds this on top of C1-C9, B1-B6, S1-S3 and A1-A2. It repeats on four portal pages (Tickets, Invoices, Invoice detail, Devices) that no earlier convention covers. As before, it changes no calculation and no permission.

### P1. Downloads

**Today:** the portal offers a file on four pages, each differently. CSV exports ("Export tickets (CSV)", "Export invoices (CSV)", "Export devices (CSV)") use the portal's download helper, which shows a plain-English error inline. "Download account statement" and "Download PDF" are plain links to a file URL, so a failed download leaves the portal and shows the server's raw error. All sit as text links beside the card title and wrap on phones. Nothing shows that a file is on its way after a click.

- **A (Recommended).** One download pattern. A file that is the page's purpose (an invoice PDF, the account statement) is a secondary button in the `PageHeader` actions, with the format in the label ("Download PDF"). CSV exports go in a "⋯" menu on the list. Every download goes through the portal's download helper: the button shows "Preparing…" while it works, and an inline message with "Try again" shows if it fails. Trade-off: the two PDF links move onto the helper, and CSV exports are one tap further away.
- **B.** Files stay text links in the card header and only the failure handling is shared. Trade-off: smallest change, and headers still wrap at 390 px.

**Agreed (2026-12-17):** A (one download pattern: PDF and statement as header buttons, CSV in ⋯, all through the helper with Preparing… and Try again).
