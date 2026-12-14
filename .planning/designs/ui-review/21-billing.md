# Phase 21 review: billing and finance

These are the pages the owner, or a billing person, uses at a desk. Once a month they start, review and finalize the billing run. Every day they record payments, chase what is overdue, approve client emails and fix invoices with credit memos. A technician opens only Agreements, Products and Rates, to check what a client's contract covers before logging time.

**How captured (2026-12-14).**
- `UI_REVIEW_GROUP=billing` captured every billing page signed in as the demo billing user (Bo, `billing@example.com`: invoice read, billing write and finalize, payments, reports).
- `UI_REVIEW_GROUP=billing-tech` captured the three pages a tech can open (Terry Tech, `tech@example.com`): agreements, products and rates.
- Every page is at 1280 px and 390 px, on seeded demo data (see [README](README.md) for the command). The capture never clicks Finalize, Void, Send or Record, so screens show pages at rest.
- Screenshots live in `.triad/ui/review/billing/` and `.triad/ui/review/billing-tech/` (not committed).

**Reading the screenshots.**
- Captures are full-page. The sticky header, the phone bottom bar and the desktop rail are drawn where they sit in the first screen, so on long pages the bottom bar covers content halfway down. That comes from the screenshot method.
- `run-detail-*.png` (run 2) and `invoice-detail-final-*.png` (invoice 3, finalized, owes money) caught the page while it still said "Loading…". Those two pages are judged from the code. The capture spec should wait for the page title (handoff note for the build plans, as in phase 20).
- `payments-new-*.png` (`?new=1`) is identical to `payments-*.png`: the record form is always open, so the URL flag changes nothing.
- Seed data gaps: no client emails are pending, no late-fee rule is set (so Late fees is empty), no NinjaOne device data exists, and no invoices exist before November 2026.
- Procurement (orders, inventory, markup), listed for this group in the README, was not captured in 21-01 and is not reviewed here. See the last section.

Proposals refer to the cross-page conventions **C1-C9** (agreed in phase 20) and to the billing conventions **B1-B6** in the [README](README.md). B1-B6 are agreed first. The phase 20 kit already exists in `frontend/src/components/` (`PageHeader`, `DataTable`, `FilterBar`, `useUrlState`, `Skeleton`/`EmptyState`/`ErrorState`, `ConfirmInline`, `Toast`, `SaveStatus`, `StatusBadge`) with `frontend/src/format.ts`. **No billing page uses any of it yet.** Most proposals below mean "move this page onto the kit", plus the billing rules in B1-B6.

Severity:
- **Broken:** does not work, loses data, or a finance reader is likely to misread an amount.
- **Confusing:** works, but users misread it or slow down.
- **Polish:** looks or reads worse than it should.

---

## Billing navigation (BillingLayout tabs and rail)

**Used for:** moving between the eleven billing pages, and seeing at a glance whether anything needs attention ("2 overdue", "N to review").

**Screens:**
- every billing capture shows the tabs, for example [runs-1280](../../../.triad/ui/review/billing/runs-1280.png) and [runs-390](../../../.triad/ui/review/billing/runs-390.png)
- [payments-390](../../../.triad/ui/review/billing/payments-390.png) (the active tab is off screen)
- [shell-command-palette-1280](../../../.triad/ui/review/billing/shell-command-palette-1280.png), [shell-command-palette-390](../../../.triad/ui/review/billing/shell-command-palette-390.png)
- tech: [agreements-1280 (tech)](../../../.triad/ui/review/billing-tech/agreements-1280.png), [agreements-390 (tech)](../../../.triad/ui/review/billing-tech/agreements-390.png)

**Checker:** clean on every billing page at both widths, for both users (no console errors, no page overflow, no unnamed controls). The command palette crash from phase 20 is fixed: it opens with a "Record a payment" action.

**Works well:**
- The tab badges are useful: "2 overdue" on Receivables and "N to review" on Client emails, refreshed every minute.
- The breadcrumb ("Finance › Monthly runs") and the billing user's rail bookmarks (Invoices, Receivables, Monthly runs, Aging) get the billing person straight to daily work.
- The tabs are trimmed by permission: a tech sees only Agreements, Products and Rates, and is redirected there from any other billing URL.

**Issues:**

- **I1 (Confusing).** Every tab has the same page title. `BillingLayout` renders one `h1` "Billing" above the tabs. The page's own name (Monthly runs, Payments…) appears only as the selected tab, and detail pages add a smaller `h2` ("Billing run 2026-12", "Draft invoice #6") under the same "Billing". This breaks C1: no subtitle, and no primary action on the right (each page puts its main action somewhere else, see the page sections).
- **I2 (Confusing).** Eleven tabs in one row do not fit on a phone. At 390 px only four tabs show ("Monthly runs", "Invoices", "Receivables 2 overdue", "Client emails"), each wrapped onto two lines. The row scrolls sideways with no visible cue. On Payments, Credit memos, Late fees, Agreements, Products, Rates and Reports **the selected tab is off screen**, so nothing on the page says where you are, except the header title.
- **I3 (Confusing).** The tabs mix daily work, corrections, setup and reports in one flat row: Monthly runs · Invoices · Receivables · Client emails · Payments · Credit memos · Late fees · Agreements · Products · Rates · Reports. A monthly task (runs), daily tasks (payments, emails) and rarely changed setup (products, rates) look equally important.
- **I4 (Confusing).** The tech has no page title on billing pages. Agreements, Products and Rates are hidden from a tech's navigation (`listedWith: invoice:read` in `navConfig.ts`), so the header breadcrumb is empty at 1280 px and the phone header title is blank at 390 px. The tech reaches these pages only by URL or from a client page.
- **I5 (Polish).** Receivables and the Aging report overlap. The billing user's rail has both "Receivables" (`/billing/receivables`, aging by client with actions) and "Aging" (`/reports/aging`). Both show "what is overdue by bucket", and nothing explains the difference.
- **I6 (Polish).** Detail pages say "Loading…" in a red error box. Run detail and Invoice detail render their loading state through `ErrorMsg`, so every page load flashes a pink alert. This breaks C4.

**Proposals:**

- **I1.** Page title:
  - **A (Recommended).** Apply C1 A on every billing page: the shared `PageHeader` with the page name as title ("Monthly runs", "Payments"), an optional subtitle, and the page's single primary action on the right ("Start billing run", "Record payment", "Issue credit memo"…). "Billing" stops being an `h1`; it is already in the breadcrumb as "Finance". Detail pages get a back link above the title ("← Monthly runs"). Trade-off: eleven small edits, all mechanical.
  - **B.** Keep "Billing" as the `h1` and add the page name as a subtitle. Trade-off: less change, but the title still never matches the page.
- **I2.** Tabs on phones:
  - **A (Recommended).** Under 768 px, replace the tab row with one full-width select ("Billing page: Payments ▾") that lists the same pages with their badges. The selected page is always visible. Trade-off: one more tap to switch pages on a phone.
  - **B.** Keep the scrolling row, scroll the selected tab into view, and add a fade at the edges to show more. Trade-off: badges still wrap, and the row is still hard to scan.
  - **C.** Hide the tabs on phones and rely on the bottom bar and All pages. Trade-off: no in-section navigation at all on phones.
- **I3.** Tab grouping:
  - **A (Recommended).** Keep one row, but order and space it in three groups: **Daily** (Invoices, Receivables, Payments, Client emails) · **Month end and corrections** (Monthly runs, Credit memos, Late fees) · **Setup** (Agreements, Products, Rates), then Reports. Groups are separated by a thin divider, with no extra labels. Trade-off: the order changes from what the owner knows today.
  - **B.** Two levels: three section tabs (Billing, Setup, Reports) with sub-tabs. Trade-off: clearer, but adds a click and a second tab bar.
  - **C.** Leave the order as is. Trade-off: nothing to learn, nothing gained.
- **I4.** Tech title:
  - **A (Recommended).** Give the breadcrumb and phone header a title for any page the user can open, even when the page is not listed in their navigation ("Finance › Agreements"). Trade-off: none. Whether a tech should see these pages in All pages is a separate owner choice (see Agreements I6).
  - **B.** List Agreements, Products and Rates in the tech's All pages under Finance. Trade-off: also fixes the title, but adds finance entries to a tech's navigation.
- **I5.** Receivables vs Aging:
  - **A (Recommended).** Keep Receivables as the working page (with actions). Give the Aging report a one-line subtitle linking to it ("The same balances, for export and history. To act on them, open Receivables."). Trade-off: both stay. The report page itself is reviewed in phase 23.
  - **B.** Drop "Aging" from the default billing rail bookmarks. Trade-off: the owner may use it for exports.
- **I6.** Loading on detail pages: **A (Recommended).** Apply C4 A: a `Skeleton` in the shape of the header and the table, never a red box. Trade-off: none.

**Agreed (2026-12-14):** I1 A (C1 PageHeader per page with its primary action; 'Billing' is no longer the h1). I2 A (phone: full-width 'Billing page: … ▾' select with badges). I3 A (one row in groups: Daily Invoices, Receivables, Payments, Client emails · Month end Monthly runs, Credit memos, Late fees · Setup Agreements, Products, Rates · Reports; thin dividers, no labels). I4 A (breadcrumb and phone title for any page the user can open). I5 A (Receivables is the working page; Aging report subtitle links to it). I6 A (Skeleton, never a red Loading box).

## Monthly runs (/billing/runs)

**Used for:** once a month, start a run for the month (it builds draft invoices), then open it to review and finalize. Also a history of past runs.

**Screens:**
- [runs-1280](../../../.triad/ui/review/billing/runs-1280.png)
- [runs-390](../../../.triad/ui/review/billing/runs-390.png)

**Checker:** clean at both widths.

**Works well:**
- The one-line explanation states the whole monthly flow in order (start, review, finalize) with the key words in bold.
- "Start billing run" is the only filled button, and the month is prefilled with the current month.
- The table is short and complete: period, status, invoice count, total and warnings.

**Issues:**

- **I1 (Confusing).** The month is a free-text field labelled "Month (YYYY-MM)". It relies on a pattern check and the browser's bubble. A month picker or a list of recent months would make a mistyped period impossible. The run starts on one click, with no "this will build N draft invoices for December 2026" preview.
- **I2 (Polish).** Money and counts are left-aligned. "Total" ($4,843.88) and "Invoices" (3) sit left in wide columns, unlike every other billing table (breaks C2 and B1).
- **I3 (Polish).** Statuses are lowercase pills in their own colours: "draft" in amber, "finalized" in green. Under C8, Draft is neutral. Invoices use "final" for the same idea (see B2).
- **I4 (Polish).** Periods show as "2026-12" rather than a month name. "Warnings" is blank when there are none, so an empty column takes a fifth of the table.
- **I5 (Polish).** At 390 px the Warnings column is cut off at the right edge, and the start form puts a two-line button beside the field.

**Proposals:**

- **I1.** Starting a run:
  - **A (Recommended).** Put "Start billing run" in the page header (C1 A). It opens a small panel with a month select (the current and previous two months, as "December 2026"), one line saying what will happen ("Builds draft invoices from agreements, unbilled time and charges. Nothing is sent or numbered until you finalize."), and "Start run" / "Cancel". Trade-off: one extra click, which is fine for a monthly task.
  - **B.** Keep the inline form, but use a native month input. Trade-off: native month pickers are poor in some browsers, and there is still no explanation at the point of action.
- **I2-I4.** Table: **A (Recommended).** Move to `DataTable` (C2 A): right-align Invoices and Total with tabular figures (B1), status as `StatusBadge` (B2: Draft neutral, Reviewed info, Finalized success, Cancelled neutral), period as "Dec 2026", and Warnings as an amber "2 warnings" badge, shown only when there are any. Trade-off: none.
- **I5.** Phone: **A (Recommended).** Covered by C2 A (own scroll, sticky Period column) and C7 A (full-width button under the field). Trade-off: none.

**Agreed (2026-12-14):** I1 A ('Start billing run' header button, panel with month select of this and the previous two months, one-line explanation that nothing is sent or numbered until finalize). I2-I4 A (DataTable, right-aligned money, B2 badges, 'Dec 2026', amber 'n warnings' badge only when present). I5 A.

## Run detail (/billing/runs/:id)

**Used for:** reviewing one month's draft invoices, reading the warnings, marking the run reviewed, picking the invoice date and finalizing every invoice at once. It can also cancel the run.

**Screens:**
- [run-detail-1280](../../../.triad/ui/review/billing/run-detail-1280.png) (caught loading)
- [run-detail-390](../../../.triad/ui/review/billing/run-detail-390.png) (caught loading)

**Checker:** clean, but both captures show only the red "Loading…" box. The loaded page is judged from `Runs.tsx` (`RunPage`).

**Works well:**
- The flow is staged: a draft run shows only "Mark reviewed" with a reminder to open each invoice. Only a reviewed run shows the invoice date and "Finalize all invoices".
- The finalize confirmation names the count and the total ("Finalize 3 invoices totalling $4,843.88? Finalized invoices cannot be edited.").
- Warnings get their own card titled "Warnings (n): read before finalizing", above the actions.
- The footnote explains what is not included (time logged after the run started) and where it goes.

**Issues:**

- **I1 (Confusing).** Loading shows as an error (Billing navigation I6). The capture shows nothing but a pink "Loading…" box.
- **I2 (Confusing).** "Finalize all invoices" and "Cancel run" sit side by side and confirm through the browser. Finalize is the most consequential button in the app: it numbers and freezes every invoice in the month. Both it and the red "Cancel run" use `window.confirm`, and they sit in the same action row. A mis-tap on a phone goes through one browser dialog that looks like any other. This is the pattern C5 replaced, and B3 sets the finance rule.
- **I3 (Confusing).** The invoice table has no totals row. Subtotal, Tax and Total are per invoice, and the run total appears only as plain text next to the title ("3 invoices · $4,843.88"). Before finalizing, the user cannot check the column sums against what they expect (B1 totals rows).
- **I4 (Confusing).** Per-invoice warnings show only as a count ("2 warning(s)") in a Notes column, which also holds void reasons. To read them, the user opens each invoice.
- **I5 (Polish).** Header and dates do not follow C1 and C9. The title is a smaller `h2` under "Billing". The draft invoice link reads "draft". The footnote prints browser-locale timestamps with seconds ("Reviewed 12/14/2026, 5:45:13 PM") or "—".
- **I6 (Polish).** "Invoice date (blank = today)" puts the rule in the label. The default is never shown as a date.

**Proposals:**

- **I2.** Finalize and cancel:
  - **A (Recommended).** Apply B3 A. "Finalize all invoices" is the page's one primary action, in the page header (C1 A). It opens an in-page confirmation panel that lists what will happen: "Finalize 3 invoices for December 2026, total $4,843.88, invoice date Mon 14 Dec 2026. Invoices are numbered and can no longer be edited." It has "Finalize 3 invoices" (primary) and "Cancel" (focused). "Cancel run" moves away from it, into a "⋯" menu in the header, and confirms in the page ("Cancel the December 2026 run and discard its 3 draft invoices?"). Trade-off: needs the B3 confirm panel. Nothing else changes.
  - **B.** Keep both buttons in place, but replace `window.confirm` with `ConfirmInline`. Trade-off: smaller change, but the two buttons still sit side by side.
- **I3-I4.** Table:
  - **A (Recommended).** `DataTable` with a totals row (Subtotal, Tax, Total) under the money columns (B1). Status as `StatusBadge`. The Notes column becomes "Warnings": an amber badge "2 warnings" that expands the row to show the warning text in place, so the user can read every warning from the run page. Trade-off: rows grow when expanded.
  - **B.** Totals row only. Keep the count. Trade-off: the user still opens each invoice to read its warnings.
- **I5-I6.** Header and dates: **A (Recommended).** `PageHeader` titled "December 2026 run", with the status badge and subtitle "3 invoices · $4,843.88", and the back link "← Monthly runs". Dates per C9. The invoice date field shows today's date prefilled ("Invoice date: Mon 14 Dec 2026", changeable), and drafts link as "Draft #6". Trade-off: none.
- **I1.** Loading: covered by Billing navigation I6 A.

**Agreed (2026-12-14):** I1 A (Skeleton). I2 A (Finalize all invoices is the one primary header action with a B3 panel stating count, month, total and invoice date; Cancel run in a ⋯ menu with its own confirm). I3-I4 A (totals row; Warnings column with an amber badge that expands the warning text in place). I5-I6 A ('December 2026 run' title with status and '3 invoices · $4,843.88'; C9 dates; invoice date prefilled with today).

## Invoices (/billing/invoices)

**Used for:** finding an invoice (draft, final or void) and seeing what each client owes on it. It is also where a one-off invoice is started.

**Screens:**
- [invoices-1280](../../../.triad/ui/review/billing/invoices-1280.png)
- [invoices-390](../../../.triad/ui/review/billing/invoices-390.png)

**Checker:** clean at both widths.

**Works well:**
- Total and Balance are right-aligned, and the payment column flags overdue invoices in red with the days ("25d overdue").
- The Payment filter speaks the user's language ("Owes money", "Overdue", "Nothing paid", "Paid"), and Receivables links here pre-filtered by client.
- Drafts sort first and are clearly marked.

**Issues:**

- **I1 (Confusing).** A create form sits inside the filter row. "New one-off invoice for [Select client…] [Create draft]" stands between the filters and the table, and looks like a third filter. This breaks C1 (the primary action belongs in the header) and C3 (the filter row holds only filters).
- **I2 (Confusing).** Up to three badges describe one invoice, across two columns. Status ("final") and Payment ("partial" + "10d overdue") are separate pills in separate tone maps. All are lowercase, and "final" here is "finalized" on runs. A draft row leaves Date, Due, Balance and Payment blank (B2).
- **I3 (Confusing).** Filters are not in the URL, and there is no search. Status and Payment live in page memory (only `?pay=` and `?org=` are read on arrival), so Back from an invoice resets them (breaks C3). There is no search by number or client, and the list stops silently at 100 invoices.
- **I4 (Broken).** At 390 px the dates run together. Date and Due wrap inside narrow cells, so the rows read "2026-2026- / 11-04 12-04". Invoice numbers break over three lines ("INV- / 2026- / 0003"), and Balance and Payment are off screen.
- **I5 (Polish).** Zero and empty values are inconsistent. A paid invoice's balance is "–" (en dash), a draft's is blank, and dates are ISO ("2026-11-04") rather than C9 (B1).

**Proposals:**

- **I1.** One-off invoice:
  - **A (Recommended).** Move it to the page header as "New invoice" (C1 A). It opens a small panel with the client select and "Create draft". Trade-off: one extra click.
  - **B.** Keep the inline form, but on its own line above the filters, with a heading. Trade-off: still competes with the filters.
- **I2.** Status display (see B2):
  - **A (Recommended).** One "Status" column with one badge: Draft · Unpaid · Partly paid · Paid · Written off · Void, plus an "Overdue 10 d" danger badge beside it when late. Drafts show "—" for dates and balance. Trade-off: the lifecycle (final) is implied rather than shown. It is obvious from the invoice number.
  - **B.** Keep two columns, but map both onto `StatusBadge` tones with sentence-case words. Trade-off: still two to three badges per row.
- **I3.** Filters: **A (Recommended).** Apply C3 A: a search box (number or client) and the Status and Payment selects in a `FilterBar`, values in the URL via `useUrlState`, "Reset filters" when changed. Add paging or "Show more" past 100 (C2). Trade-off: none.
- **I4-I5.** Table: **A (Recommended).** `DataTable` with a sticky Number column and no wrapping in number and date cells (C2 A). Dates per C9 in a compact table form (see B6), and money per B1. Trade-off: none.

**Agreed (2026-12-14):** I1 A ('New invoice' header button opening a client panel). I2 A (one Status badge Draft/Unpaid/Partly paid/Paid/Written off/Void plus 'Overdue n d' danger flag; drafts show '—'). I3 A (search by number or client, Status and Payment in a FilterBar with URL state, Reset, 'Show more' past 100). I4-I5 A (DataTable, sticky Number column, no wrapping, C9 dates, B1 money).

## Invoice detail (/billing/invoices/:id)

**Used for:** checking and correcting a draft invoice (lines, quantities, prices, credits, unbilled work), then finalizing or discarding it. On a finalized invoice: downloading the PDF, preparing the email, recording or undoing payments, writing off the balance, or voiding the invoice.

**Screens:**
- draft (invoice 6, in the December run): [invoice-detail-1280](../../../.triad/ui/review/billing/invoice-detail-1280.png), [invoice-detail-390](../../../.triad/ui/review/billing/invoice-detail-390.png)
- finalized (invoice 3, owes money): [invoice-detail-final-1280](../../../.triad/ui/review/billing/invoice-detail-final-1280.png), [invoice-detail-final-390](../../../.triad/ui/review/billing/invoice-detail-final-390.png) (both caught loading, judged from `Invoices.tsx`)

**Checker:** clean, but the finalized invoice was captured while loading.

**Works well:**
- Subtotal, Tax and Total sit in a footer right under the Amount column. It is the only billing detail page with a proper totals block.
- A draft that belongs to a run says so instead of offering Finalize ("This draft is part of a billing run: finalize it from the run.").
- Voiding a finalized invoice asks for a reason and explains that the number is never reused. Write-offs and undone payments stay visible, struck through, with their reason.
- The add-line form explains credits ("Add a line (or a credit)", "negative for a credit").

**Issues:**

- **I1 (Broken).** Draft lines are hard to edit and at 390 px impossible to edit.
  - Every line is a row of always-open inputs with its own "Save" and a red "Remove" link.
  - The description box cuts the text ("Support block: 10 h included, 0…").
  - The "%" after the tax box wraps onto its own line.
  - Amount does not update until Save, so an edited line shows the old amount.
  - At 390 px the quantity and price boxes are one character wide ("1,5"), and "Remove" is cut off.
- **I2 (Broken).** Destructive actions on one click or through browser prompts. "Remove" deletes a line with no confirmation. "Discard draft" uses `window.confirm`. "Void invoice", "Write off balance", payment "undo" and write-off "reverse" each use `window.prompt` for the reason. A prompt cannot show the amount or client well, and on phones it can be dismissed by accident (B3).
- **I3 (Confusing).** Actions are scattered across the page.
  - "Download PDF", "Prepare email to client" and "Billing run" sit at the far right of the title row.
  - "Record payment" (styled as a primary link) and "Write off balance" sit in the Payment card.
  - "Add line" is a filled button in its own card.
  - "Add unbilled time and charges", "Finalize invoice" and "Discard draft" sit at the bottom.
  - On a draft in a run, the bottom row reads: secondary button, grey hint, red "Discard draft".

  There is no single primary action per state (C5).
- **I4 (Confusing).** The finalized invoice's money summary is a line of text. "partial · Total **$1,500.00** · Paid **$750.00** · Balance **$750.00**" runs as one wrapping sentence with a primary-styled link at the end. The payments list below it is prose ("$750.00 · 2026-12-09 · check #Check 1042"), with a lowercase red "undo".
- **I5 (Polish).** Status and dates. Status is a lowercase pill ("draft", "final"). "Created 12/14/2026, 5:45:13 PM" and "Invoice date 2026-11-04 · Due 2026-12-04" break C9. The client name is grey text, not a link to the client.
- **I6 (Polish).** "Add unbilled time and charges" gives no feedback when nothing is found. "Prepare email to client" navigates away to Client emails with no message.

**Proposals:**

- **I1.** Editing lines:
  - **A (Recommended).** Read-only line table by default (like the finalized view). Each row has an "Edit" action that turns only that row into fields, full width, with the amount recalculated as you type, and "Save" / "Cancel". On phones, lines show as cards ("Security Retainer (Dec 2026) · 1 × $1,500.00 = $1,500.00 · Tax 0%") and Edit opens the fields stacked. "Remove" is in the row's action menu and follows B3 (Undo toast). Trade-off: one more click to edit a line, but the table becomes readable and phones become usable.
  - **B.** Keep the always-open inputs, but widen description, keep "%" inside the field and make the table scroll on phones. Trade-off: less work, still a wall of inputs and a Save per row.
- **I2.** Confirmations: **A (Recommended).** Apply B3 A: Discard draft, Void invoice and Write off balance confirm in the page, naming invoice, client and amount. The required reason is a field in the confirmation, not a prompt. Line remove and payment undo use an Undo toast or an inline confirmation per B3. Trade-off: none beyond B3.
- **I3-I4.** Layout:
  - **A (Recommended).** `PageHeader` with back link "← Invoices", title "INV-2026-0003" or "Draft invoice #6", status badge (B2), subtitle "Northwind Legal · Invoice date Wed 4 Nov 2026 · Due Fri 4 Dec 2026 (Net 30)". It has one primary action per state:
    - **draft:** "Finalize invoice", or the run link when the draft is in a run;
    - **final with a balance:** "Record payment";
    - **paid:** none.

    Everything else (Download PDF, Prepare email, Add unbilled, Write off, Void or Discard) goes in a "⋯ More" menu, with the destructive ones last and in red. On a finalized invoice, a summary block on the right of the line table shows Total / Paid / Credited / Written off / **Balance due** as a right-aligned money column (B1). The payments list becomes a small table: date, method, reference, amount, action. Trade-off: some actions move into a menu, one click further.
  - **B.** Keep the actions where they are, but make only one of them filled per state, and turn the payment line into the summary block. Trade-off: less to learn, and the actions stay scattered.
- **I5-I6.** **A (Recommended).** C9 dates, client name as a link, sentence-case badges (B2). "Add unbilled" shows a toast with what was added ("Added 3 lines, $450.00", or "Nothing unbilled for Northwind Legal"). "Prepare email" shows a toast with a link ("Email prepared. Review it in Client emails"), instead of navigating away. Trade-off: none.

**Agreed (2026-12-14):** I1 A (read-only lines with a per-row Edit → fields, live amount, Save/Cancel; cards on phones). I2 A (B3 in-page confirms naming invoice, client and amount; reason is a field in the confirmation; line remove and payment undo via inline confirm or Undo toast). I3-I4 A (PageHeader with number, badge, client link, invoice and due dates with terms; one primary per state: draft Finalize invoice or the run link, unpaid Record payment, paid none; the rest in a '⋯ More' menu, destructive last in red; Total/Paid/Credits/Balance summary block). I5-I6 A (C9 dates, client link, toasts for Add unbilled and Prepare email).

## Receivables (/billing/receivables)

**Used for:** daily: who owes what, and how late, by client. From each row: record a payment, download a statement, or prepare a statement email.

**Screens:**
- [receivables-1280](../../../.triad/ui/review/billing/receivables-1280.png)
- [receivables-390](../../../.triad/ui/review/billing/receivables-390.png)

**Checker:** clean at both widths.

**Works well:**
- The strongest billing page:
  - four summary tiles (Outstanding, Past due, Overdue invoices, Unapplied credit), with past due tinted red only when something is late;
  - aging buckets right-aligned, with a bold totals row;
  - an "As of" date in the business time zone.
- Each client row says how many invoices are open and how late the oldest is ("1 open, oldest 10d late"), and the name links to that client's open invoices.
- "Credit" is explained in the intro line.

**Issues:**

- **I1 (Broken).** Zero cells read as negative amounts. Empty buckets show "–" (an en dash) right-aligned, directly against the next column's amount. The Northwind row reads "–$750.00", and the Total row reads "**–$855.88**" in red, which looks like a negative balance. A finance reader can misread the most important number on the page (B1).
- **I2 (Confusing).** Three actions per row. "Record payment" (link), "Statement PDF" and "Prepare statement email" (outlined buttons) take more width than the numbers. C2 says three or more row actions go in a "⋯" menu.
- **I3 (Confusing).** At 390 px rows are about 180 px tall. The client cell wraps "Northwind / Legal 1 / open, / oldest 10d / late". The actions and the Credit column are off screen, and the summary tiles take two rows.
- **I4 (Polish).** The tiles are a local `Stat` component, not the shared `StatTile`. "Outstanding" and "Past due" show the same $855.88 when nothing is current, so two of four tiles say the same thing. "As of 2026-12-14" is ISO (C9).

**Proposals:**

- **I1.** Zeros: **A (Recommended).** Apply B1 A: zero buckets show "$0.00" in light grey (or "—" em dash with spacing and a screen-reader label "none", if the owner prefers), never an en dash touching an amount. Past-due amounts keep red **and** get no minus sign. Trade-off: none. It is the B1 rule.
- **I2.** Row actions:
  - **A (Recommended).** Keep "Record payment" as the one visible row action (it is the daily job). "Statement PDF" and "Prepare statement email" go into a "⋯" menu (C2 A). Trade-off: statements are one click further.
  - **B.** Show all three as text links. Trade-off: still wide, and three links per row.
- **I3.** Phone: **A (Recommended).** On phones show one card per client ("Northwind Legal · owes $750.00 · oldest 10 d late", with the non-zero buckets listed under it and "Record payment" full width). Tiles as a 2 × 2 grid of the shared `StatTile`. Trade-off: a second layout, justified because this is the page someone checks on the go.
- **I4.** **A (Recommended).** Use `StatTile`. Show "Current" instead of "Outstanding" when the two would match, or keep Outstanding and drop the repeated Past due. C9 for the date. Trade-off: none.

**Agreed (2026-12-14):** I1 A (B1 grey '$0.00' zeros, no minus on past due). I2 A ('Record payment' visible; statements in a ⋯ menu). I3 A (phone cards per client with full-width Record payment; 2 × 2 shared StatTiles). I4 A (StatTile; no duplicate Outstanding/Past due tile; C9 date).

## Client emails (/billing/reminders)

**Used for:** reviewing every client-facing email before it goes out: invoice emails, payment reminders and statements. Each can be edited, refreshed, approved and sent, or dismissed with a reason. Also the history of sent, dismissed and expired messages.

**Screens:**
- [reminders-1280](../../../.triad/ui/review/billing/reminders-1280.png)
- [reminders-390](../../../.triad/ui/review/billing/reminders-390.png)

**Checker:** clean at both widths. **Empty in the seed:** no notices are pending, so the page shows only the intro, the view buttons and "Nothing waiting for review." The card layout is judged from `Reminders.tsx` (`NoticeCard`).

**Works well:**
- The promise is stated up front and in bold: "prepared for you, never sent automatically".
- Safe defaults in the code:
  - "Approve & send" is disabled while edits are unsaved, while a notice is blocked, or while balances have changed ("Refresh it before sending").
  - Dismiss asks for a reason in the page, not in a browser prompt. It is the only billing action that already follows C5.
- Bulk send reports which messages failed and why.

**Issues:**

- **I1 (Confusing).** The empty state does not say what to do. "Nothing waiting for review." sits under two buttons ("Prepare reminders now", "Prepare monthly statements") that do not say what they will prepare, for whom, or whether anything will be sent. With two overdue invoices in the seed, "Prepare reminders now" is the obvious next step, and nothing points to it.
- **I2 (Confusing).** The view switch looks like a row of buttons. Pending / Sent / Dismissed / Expired are dark and outlined buttons with no counts. They do the job of tabs or a filter (C3). At 390 px they sit above two full-width "Prepare" buttons, and all six controls look equally important.
- **I3 (Broken).** Sending is one click, and bulk sending has no confirmation. Each card's "Approve & send" sends a real email to a client at once. "Send 3 selected" sends several with no summary of who and how much. Both are irreversible client-facing actions (B3).
- **I4 (Confusing).** Each pending card opens a 10-row monospace editor. With several reminders the page is a long column of editable text boxes, and the summary line (client, kind, amount, invoices) is easy to lose. Invoice lines under it are small grey text ("INV-… · due 2026-11-19 · 25 days late · $105.88").
- **I5 (Polish).** Kinds and statuses are plain grey chips and text: "Reminder: Stage 1", "prepared 12/14/2026, 5:45:13 PM", "sent … · email delivered". They should be `StatusBadge` and C9 dates.

**Proposals:**

- **I1.** Empty state: **A (Recommended).** C4 A: "Nothing waiting for review. 2 clients have overdue invoices." with "Prepare reminders" as the primary action. The page header holds "Prepare…" as one menu: "Payment reminders for overdue invoices" and "Monthly statements for all clients with a balance", each saying that nothing is sent until approved. Trade-off: none.
- **I2.** View switch: **A (Recommended).** Make it a segmented filter with counts ("Pending 3 · Sent 24 · Dismissed 2 · Expired 0"), with the value in the URL (C3 A). Trade-off: needs counts from the API, or show counts for Pending only.
- **I3.** Sending:
  - **A (Recommended).** Apply B3 A. "Approve & send" stays one click per card, because approving *is* the review, but it shows an Undo toast for about 10 seconds before the email actually leaves, if the server can hold the send. Otherwise it confirms in the page ("Send reminder to accounts@northwind.example for $750.00?"). Bulk "Send 3 selected" always confirms in the page with the list of clients and the total. Trade-off: a short delay on sending, or one extra click.
  - **B.** In-page confirmation on every send. Trade-off: safest, but slower when sending ten approved reminders one by one.
- **I4.** Card layout:
  - **A (Recommended).** Collapsed cards by default: summary line (client, kind badge, amount, invoice count, recipients) with the subject. "Review" expands the editor, with a normal (not monospace) font, and Approve / Dismiss under it. Trade-off: one click to read the full text.
  - **B.** Keep the editors open, but cap them at 6 rows that grow on focus. Trade-off: still a long page.
- **I5.** **A (Recommended).** `StatusBadge` for kind and status (B2), C9 dates, relative time in the list ("prepared 2 h ago"). Trade-off: none.

**Agreed (2026-12-14):** I1 A (empty state names overdue clients; 'Prepare…' header menu). I2 A (segmented filter with counts, value in URL). I3 A (single 'Approve & send' stays one click with a ~10 s Undo toast if the server can hold the send, otherwise an in-page confirm naming client and amount; bulk send always confirms with who and how much). I4 A (collapsed cards with summary; 'Review' expands a normal-font editor). I5 A (StatusBadges, C9 and relative dates).

## Payments (/billing/payments)

**Used for:** recording money received (one payment split across invoices, with the rest kept as credit), and later applying credit, refunding, or voiding a payment entered by mistake.

**Screens:**
- [payments-1280](../../../.triad/ui/review/billing/payments-1280.png), [payments-390](../../../.triad/ui/review/billing/payments-390.png)
- [payments-new-1280](../../../.triad/ui/review/billing/payments-new-1280.png), [payments-new-390](../../../.triad/ui/review/billing/payments-new-390.png) (identical: `?new=1` has no effect)

**Checker:** clean at both widths.

**Works well:**
- The intro states the rule clearly: payments are never edited; void with a reason and record again.
- The allocation logic in the form (shown once a client is chosen, not captured) is good:
  - open invoices are listed oldest first;
  - "Auto-apply, oldest first" fills the boxes;
  - a live line says "Over-applied by $X", "$X will be kept as credit" or "Fully applied".
- Coming from an invoice ("Record payment") preselects the client and fills the amount and the allocation.

**Issues:**

- **I1 (Confusing).** The record form is always open above the list. It takes about 240 px on desktop and about 450 px on a phone, so the list of payments starts below the fold. `?new=1` (used by every "Record payment" link) changes nothing, because the form is always shown.
- **I2 (Confusing).** The form's order and labels slow down entry.
  - The allocation table appears only after a client is picked, between Reference and Notes, so the form changes shape mid-entry.
  - "Date received (blank = today)" and "Amount received ($)" put rules and units in labels.
  - The date shows the browser's "mm/dd/yyyy".
  - Validation is one message under the form ("Choose a client and enter the amount received"), not per field (C6).
- **I3 (Confusing).** Void and refund go through browser prompts. "Void payment" (`window.prompt`, "e.g. check bounced") and refund "void" act on a typed reason, without showing the amount or client. "Void payment" sits in the expanded row next to "Record refund" (B3).
- **I4 (Confusing).** The list hides state. There is no Status column: a voided payment is only struck through. Unapplied shows "–" glued to the "details" link ("–details"). The method is lowercase ("check", "ach"). The expand toggle is a lowercase "details / hide" link, and the expanded row is a stack of prose lines.
- **I5 (Polish).** At 390 px the table squeezes and cuts off Unapplied and details. Dates are ISO (C9).

**Proposals:**

- **I1.** Form placement:
  - **A (Recommended).** "Record payment" in the page header (C1 A) opens the form as a panel above the list. `?new=1` opens it directly, so every link elsewhere keeps working. After saving, the panel closes and a toast says "Payment of $750.00 from Northwind Legal recorded". On phones the panel is full screen. Trade-off: one click before entering (none when arriving from an invoice). See B4.
  - **B.** Keep it inline, but collapsed to a single "Record a payment" bar until clicked. Trade-off: similar result, less consistent with the other create forms.
- **I2.** Form: **A (Recommended).** Order the fields Client → Amount → Date → Method → Reference, then "Apply to invoices" (always shown once a client is chosen, with an empty state), then Notes, then the button. Use money inputs with a "$" prefix (B5), today's date prefilled instead of "blank = today", and per-field errors (C6). Trade-off: none.
- **I3.** **A (Recommended).** Apply B3 A: void and refund-void confirm in the page, naming the payment ("Void $750.00 check 1042 from Northwind Legal? Its $750.00 on INV-2026-0003 is unapplied.") with the reason as a required field. Trade-off: none beyond B3.
- **I4-I5.** List: **A (Recommended).** `DataTable` with a Status column (`StatusBadge`: Void neutral; active payments show nothing), methods in display case ("Check", "ACH", "Card"), Unapplied per B1, and the row opening a detail panel (or page) with applications, refunds and actions as small tables. C9 dates. Trade-off: none.

**Agreed (2026-12-14):** I1 A ('Record payment' header button opens the form panel; ?new=1 opens it; success toast). I2 A (Client → Amount → Date (today) → Method → Reference → Apply to invoices → Notes; B5 money inputs). I3 A (B3 in-page void and refund-void confirms naming payment and what is unapplied; reason required). I4-I5 A (DataTable, Void badge, display-case methods, B1 zeros, detail panel).

## Credit memos (/billing/credit-memos)

**Used for:** correcting a finalized invoice with a numbered, permanent credit, then applying that credit to open invoices. Also voiding a memo issued in error.

**Screens:**
- [credit-memos-1280](../../../.triad/ui/review/billing/credit-memos-1280.png)
- [credit-memos-390](../../../.triad/ui/review/billing/credit-memos-390.png)

**Checker:** clean at both widths.

**Works well:**
- The intro explains what a memo is and the "never edited, void and reissue" rule. The form explains its sign convention ("Amounts are positive; the memo reduces what the client owes").
- "Corrects invoice (optional)" lists only that client's open invoices.
- Lines can be added for multi-line memos, with per-line Taxable.

**Issues:**

- **I1 (Broken).** Issuing a memo shows no total and does not confirm. "Issue credit memo" creates a numbered, permanent document at once. The form never shows the memo total (lines plus tax) before it is issued, so the user commits an amount they have not seen (B3).
- **I2 (Confusing).** The form is always open above the list, the same as Payments I1. At 390 px it pushes the list of memos about 700 px down.
- **I3 (Confusing).** Lines can be added but not removed. "Add line" appends a row. There is no way to remove a line except reloading the page. Fields are labelled "Line 1 description" and repeated for each line, which reads as a form, not a list of lines.
- **I4 (Confusing).** The same list problems as Payments: "–details" glued together, voided memos only struck through, "undo" and "Void credit memo" through `window.prompt`, and the expanded row as prose. At 390 px the Reason column wraps to four lines and "details" is cut off.

**Proposals:**

- **I1.** **A (Recommended).** Show a running total under the lines ("Credit: $50.00 + tax $4.13 = **$54.13**", per B1). "Issue credit memo" confirms in the page per B3 ("Issue CM for $54.13 to Contoso Dental? Memos cannot be edited, only voided."). Trade-off: the tax shown before issuing must use the same rule the server uses. If that cannot be guaranteed, show "plus tax at the client's rate" instead of a figure.
- **I2.** **A (Recommended).** Same as Payments I1 A: "Issue credit memo" in the page header opens the form as a panel (B4). Trade-off: one click.
- **I3.** **A (Recommended).** Lines as a small editable table (Description, Qty, Unit price, Taxable, Amount, remove "×"), with "Add line" under it. Trade-off: none.
- **I4.** **A (Recommended).** Same as Payments I4 A: `DataTable`, Status badge, B1 zeros, B3 confirmations, and a detail panel with lines and applications as tables. Trade-off: none.

**Agreed (2026-12-14):** I1 A with owner rule: no tax math in the browser; the form and confirm show 'Credit $50.00 plus tax at the client's rate (8.25%) where lines are taxable', and after issuing a toast shows the exact total from the server; issue confirms in the page per B3. I2 A (header button opens the panel). I3 A (lines as a small table with remove ×). I4 A (as Payments I4 A).

## Late fees (/billing/late-fees)

**Used for:** reviewing which overdue invoices qualify for a late fee under the company rule, ticking the ones to charge, and adding the fees to each client's next invoice.

**Screens:**
- [late-fees-1280](../../../.triad/ui/review/billing/late-fees-1280.png)
- [late-fees-390](../../../.triad/ui/review/billing/late-fees-390.png)

**Checker:** clean at both widths. **Empty in the seed:** no late-fee rule is configured, so the page shows the amber "No late-fee rule is set" note above an empty table. The filled table, the checkboxes and "Charge N late fees" are judged from `LateFees.tsx`.

**Works well:**
- Nothing is charged automatically: the user ticks invoices and applies. The intro says so.
- When a rule exists, it is spelled out in one sentence ("Rule: 1.5% of balance + $25.00 flat, after 10 grace days, at most 3 per invoice").
- Each row shows the fee next to how many fees were already charged on that invoice ("(1 already)").

**Issues:**

- **I1 (Confusing).** Without a rule, the page shows a dead table. The note "No late-fee rule is set. Add a percent or a flat fee in Settings → Late fees." sits above an empty table that says "No invoices qualify right now". That is not true: two invoices are overdue, but no rule exists. "Settings → Late fees" is plain text, not a link.
- **I2 (Broken).** "Charge N late fees" applies at once. It adds charges to clients' next invoices with no confirmation and no total ("Charge 2 late fees" does not say $ or to whom), and it appears below the table only once something is ticked (B3).
- **I3 (Confusing).** There is no "select all" and no running total. With many qualifying invoices the user ticks each one, and never sees the sum being charged.
- **I4 (Polish).** Header cells have no padding, so headings sit off their columns and "FEE" touches the right edge at both widths. Dates are ISO. The checkbox has no visible column heading.

**Proposals:**

- **I1.** **A (Recommended).** When no rule is set, show only an empty state (C4 A): "Late fees are off. Set a percent or flat fee to see which overdue invoices qualify." with a "Set up late fees" link to Settings, and no table. Trade-off: none.
- **I2-I3.**
  - **A (Recommended).** A selection bar above the table (sticky on scroll): "2 selected · $37.50 in fees · [Charge late fees]", plus a select-all checkbox in the header. "Charge late fees" confirms in the page per B3 ("Add $37.50 in late fees to 2 clients' next invoices?"). Trade-off: none.
  - **B.** Keep the button under the table, but add the total to its label and a confirmation. Trade-off: on a long list the button is out of sight.
- **I4.** **A (Recommended).** `DataTable` (C2 A), C9 dates, Days late and money right-aligned with tabular figures (B1). Trade-off: none.

**Agreed (2026-12-14):** I1 A (no rule: empty state 'Late fees are off…' with a 'Set up late fees' link, no table). I2-I3 A (select-all and a sticky bar 'n selected · $x in fees · Charge late fees' with an in-page B3 confirm; fee amounts come from the server as today). I4 A (DataTable, C9 dates, B1 money).

## Agreements (/billing/agreements)

**Used for:** the recurring monthly charges per client: users, devices, flat fees and block hours. The billing person creates agreements, updates quantities (with a reason), adjusts block hours and rollover, ends or resumes an agreement, and reads its quantity history. **A tech** sees the same table read-only, to check what a client's contract covers.

**Screens:**
- billing: [agreements-1280](../../../.triad/ui/review/billing/agreements-1280.png), [agreements-390](../../../.triad/ui/review/billing/agreements-390.png)
- tech: [agreements-1280 (tech)](../../../.triad/ui/review/billing-tech/agreements-1280.png), [agreements-390 (tech)](../../../.triad/ui/review/billing-tech/agreements-390.png)

**Checker:** clean at both widths, for both users.

**Works well:**
- The intro explains the two billing rules a user must know: the quantity on the day the run starts is billed, and mid-month starts or ends get a proration line.
- The table has a footer total, "Active monthly recurring (before tax) $2,884.00".
- Changing a quantity asks "why?" and keeps a history. The NinjaOne device check offers a change but "nothing changes unless you click".
- The New agreement form adapts to type (users or devices, included hours, rollover and cap, all-inclusive).

**Issues:**

- **I1 (Broken).** Columns run into each other.
  - Unit and Qty have no gap, so a flat fee reads "**$1,500.001**" (unit $1,500.00, quantity 1). The tech's view is worse: "$12.0012" and "$8.0030".
  - Monthly and Dates touch: "$144.002026-01-01 → ongoing".
  - Dates run into the "history" link: "ongoinghistory".

  On a page about money, these read as wrong amounts.
- **I2 (Confusing).** Editing happens inside the table. The quantity is a 230 px input in every row. A "why?" box and "Save" appear beside it after a change, and the row grows. The rollover select and the all-inclusive checkbox sit inside the Type cell, and **save on change with no feedback**. Ticking "All-inclusive" silently changes how a client's time is billed (C6: "Saved" / "Could not save").
- **I3 (Confusing).** "end" is a red text link that opens `window.prompt("Last day of service (YYYY-MM-DD)")`. Typing a date into a browser prompt is error-prone, and it ends a recurring charge (B3).
- **I4 (Confusing).** The NinjaOne suggestion offers "Update quantity to 0". With no device data in the seed, the amber row under Fabrikam says "NinjaOne reports 0 devices; this agreement says 30. Update quantity to 0". One click would stop billing 30 devices. See also the last section.
- **I5 (Polish).** At 390 px the table is cut off after Qty. The Type cell squeezes "Unused hours" into a tiny select. The New agreement form is fine stacked, but sits below the long table.
- **I6 (Confusing, tech view).** The tech sees what to check, plus a lot of money. Read-only works: no inputs, no "end", only "history". But the tech's view leads with unit prices, monthly amounts and the monthly recurring total for every client. What a tech needs (is this client on block hours, how many are included, is it all-inclusive, which work is not covered) is squeezed into the Type cell. The tech also has no page title (Billing navigation I4).

**Proposals:**

- **I1.** **A (Recommended).** `DataTable` (C2 A) with cell padding, money right-aligned with tabular figures (B1), Qty right-aligned in its own column, Dates per C9 ("1 Jan 2026 → ongoing"), and row actions in the last column. Trade-off: none.
- **I2-I3.**
  - **A (Recommended).** Read-only rows. Each row has "Edit" (for quantity with reason, block hours, rollover and cap, all-inclusive), opening a small panel under the row with "Save" / "Cancel" and a summary of the effect ("Monthly: $240.00 → $256.00 from the next run"). "End agreement" is in the row's "⋯" menu: an in-page confirmation with a date picker defaulting to today and the effect ("Last billed: December 2026, prorated to 14 Dec"). Trade-off: one more click per quantity change. The table becomes calm, and every billing-changing edit is explicit (B5).
  - **B.** Keep inline editing, but add `SaveStatus` ("Saved") to the auto-saving controls and replace the prompt with an inline date field. Trade-off: less work, and the table stays busy.
- **I4.** **A (Recommended).** Show the NinjaOne suggestion only when NinjaOne reports a positive count. A reported 0 shows "NinjaOne reports no devices for this client. Check the integration." with no update link. Trade-off: hides a legitimate drop to zero. Whether that should ever be suggested is a rule question (last section).
- **I5.** **A (Recommended).** Covered by C2 A and C7 A (sticky Client column, own scroll). The form moves into a header action, "New agreement" (B4). Trade-off: none.
- **I6.** Tech view:
  - **A (Recommended).** For users without billing write, show a "Coverage" view: Client · Agreement · Type · Included hours and rollover · All-inclusive · Dates, with no prices or totals. Trade-off: two column sets for one table. Hiding prices only in the UI is cosmetic while the API still returns them. That is a permission decision for the owner (last section).
  - **B.** Keep the same table for the tech, fixed per I1. Trade-off: no new view, and the tech keeps seeing all contract prices.

**Agreed (2026-12-14):** I1 A (DataTable, padding, B1 money, C9 dates, row actions last). I2-I3 A (read-only rows; 'Edit' panel with Save/Cancel and the effect shown; 'End agreement' with a date field and B3 confirm). I4 A (NinjaOne suggestion only for a positive device count; 0 shows 'NinjaOne reports no devices for this client. Check the integration.'). I5 A ('New agreement' header button). I6 owner decision: users without invoice:read get a Coverage view (client, agreement, type, included hours, rollover, all-inclusive, dates) and the API stops sending agreement unit price, monthly amount and the recurring total to them; product sell prices stay visible to techs (they sell parts and quote); auth change, its own plan with permission tests on the main model.

## Products (/billing/products)

**Used for:** the catalog of resold items (SKU, name, sell price, cost, taxable), used when recording a sale. Items are archived, never deleted. **A tech** sees the catalog read-only.

**Screens:**
- billing: [products-1280](../../../.triad/ui/review/billing/products-1280.png), [products-390](../../../.triad/ui/review/billing/products-390.png)
- tech: [products-1280 (tech)](../../../.triad/ui/review/billing-tech/products-1280.png), [products-390 (tech)](../../../.triad/ui/review/billing-tech/products-390.png)

**Checker:** clean at both widths, for both users. Only one product exists in the seed.

**Works well:**
- The intro answers the obvious worry: changing a price never changes past charges or invoices.
- Archive is reversible ("Restore") and keeps history. Taxable defaults to on.
- Short, single-row add form on desktop.

**Issues:**

- **I1 (Confusing).** Cost runs into Tax: "$720.00taxable". Cost is right-aligned and Tax is left-aligned with no padding between them (B1, C2).
- **I2 (Polish).** Archived products are struck through, which reads as deleted. "Archive" is a full outlined button in every row, the heaviest thing in the table.
- **I3 (Polish).** Tax shows the lowercase word "taxable" or nothing. Margin, the obvious reason to store cost, is not shown.
- **I4 (Confusing, tech view).** The tech sees an empty Cost column. The Cost header is shown, but the values are blank (cost is withheld from the tech), so the column looks broken.
- **I5 (Polish).** At 390 px SKU and Name wrap ("LAP- / 14", "Laptop / 14in / (business)"), and the money columns touch ("$899.00$720.00taxable").

**Proposals:**

- **I1, I3, I5.** **A (Recommended).** `DataTable` (C2 A): Price, Cost and Margin (a percentage, `fmtPercent`) right-aligned with tabular figures. Tax as a small "Taxable" neutral badge or a ✓ with text. Sticky Name column on phones. Trade-off: Margin is a new column. If the owner does not want it, drop it.
- **I2.** **A (Recommended).** Hide archived products behind a "Show archived" filter (C3). When shown, they are grey with an "Archived" badge (B2), not struck through. "Archive" / "Restore" become row text actions with an Undo toast (B3, reversible). Trade-off: archived items are one click away.
- **I4.** **A (Recommended).** Hide the Cost (and Margin) columns entirely for users who cannot see cost. Trade-off: none.
- Add form: "Add product" as a header action opening the form (B4), money inputs per B5.

**Agreed (2026-12-14):** I1, I3, I5 A (DataTable; Price, Cost and a new Margin % column right-aligned; 'Taxable' badge; sticky Name column on phones). I2 A ('Show archived' filter; archived grey with badge; Archive/Restore as text actions with an Undo toast). I4 A (Cost and Margin hidden for users who cannot see cost).

## Rates (/billing/rates)

**Used for:** the hourly rate for each work type, whether its labor is taxable, and whether block-hours agreements cover it. **A tech** sees the rates read-only.

**Screens:**
- billing: [rates-1280](../../../.triad/ui/review/billing/rates-1280.png), [rates-390](../../../.triad/ui/review/billing/rates-390.png)
- tech: [rates-1280 (tech)](../../../.triad/ui/review/billing-tech/rates-1280.png), [rates-390 (tech)](../../../.triad/ui/review/billing-tech/rates-390.png)

**Checker:** clean at both widths, for both users.

**Works well:**
- The intro states the key safety rule in bold: "A work type with no rate is never billed at $0", so its time stays unbilled and the run warns.
- An invalid rate shows an error under the field, linked with `aria-invalid` and `aria-describedby`. It is the best-built field in billing.
- The page is short and complete, with a note on tax and rounding.

**Issues:**

- **I1 (Confusing).** Saves happen silently. A rate saves when the field loses focus, and the two checkboxes save when ticked. There is no "Saved", no "Could not save" next to the row (only one shared error at the top), and no undo. A changed rate affects every future invoice (C6 A, B5).
- **I2 (Confusing).** "Not covered by blocks" is a negative checkbox. Ticked means *not* covered, so the user reads a double negative to know whether block hours apply.
- **I3 (Polish).** The rate input is about 480 px wide for a six-character amount and left-aligned. The "($)" sits in the column header instead of the field (B5).
- **I4 (Confusing, tech view).** The tech's fields look editable. The rate inputs are disabled, but at 1280 px they look the same as the billing user's (white, bordered). Only the greyed checkboxes hint that nothing can change. A tech who clicks a rate and types gets no response and no reason (C6: disabled controls say why).
- **I5 (Polish).** At 390 px the headers wrap onto three lines ("NOT / COVERED BY / BLOCKS"), though everything fits.

**Proposals:**

- **I1.** **A (Recommended).** Keep save-on-blur, and add `SaveStatus` per row ("Saved" / "Could not save"), plus an Undo toast for a changed rate ("Remote rate changed $150.00 → $160.00 · Undo"). Trade-off: none.
- **I2.** **A (Recommended).** Turn the column positive: "Covered by block hours" (ticked = covered). Trade-off: the stored flag is inverted in the UI only, which is how it is today anyway.
- **I3, I5.** **A (Recommended).** Narrow money inputs, right-aligned with a "$" prefix and "/ h" suffix (B5). Short headers ("Rate", "Taxable", "Block hours"), with the long meaning in the intro or a tooltip. Trade-off: none.
- **I4.**
  - **A (Recommended).** For read-only users, show the rate as text ("$150.00 / h") and the flags as "Yes / No", not disabled controls. Add a subtitle: "Read only. Ask billing to change rates." Trade-off: a second rendering for read-only users, as with Agreements I6.
  - **B.** Keep disabled inputs, but style them clearly disabled (grey fill). Trade-off: less work, and still looks like a form.

**Agreed (2026-12-14):** I1 A (save on blur with per-row SaveStatus and an Undo toast naming old and new rate). I2 A (positive 'Covered by block hours'). I3, I5 A (narrow '$ … / h' inputs, short headers). I4 A (read-only users see text and Yes/No with 'Read only. Ask billing to change rates.').

## Billing reports (/billing/reports)

**Used for:** revenue by client and month, unbilled work, recurring revenue (contracted vs invoiced), and a CSV export for the accountant. Every download is audited.

**Screens:**
- [reports-1280](../../../.triad/ui/review/billing/reports-1280.png)
- [reports-390](../../../.triad/ui/review/billing/reports-390.png)

**Checker:** clean at both widths. Seed data starts in November 2026, so most months are $0.00.

**Works well:**
- The best money tables in billing: all figures right-aligned with tabular figures, bold totals rows, and a short note on what each table includes ("Excludes tax from the kind columns; Total includes it").
- Each card has its own "Download CSV" in the card header, and the export card explains its columns.
- The bar list is readable without a chart library, with the amounts beside the bars.

**Issues:**

- **I1 (Confusing).** One long page with four unrelated reports. 1,794 px on desktop and 2,414 px on a phone. The export for the accountant, the likely monthly task, is at the very bottom. There is no in-page navigation.
- **I2 (Polish).** Zeros dominate. Revenue by month lists twelve months, eleven of them "$0.00", with one bar. The Revenue table is mostly "$0.00" across Time, Products, Projects and Other. The signal is lost (B1 on zeros).
- **I3 (Confusing).** Date ranges are blank with hidden defaults. From and To show "mm/dd/yyyy" placeholders, and the actual range appears only in the small grey note ("2026-01-01 to 2026-12-14"). Revenue and the export have separate ranges, so a user can download a different period from the one on screen.
- **I4 (Broken).** At 390 px the numbers collide: "1$0.00" (Invoices 1, Time $0.00), "5.00$750.00", "$0.00$7…". The right-hand columns are cut off with no scroll cue.
- **I5 (Polish).** Labels and dates. Months show as "2026-01". "Hours" is decimal (allowed by C9 in billing columns labelled hours). The Unbilled empty row spans 6 of 7 columns. Card titles are the only headings, so a screen reader sees no structure between reports.

**Proposals:**

- **I1.**
  - **A (Recommended).** Split into four sub-tabs or anchors at the top ("Revenue · Unbilled · Recurring · Export"), with the selection in the URL. Each report gets a `PageHeader`-style title with its "Download CSV" as the action. Trade-off: one more click to see all reports.
  - **B.** Keep one page, add an anchor bar, and move Export to the top. Trade-off: still long on phones.
- **I2.** **A (Recommended).** Hide kind columns that are zero for every client in the range, behind a "Show all columns" toggle. Show months with no revenue as a thin grey row ("No invoices") rather than "$0.00". Trade-off: column positions change with the range.
- **I3.** **A (Recommended).** Preset ranges as a select ("This month", "Last month", "This quarter", "Last 12 months", "Custom…") with the dates shown, one shared range for the whole page, and the CSV links using the range on screen. Trade-off: none.
- **I4-I5.** **A (Recommended).** `DataTable` with a sticky Client or Month column (C2 A). Months as "Jan 2026" (B6). Fix the empty row span, and use real `h2` headings per report. Trade-off: none.

**Agreed (2026-12-14):** I1 A (sub-tabs Revenue · Unbilled · Recurring · Export in the URL, each with its own Download CSV). I2 A (all-zero columns behind 'Show all columns'; empty months as a thin 'No invoices' row). I3 A (one shared preset range used by the CSVs too). I4-I5 A (DataTable, sticky first column, 'Jan 2026', h2 per report).

---

## Out of scope: needs a separate decision

Calculation, rule and permission questions seen during the review. None are judged here. They are listed with the page and the value seen so the owner can decide whether each needs its own task.

1. **Agreements: NinjaOne suggests a zero quantity.** Fabrikam Engineering "Endpoint Management" is billed for 30 devices. The suggestion row reads "NinjaOne reports 0 devices; this agreement says 30. Update quantity to 0". Should a zero or missing device count ever be offered as a billing change? (Agreements I4 proposes hiding it in the UI. The rule itself is the owner's.)
2. **Invoice detail: two tax models on one screen.** Draft invoice #6: existing lines have a free "Tax %" field per line ("0 %"). The "Add a line" form has a "Taxable" checkbox that uses the client's rate. Credit memos use the checkbox model too. Which model is intended for manual edits?
3. **Tech access to prices.** A tech (`billing:read` without `invoice:read`) can read every agreement's unit price, monthly amount and the monthly recurring total ($2,884.00), and every product's sell price. Cost is already withheld. Whether techs should see sell prices is a permission decision. Hiding columns in the UI alone would not change what the API returns.
4. **Unbilled vs the December run (probably fine, please confirm).** Billing reports "Unbilled work" shows Fabrikam Engineering 5.00 h / $750.00 unbilled up to 2026-12-14. A December draft for Fabrikam (draft #5, $2,113.00) already exists in the run started earlier. The run footnote says time logged after a run starts is excluded, which would explain it.
5. **Recurring revenue uses today's quantities for past months.** "Contracted" shows $1,884.00 for every month January-October 2026 against $0.00 invoiced. That is the stated rule ("applies today's quantity and price to every month"), but read as a chart it suggests ten months of missed billing. Is that the intended reading?
6. **Procurement is not in this group.** README lists procurement (orders and vendors, inventory, markup rules) under phase 21. The 21-01 capture groups do not include those pages, so they are not reviewed here. They need a home: a follow-up capture in this phase, or phase 23.

**Owner decisions (2026-12-14):**
1. NinjaOne zero count: settled by Agreements I4 A (only positive counts are offered).
2. Tax model: manual line edits use the Taxable checkbox at the client's rate, as new lines and credit memos do; the rate shows read-only. Billing logic, its own plan on the main model.
3. Tech access to prices: agreement prices and the recurring total are withheld from users without invoice:read in the API; product sell prices stay visible (see Agreements Agreed I6).
4. and 5. Unbilled vs the December run, and Contracted for Jan-Oct: Claude checks these against the seed and the report rules before the build plans; any real issue comes back to the owner.
6. Procurement: reviewed in phase 22 (clients and sales).
