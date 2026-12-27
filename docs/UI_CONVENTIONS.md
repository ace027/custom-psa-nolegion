# UI conventions

Agreed with Dyllan page by page in December 2026, and used across the staff app and the client portal.
Follow these on new pages. Shared parts are in `frontend/src/ui.tsx` and `frontend/src/components/`; colours
and themes are in [DESIGN.md](DESIGN.md).

## Cross-page conventions

- **C1. Page header**: One shared page header (title, optional subtitle, single primary action on the right; full width under the title on phones; back links above the title).
- **C2. Tables**: One shared table with its own horizontal scroll and a sticky first column, sentence-case headers with sort icons, right-aligned numbers with tabular figures, one-line truncation, row actions in the last column (⋯ menu for three or more).
- **C3. Filters**: Filter row (search, up to four selects, Reset when changed) with values in the URL; on phones a search box plus a 'Filters (n)' button.
- **C4. Empty, loading and error states**: Skeleton placeholders while loading (never 'No …' before data), one empty pattern (a line plus the action that fills it), ErrorMsg plus 'Try again'.
- **C5. Buttons and destructive actions**: One filled primary per view; destructive actions confirm in the page naming the item, or offer an Undo toast where the server allows it.
- **C6. Forms**: Labels above, required marked, per-field errors after the first submit, 'Saved' / 'Could not save' on auto-saving fields, disabled controls say what enables them.
- **C7. Phone layout (390 px)**: One-row phone header (title, search icon, ⋯ menu with Bookmark and Sign out), stacked full-width buttons, 44 px targets; tables scroll with a sticky first column, and Tickets, ticket time and timesheet entries become cards on phones.
- **C8. Status colours and badges**: One StatusBadge with neutral / info / warning / danger tones, the same sentence-case word everywhere, flags beside the value, never replacing it.
- **C9. Dates, times and durations**: One app-wide format: 'Sat 12 Dec 2026', 'Sat 12 Dec, 14:30' (24-hour, no seconds), relative times in lists with the full date on hover; durations '1h 05m', decimal hours only in billing columns labelled 'hours'.

## Billing conventions

- **B1. Money display**: One format: '$1,234.56'; true minus, 'Credit' where a credit; '$0.00' grey for real zero, '—' only where no value applies; right-aligned tabular figures; Total row on summed tables; dashboard tiles may round with exact value on hover.
- **B2. Invoice, run, payment and email statuses**: One StatusBadge map, sentence case; invoices show one combined badge Draft/Unpaid/Partly paid/Paid/Written off/Void plus an 'Overdue n d' danger flag; runs Draft/Reviewed/Finalized/Cancelled; emails Pending review/Sent/Dismissed/Expired; void rows grey, not struck through.
- **B3. Irreversible and destructive finance actions**: Three tiers in the page, no browser popups: client-facing or permanent actions get a ConfirmInline panel with count, client, amount and reason where needed; reversible removals confirm inline; small edits get an Undo toast.
- **B4. Create forms on billing pages**: Primary header button opens the create form in a panel, full screen on phones; ?new=1 with org/invoice keeps working.
- **B5. Money inputs and edits that change billing**: Narrow right-aligned '$' money inputs, errors under the field, billing-changing edits never silent: SaveStatus and Undo for single controls, Edit → Save/Cancel with the effect shown for multi-field edits.
- **B6. Billing periods and dates in tables**: C9 formats; periods 'Dec 2026' in tables, 'December 2026 run' in titles.

## Clients and sales conventions

- **S1. Section tabs**: Page name is the PageHeader title with its primary action; section name only in the breadcrumb; one tab row, each tab its own URL; phones get a full-width select; Procurement gains /procurement/vendors.
- **S2. Percent inputs**: PercentInput beside MoneyInput: narrow, right-aligned, '%' suffix, no unit in the label, trailing zeros dropped, errors under the field; read-only shows '15 %'.
- **S3. Stored codes shown to users**: One label map per code list next to WARRANTY_LABEL/PO_STATUS_LABEL in api.ts, sentence case, used in selects, tables, badges and CSV headers.

## Projects, reports and admin conventions

- **A1. Settings lists and forms**: Rows with one ⋯ menu, inline rename, archive with Undo, 'Show archived (n)', inline '+ Add'; one always-visible Save + SaveStatus; switches save on change, client-reaching ones confirm.
- **A2. Report pages**: PageHeader with menu name, period subtitle, Download CSV action; period presets with dates in the URL; DataTable with sticky first column; '95.0 %' with muted n; '—' vs grey $0.00; 'Updating…' on change; Billing reports moves onto it.

## Client portal conventions

- **P1. Downloads**: One download pattern: PDF and statement as header buttons, CSV in ⋯, all through the helper with Preparing… and Try again.
