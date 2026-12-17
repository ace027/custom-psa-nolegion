# Phase 22 review: clients and sales

These are the pages for the people a client deals with before and around the service desk. The owner or an account manager keeps the client record (details, sites, contacts, portal access), works leads into opportunities, watches the forecast and renewals, and prices quotes from site surveys. Whoever buys hardware raises purchase orders, receives stock, delivers it to clients and sets the markup. **A tech** opens the client page every day (contacts, sites, devices and warranty), schedules site surveys and can add opportunities.

**How captured (2026-12-16).**
- `UI_REVIEW_GROUP=clients-sales` captured every page signed in as the demo admin (Ada, `admin@example.com`), so every page in the group is visible.
- `UI_REVIEW_GROUP=clients-sales-tech` captured the four pages a tech uses (Terry Tech, `tech@example.com`): Clients, the client page, CRM renewals and Quotes.
- Every page is at 1280 px and 390 px, on seeded demo data (see [README](README.md) for the command). The capture never clicks anything that sends, accepts, approves, receives stock, orders or changes data.
- Screenshots live in `.triad/ui/review/clients-sales/` and `.triad/ui/review/clients-sales-tech/` (not committed).

**Reading the screenshots.**
- Captures are full-page. The sticky header and the phone bottom bar are drawn where they sit in the first screen, so on long pages the bottom bar covers content halfway down. That comes from the screenshot method.
- **Seed gaps.** The seed has no leads, opportunities, renewals, surveys, quotes, purchase orders, inventory or markup rules. Most sales and procurement pages therefore show only their empty state, and their tables and row actions are judged from the code.
- **Not captured.** Opportunity detail, quote detail, survey and purchase order detail have no seed record to open (22-01 dropped them). The Vendors sub-tab on Procurement is not in the URL, so the capture never shows it. These pages are not reviewed here. See the last section.
- `organization-detail-1280 (tech)` caught the Opportunities, Projects and Devices cards while they were still loading. They show a title and nothing else (Client page I6).

Proposals refer to the agreed cross-page conventions **C1-C9**, the billing conventions **B1-B6** (they also cover money anywhere in the app), and three new proposals **S1-S3** in the [README](README.md). S1-S3 are agreed first. The kit already exists in `frontend/src/components/` (`PageHeader`, `DataTable`, `FilterBar`, `useUrlState`, `Skeleton`/`EmptyState`/`ErrorState`, `ConfirmInline`, `Toast`, `SaveStatus`, `StatusBadge`, `Money`, `MoneyInput`, `Panel`) with `frontend/src/format.ts`. **No page in this group uses any of it yet.** Most proposals below mean "move this page onto the kit", plus the few page-specific decisions.

Severity:
- **Broken:** does not work, loses data, or a reader is likely to misread a value.
- **Confusing:** works, but users misread it or slow down.
- **Polish:** looks or reads worse than it should.

**Checker:** clean on all twelve pages at both widths, for both users: no console errors or warnings, no page errors, no failed requests, no page overflow and no unnamed controls. The overflow reported below happens *inside* cards and tables, which the checker does not measure.

---

## Sales and procurement navigation (Sales tabs, Procurement tabs)

**Used for:** moving between Pipeline, Leads, Forecast and Renewals (Sales), and between Orders and vendors, Inventory and Markup rules (Procurement).

**Screens:**
- [crm-pipeline-1280](../../../.triad/ui/review/clients-sales/crm-pipeline-1280.png), [crm-leads-390](../../../.triad/ui/review/clients-sales/crm-leads-390.png)
- [procurement-1280](../../../.triad/ui/review/clients-sales/procurement-1280.png), [procurement-390](../../../.triad/ui/review/clients-sales/procurement-390.png)

**Works well:**
- Short, clear tab sets: four Sales tabs and three Procurement tabs, each a real link with its own URL. Back and bookmarks work.
- The breadcrumb names the page ("Clients & sales › Pipeline", "Finance › Inventory"), and so does the phone header.

**Issues:**

- **I1 (Confusing).** The page title is the section, not the page. `Sales.tsx` renders one `h1` "Sales" above the tabs, and `ProcurementNav` renders "Procurement". The breadcrumb says "Pipeline" while the title says "Sales". No page has a subtitle or a primary action in the header (C1): "Add lead" and "New purchase order" sit in the filter row.
- **I2 (Confusing).** Procurement has two tab levels. Under "Orders and vendors" sits a second row of pill buttons, "Purchase orders | Vendors", in a different style. The pill choice is page memory only, so Vendors has no URL, cannot be bookmarked and is lost on Back.
- **I3 (Polish).** At 390 px the Procurement tabs wrap onto two lines ("Orders and / vendors", "Markup / rules"). The Sales tabs fit.
- **I4 (Confusing).** Procurement sits under "Finance" in the breadcrumb and Warranty under "Reports", while the phase groups them with clients and sales. The breadcrumb is right for where they live in the navigation. Whether they should move is a navigation question for phase 23, not this page.

**Proposals:**

- **I1-I3.**
  - **A (Recommended).** Apply S1 (section tabs, as agreed for billing): each page's own name is the `PageHeader` title ("Pipeline", "Leads", "Inventory") with its primary action on the right; the section name lives only in the breadcrumb. On phones the tab row becomes one full-width select ("Sales: Leads ▾"). Procurement gets one flat row of four tabs: **Purchase orders · Vendors · Inventory · Markup rules**, each with its own URL (`/procurement/vendors` is new). Trade-off: one new route.
  - **B.** Keep "Sales" / "Procurement" as the `h1` and add the page name as a subtitle; keep the pill sub-tabs but put the choice in the URL (`?tab=vendors`). Trade-off: less change, and the title still never matches the page.
- **I4.** **A (Recommended).** No change here. Raise it in phase 23 with the rest of the navigation. Trade-off: none.

**Agreed (2026-12-16):** I1-I3 A (S1; Procurement tabs Purchase orders · Vendors · Inventory · Markup rules). I4 A (menu placement of Procurement and Warranty goes to phase 23).

## Clients (/organizations)

**Used for:** finding a client and opening its page; adding a client by name. Every staff role uses it, a tech mostly through the rail ("Clients").

**Screens:**
- admin: [organizations-1280](../../../.triad/ui/review/clients-sales/organizations-1280.png), [organizations-390](../../../.triad/ui/review/clients-sales/organizations-390.png)
- tech: [organizations-1280 (tech)](../../../.triad/ui/review/clients-sales-tech/organizations-1280.png), [organizations-390 (tech)](../../../.triad/ui/review/clients-sales-tech/organizations-390.png)

**Works well:**
- The page is called "Clients", as agreed in phase 20 (Service desk I5).
- Search filters as you type. Archived clients are hidden unless "Show archived" is ticked.
- Large, easy tap targets on a phone (one name per row).

**Issues:**

- **I1 (Confusing).** The list carries only names. There is no status column, no primary contact and nothing that tells clients apart, so a dozen clients reads as a wall of links. Status shows only as small trailing text, and in three styles: "inactive" (grey text), "prospect" (violet pill), "archived" (grey text) (C8).
- **I2 (Confusing).** "New client" is an always-open field above the list, with the same weight as Search. The tech sees it too (techs hold `org:write`). On a phone, the two stacked forms push the list 160 px down (C1, B4).
- **I3 (Polish).** Search and "Show archived" live only in page memory, so opening a client and pressing Back clears them (C3). There is no loading state: the list is simply empty until data arrives (C4).
- **I4 (Polish).** "Add" creates a client from a name alone, with no confirmation or toast. A mistyped name becomes a real client record.

**Proposals:**

- **I1.**
  - **A (Recommended).** `DataTable` (C2 A) with Name (link) · Status (`StatusBadge`: Active → neutral, Prospect → info, Inactive → neutral, Archived → neutral) · Primary contact · Sites. Status and contact come from data the client page already loads, so the build plan checks whether the list API returns them. Trade-off: may need the list API to include the primary contact.
  - **B.** Keep the plain list, with one `StatusBadge` after the name. Trade-off: smallest change, and the list still says little.
- **I2, I4.** **A (Recommended).** "New client" becomes the `PageHeader` action (C1 A). It opens a small panel (name, status defaulting to Active) (B4 pattern). After saving, it goes straight to the new client page with a toast "Client created". Trade-off: one click before typing.
- **I3.** **A (Recommended).** `FilterBar` with search and an "Archived" toggle in the URL (C3 A), and `Skeleton` rows while loading (C4 A). Trade-off: none.

**Agreed (2026-12-16):** I1 A (DataTable: Name, Status badge, Primary contact, Sites; the build checks the list API provides them). I2, I4 A ('New client' header action, panel with name and status, then the new client page with a toast). I3 A (FilterBar with search and Archived in the URL, Skeleton).

## Client page (/organizations/:id)

**Used for:** everything about one client: details and Entra tenant, billing settings and balance, opportunities, hardware, projects, devices and warranty, sites and contacts (with portal access). The tech opens it daily for contacts, sites and devices.

**Screens:**
- admin: [organization-detail-1280](../../../.triad/ui/review/clients-sales/organization-detail-1280.png) (2,264 px tall), [organization-detail-390](../../../.triad/ui/review/clients-sales/organization-detail-390.png) (3,250 px tall)
- tech: [organization-detail-1280 (tech)](../../../.triad/ui/review/clients-sales-tech/organization-detail-1280.png), [organization-detail-390 (tech)](../../../.triad/ui/review/clients-sales-tech/organization-detail-390.png)

**Works well:**
- Cards are trimmed by permission: the tech sees no Billing or Hardware card, and the Entra tenant field explains "Only an admin can change it."
- Devices and warranty is the best part of the page: warranty badges in colour plus text ("Expires within 30 days", "Expired", "Unknown"), a "Correct date" form that asks for a reason, and "corrected" / "sources disagree" flags.
- Empty cards say what would appear ("No opportunities for this client.", "No hardware delivered or reserved for this client.").
- The Billing card leads with the balance and the overdue state ("$2,605.88 outstanding (1 overdue, oldest 25 days)").

**Issues:**

- **I1 (Confusing).** One very long page with no order of use. Eight cards stack in a fixed order: Details (an always-open edit form), Billing, Opportunities, Hardware, Projects, Devices, Sites, Contacts. What a tech comes for (contacts, phone numbers, devices) is at the bottom, 1,900 px down on desktop and 2,700 px down on a phone. There is no header summary (status, primary contact, phone) and no back link (C1).
- **I2 (Broken, at 390 px).** Contact actions run off the card. Each contact row puts up to seven buttons ("Make primary", "Give portal access", "Remove portal access", "See all company tickets", "Show devices", "Unlink Microsoft", "Archive") beside the name. On a phone "Archive" is cut off at the card edge and the name and email wrap into a narrow column. The device table cuts off after Serial, so the Warranty column, the point of the card, is off screen, with "computerEliteDesk" running together (C2, C7).
- **I3 (Confusing).** Changes save in four different ways (C6, B5):
  - Details is a form with "Save";
  - Billing terms and tax show "Save" only after a change;
  - Billing hourly rate overrides save silently on blur;
  - "Do not send payment reminders" and "Charge late fees" save silently on tick.

  The last two change what a client is billed or sent, with no "Saved" and no undo.
- **I4 (Confusing).** Archive acts at once. "Archive" (client) sits next to "Save" in danger style and archives on the first click. Site and contact "Archive", "Remove portal access" and "Unlink Microsoft" also act on one click, with no confirmation or undo (C5, B3). The tech sees the client Archive button too.
- **I5 (Polish).** Labels and values:
  - Contact roles are coloured bold words ("primary", "billing", "Microsoft linked", "portal (all company tickets)");
  - the Status select reads "active / inactive / prospect";
  - device types are lowercase codes ("computer", "network");
  - archived sites and contacts are struck through;
  - warranty dates are ISO ("2027-01-10").

  This breaks C8, C9 and S3.
- **I6 (Confusing).** Cards render nothing while loading. Billing returns nothing until its data arrives, so the page jumps. Opportunities, Projects and Devices show a bare title, as in the tech capture, where three cards look empty (C4).
- **I7 (Polish).** "Hourly rate overrides (blank = use the default rate)" is a bare table of 240 px inputs beside grey "default $225.00" text. At 390 px it wraps to "default / $225.00" in a column. The tax rate input is full width (B5, S2).

**Proposals:**

- **I1.**
  - **A (Recommended).** `PageHeader` (C1 A) with "← Clients" above, the client name as title, a subtitle "Active · Dana Contoso, Owner · Main Office, Springfield", and the primary action "New ticket". Below it, tabs in the URL: **Overview** (contacts, sites, devices summary, open tickets and projects) · **Devices** · **Billing** · **Sales** (opportunities, hardware) · **Settings** (details form, Entra tenant, archive). Tabs are trimmed by permission, so a tech sees Overview, Devices and Settings. Trade-off: a bigger rework, and every card moves.
  - **B.** Keep one page, reorder the cards by daily use (Contacts, Sites, Devices, Projects, Opportunities, Hardware, Billing, Details), and add an anchor bar under the header. Details becomes read-only text with an "Edit" button. Trade-off: less change, and the page is still 2,000+ px.
- **I2.**
  - **A (Recommended).** Each contact row shows name, title, email and phone, with role `StatusBadge`s (Primary, Billing, Portal) and **one "⋯" menu** for all the actions (C2 row actions). Devices use `DataTable` with a sticky Device column; on phones they become cards with name, model and the warranty badge (C7 A). Trade-off: actions are one tap further away.
  - **B.** Keep buttons but limit them to two visible ("Make primary", "Archive") plus "⋯". Trade-off: the row is still busy on desktop.
- **I3.** **A (Recommended).** Apply B5 A: toggles and rate overrides save on change with `SaveStatus` and an Undo toast naming the change ("Late fees turned on for Contoso Dental · Undo"). Terms and tax use Edit → Save / Cancel. Details moves to the Settings tab (I1 A) with one explicit "Save". Trade-off: none beyond B5.
- **I4.** **A (Recommended).** Apply C5 A and B3:
  - Archive client moves to the Settings tab, apart from Save, behind `ConfirmInline` ("Archive Contoso Dental? It disappears from lists and pickers. Tickets and invoices are kept.");
  - site and contact archive and portal changes get an Undo toast.

  Trade-off: none. Whether a tech should be able to archive a client is a permission question (last section).
- **I5.** **A (Recommended).** C8 `StatusBadge` for contact roles and client status; labels through S3 ("Computer", "Network device"); archived rows grey with an "Archived" badge, not struck through (as agreed for billing in B2); dates per C9/B6 ("10 Jan 2027"). Trade-off: none.
- **I6.** **A (Recommended).** Each card shows a `Skeleton` while loading, and its empty line after (C4 A). Trade-off: none.
- **I7.** **A (Recommended).** Rate overrides as a small `DataTable` (Work type · Default · Override), with B5 money inputs ("$ … / h", placeholder showing the default) and S2 for the tax rate. Trade-off: none.

**Agreed (2026-12-16):** I1 A (PageHeader with back link, name, status/primary contact/site subtitle, 'New ticket'; URL tabs Overview · Devices · Billing · Sales · Settings, trimmed by permission). I2 A (contact role badges and one ⋯ menu; devices DataTable with sticky Device column, cards on phones). I3 A (B5: toggles and rate overrides save with SaveStatus and an Undo toast; terms and tax Edit → Save/Cancel; Details one Save on Settings). I4 A (Archive client on Settings behind ConfirmInline; site/contact archive and portal changes with an Undo toast). I5-I7 A.

## Pipeline (/crm/pipeline)

**Used for:** seeing open opportunities by stage and moving them forward. Moving to a lost stage asks why.

**Screens:**
- [crm-pipeline-1280](../../../.triad/ui/review/clients-sales/crm-pipeline-1280.png), [crm-pipeline-390](../../../.triad/ui/review/clients-sales/crm-pipeline-390.png)

**Works well:**
- The "lost" move is done well: an in-page amber panel asks "Why was '…' lost?", focus moves to the reason field, and Cancel puts focus back on the stage select. It is close to C5 A already.
- Stage counts in the column titles ("Qualify (0)"), and inactive stages that still hold deals stay visible.
- Cards show what matters: client, monthly value, close date and owner.

**Issues:**

- **I1 (Confusing).** Six stages in a five-column grid. Qualify, Site survey, Proposal, Negotiation and Won fill the first row; **Lost sits alone on a second row**. Won and Lost are closed outcomes and take as much room as the working stages. The columns are `bg-slate-50` on a near-identical page background, so the board has no visible lanes.
- **I2 (Confusing).** Moving a deal means a full-width select inside every card. Choosing "Won" closes the deal at once, with no confirmation or undo, while "Lost" asks for a reason (C5).
- **I3 (Confusing).** No way to start here. The empty line says "Convert a lead or add one from a client page", and the page itself has no "New opportunity" action (C1, C4).
- **I4 (Polish).** Cards print `$1,500.00/mo` and `Close 2027-01-31` (B1, C9). At 390 px the board becomes one long column of six stacked stages.

**Proposals:**

- **I1.**
  - **A (Recommended).** The board shows only the open stages as visible lanes (white columns with a header showing count and total monthly). Won and Lost collapse into two summary chips at the right ("Won this month: 3 · Lost: 1"), each opening a filtered list. Columns scroll sideways on narrow screens rather than wrapping. Trade-off: closed deals are one click away.
  - **B.** Keep every stage as a column, use `grid-cols-6` at xl, and give lanes a visible background. Trade-off: a small fix, and Won and Lost keep their equal weight.
- **I2.** **A (Recommended).** Keep the select (it works with a keyboard and on phones), but make it a compact "Move to ▾" button. "Won" gets the same in-page panel as Lost ("Mark '…' as won? It counts in this month's forecast.") or an Undo toast (C5 A). Drag and drop is not proposed. Trade-off: one more click for a win.
- **I3.** **A (Recommended).** `PageHeader` action "New opportunity" opening a panel with a client picker, name and monthly value (the same fields as the client page form). The empty state keeps its line plus that button (C4 A). Trade-off: none.
- **I4.** **A (Recommended).** B1 money and C9 dates ("Close 31 Jan 2027"). On phones, a stage select at the top shows one lane at a time ("Stage: Proposal (3) ▾"). Trade-off: no overview on a phone; the Forecast tab gives that.

**Agreed (2026-12-16):** I1 A (open stages as visible lanes with count and monthly total; Won and Lost as summary chips opening filtered lists; lanes scroll sideways). I2 A (compact 'Move to ▾'; Won confirms in the page or gives Undo). I3 A ('New opportunity' header action and panel). I4 A (B1, C9; phones show one stage via a select).

## Leads (/crm/leads)

**Used for:** recording people who might become clients, tracking their status and converting a qualified lead into a prospect client, contact and opportunity in one step.

**Screens:**
- [crm-leads-1280](../../../.triad/ui/review/clients-sales/crm-leads-1280.png), [crm-leads-390](../../../.triad/ui/review/clients-sales/crm-leads-390.png)

**Works well:**
- The convert form says exactly what will be created ("Creates a prospect client 'Acme', a contact (…) and an opportunity"), and its button repeats the amount ("Convert lead ($1,500.00/mo)").
- Convert appears only on qualified leads, and converted leads link to their client.
- The table has a screen-reader caption, and the action column a hidden label.

**Issues:**

- **I1 (Confusing).** "Add lead" sits in the filter row as the filled primary button, next to Status and Search. It opens a form card between the filters and the list (C1, B4).
- **I2 (Confusing).** Status saves silently. Each row's Status is a select that saves on change with no "Saved" (C6). "Disqualified" takes no reason, unlike a lost opportunity.
- **I3 (Polish).** "No leads yet." shows also when a filter or search hides every lead. It offers no action (C4). Filters are not in the URL (C3).
- **I4 (Polish).** The convert form has "Monthly ($)" with the unit in the label, a free-text term, and validation errors in a red box under the form (B5, C6).

**Proposals:**

- **I1.** **A (Recommended).** "Add lead" is the `PageHeader` action (C1 A), opening the form in a panel (B4 pattern). The filter row is only Status and Search (C3 A). Trade-off: none.
- **I2.**
  - **A (Recommended).** Keep the inline select with `SaveStatus` (C6 A). Choosing "Disqualified" opens a small inline reason field, like Pipeline's lost panel. Trade-off: one more field when disqualifying.
  - **B.** Keep the inline select with `SaveStatus` only. Trade-off: no record of why a lead was dropped.
- **I3.** **A (Recommended).** Two empty states: "No leads yet." plus "Add lead" when nothing exists, and "No leads match these filters." plus "Reset filters" when filtered (C4 A). Trade-off: none.
- **I4.** **A (Recommended).** B5 money input ("$ … / month"), errors under the field (C6 A). Trade-off: none.

**Agreed (2026-12-16):** I1 A. I2 A (SaveStatus; Disqualified asks for a reason inline; if storing the reason needs a schema change, the build plan raises it first). I3 A. I4 A.

## Forecast (/crm/forecast)

**Used for:** expected new monthly revenue by close month, weighted by stage probability, plus what was won this month and this quarter.

**Screens:**
- [crm-forecast-1280](../../../.triad/ui/review/clients-sales/crm-forecast-1280.png), [crm-forecast-390](../../../.triad/ui/review/clients-sales/crm-forecast-390.png)

**Works well:**
- Money is right-aligned with tabular figures, and there is a bold Total row (B1 A already).
- The footnote is honest: "Estimates only. Weighted monthly is monthly times the stage probability; nothing here is billed."
- Close months already read "Dec 2026" (B6 A).

**Issues:**

- **I1 (Confusing).** With no open deals the page shows **16 rows of zeros** (Overdue, Dec 2026 … Nov 2027, Later, No date, Total, all "$0.00"). The empty line "No open opportunities to forecast." never shows, because the API always returns every bucket (B1 on zeros, C4).
- **I2 (Polish).** The summary is said twice. Two tiles ("$0.00 Won this month (monthly)") and a grey sentence under them ("Won this month: 0 deal(s), $0.00 contract value…") give the same facts. "deal(s)" reads as a template.
- **I3 (Polish).** At 390 px the Contract value column is cut off ("$0", "CONTR VA"), and month names wrap ("Dec / 2026") (C2, C7).

**Proposals:**

- **I1.**
  - **A (Recommended).** Show only buckets with at least one opportunity, plus Total. When none have any, show the empty state "No open opportunities to forecast." with a link to Pipeline (C4 A). Trade-off: months with no deals disappear from the table.
  - **B.** Keep all months, but show zero rows as a thin grey "—" row, as agreed for Billing reports (I2 A there). Trade-off: still 16 rows.
- **I2.** **A (Recommended).** Four `StatTile`s: Won this month (monthly), Won this quarter (monthly), Open pipeline (weighted monthly), Open deals. Counts and contract value go in each tile's second line ("3 deals · $54,000.00 contract"). Drop the sentence. Trade-off: none.
- **I3.** **A (Recommended).** `DataTable` with a sticky Close month column (C2 A). Trade-off: none.

**Agreed (2026-12-16):** I1 A (only buckets with opportunities plus Total; none shows the empty state with a Pipeline link). I2 A (four StatTiles, sentence dropped). I3 A.

## Renewals (/crm/renewals)

**Used for:** agreements nearing their end date, each with a renewal opportunity, so someone calls the client before the contract lapses. The Dashboard shows the same list.

**Screens:**
- admin: [crm-renewals-1280](../../../.triad/ui/review/clients-sales/crm-renewals-1280.png), [crm-renewals-390](../../../.triad/ui/review/clients-sales/crm-renewals-390.png)
- tech: [crm-renewals-1280 (tech)](../../../.triad/ui/review/clients-sales-tech/crm-renewals-1280.png), [crm-renewals-390 (tech)](../../../.triad/ui/review/clients-sales-tech/crm-renewals-390.png)

**Checker:** clean. The seed has no agreement ending soon, so both users see only the empty line, and the table is judged from the code.

**Works well:**
- The empty line explains when rows appear: "No renewals are due. Reminders appear before an agreement ends."
- Rows are sorted by end date, with "Days left" right-aligned, and each links to the client and to its renewal opportunity.
- The tech and admin views are the same, and the table itself shows no money (Client · Agreement · Ends · Days left · Opportunity).

**Issues:**

- **I1 (Confusing).** "Days left" is a bare number. "12", "0" and "-3" look the same; nothing marks an agreement that already ended or ends this week (C8).
- **I2 (Confusing).** Dismiss acts at once. It is a secondary button on every row that removes the reminder with no confirmation, no reason and no undo (C5).
- **I3 (Polish).** "Ends" is ISO ("2027-01-31"). "None" for a missing opportunity is light grey text. The table has no wrapper for phones (C2, C9).

**Proposals:**

- **I1.** **A (Recommended).** Replace "Days left" with "Ends in" ("in 12 days", "today", "ended 3 days ago") next to the date, with a `StatusBadge` flag: Ended → danger, ≤ 30 days → warning (C8 A). Trade-off: none.
- **I2.**
  - **A (Recommended).** Dismiss moves into a "⋯" menu (C2 row actions) and shows an Undo toast ("Renewal reminder for Contoso Dental dismissed · Undo") (C5 A). Trade-off: needs an undo endpoint or a soft dismiss, which the build plan checks.
  - **B.** `ConfirmInline` naming the agreement ("Dismiss the renewal for Contoso Dental, Endpoint Management? The renewal opportunity stays open."). Trade-off: one more click, but no server change.
- **I3.** **A (Recommended).** `DataTable` with a sticky Client column, and dates per C9/B6 ("31 Jan 2027"). Trade-off: none.

Renewal opportunities carry the agreement's monthly amount, so it reaches every CRM role. That is a permission question for the owner (last section, item 1).

**Agreed (2026-12-16):** I1 A ('Ends in' wording with Ended danger / ≤30 days warning badges). I2 A (Dismiss in a ⋯ menu with an Undo toast; if the server cannot undo a dismiss without a schema change, fall back to B: ConfirmInline naming client and agreement). I3 A.

## Quotes (/quotes)

**Used for:** scheduling site surveys, seeing which completed surveys still need pricing, and tracking quotes from draft through approval to accepted. Techs run the surveys and build quotes; an admin approves adjusted prices.

**Screens:**
- admin: [quotes-1280](../../../.triad/ui/review/clients-sales/quotes-1280.png), [quotes-390](../../../.triad/ui/review/clients-sales/quotes-390.png)
- tech: [quotes-1280 (tech)](../../../.triad/ui/review/clients-sales-tech/quotes-1280.png), [quotes-390 (tech)](../../../.triad/ui/review/clients-sales-tech/quotes-390.png)

**Works well:**
- The flow is explained where it matters: "No quotes yet. Schedule a survey, fill it in on site, then price it."
- An amber line counts quotes waiting for approval, and survey rows say what to do next ("price it", "view", "open").
- Scheduling for a new prospect creates the client in the same step.

**Issues:**

- **I1 (Confusing).** The page opens with a form. "Schedule a site survey" is an always-open card at the top, above both lists, for admin and tech alike. On a phone the form fills the first screen and the Quotes list starts at 690 px (C1, B4).
- **I2 (Broken).** Columns touch. "MONTHLY" is right-aligned and "VALID UNTIL" left-aligned with no gap, so the headers read "MONTHLY VALID UNTIL" and amounts will run into dates as they do on Agreements ("$144.002026-01-01") (B1). At 390 px the five headers squeeze into one line each ("VALID / UNTIL" wraps), with no room left for a client name.
- **I3 (Polish).** Words and labels:
  - status pills are lowercase codes with the underscore replaced ("needs approval", "sent (expired)") (C8);
  - row links read "price it" / "view" / "open" in lowercase;
  - the form says "Existing organization" and "New prospect…", where the app now says "Client" (Service desk I5);
  - the visit picker shows "mm/dd/yyyy, --:-- --" (C9).
- **I4 (Polish).** "Rate card" is a plain text link at the top right, in the place C1 reserves for the primary action.
- **I5 (Confusing, tech view).** The tech sees the same page, which is right (techs build quotes). The tech also sees each quote's monthly price and the approval queue count. That matches their role, so this is noted only (see the last section for prices in general).

**Proposals:**

- **I1, I4.**
  - **A (Recommended).** `PageHeader` with the title "Quotes", primary action **"Schedule survey"** (opens the form in a panel, B4 pattern), and "Rate card" as a secondary link button beside it. The page then starts with **Needs action** (surveys to price, quotes waiting for approval), then Quotes, then Surveys. Trade-off: one click before scheduling.
  - **B.** Keep the form, collapsed to a one-line "+ Schedule a site survey" bar. Trade-off: less change, and still no header action.
- **I2.** **A (Recommended).** `DataTable` for both lists (C2 A), with Monthly right-aligned per B1 and padded, and dates per C9/B6. Trade-off: none.
- **I3.** **A (Recommended).** One `StatusBadge` map for quotes: Draft → neutral · Needs approval → warning · Approved → info · Sent → info · Accepted → success · Declined → neutral · Cancelled → neutral, with an "Expired" flag beside it (C8 A, as B2 does for invoices). Sentence-case row actions ("Price it", "View"). "Client" wording, and C9 date pickers. Trade-off: none.

**Agreed (2026-12-16):** I1, I4 A ('Schedule survey' header action with a panel, 'Rate card' secondary; Needs action first, then Quotes, then Surveys). I2 A. I3 A (one quote StatusBadge map plus Expired flag, sentence-case actions, 'Client' wording, C9 pickers).

## Quote rate card (/quotes/rates)

**Used for:** the monthly base rates per user and per device type, the difficulty uplifts, and the default term and validity used to price new quotes. Only `quote:manage` (admin) can change it.

**Screens:**
- [quote-rates-1280](../../../.triad/ui/review/clients-sales/quote-rates-1280.png), [quote-rates-390](../../../.triad/ui/review/clients-sales/quote-rates-390.png)

**Works well:**
- It is the only page in the group with a back link above the title ("← Quotes"), as C1 A asks.
- The intro states the pricing rule and its safety net: uplifts add and never compound, a $0 rate means the line is not used, and changes affect new quotes only.
- One explicit "Save rate card", a "Saved." status after saving, and validation that names the field ("Per user: enter an amount like 12.00").
- Each uplift has its trigger written beside it.

**Issues:**

- **I1 (Confusing).** Five base-rate inputs are each about 200 px wide, left-aligned, with "($)" only in the legend. Uplifts show "(%)" in the legend and plain numbers in the field (B5, S2).
- **I2 (Polish).** "Added when MORE than half…" uses capitals for emphasis, where the intro already uses bold.
- **I3 (Confusing).** Read-only users see a disabled form. For anyone without `quote:manage` (the tech), the fieldsets are disabled inputs that look like a form. The note under them gives only the per-user rate ("Current per-user rate: $0.00"). This matches billing Rates I4 (C6: disabled controls say why).
- **I4 (Polish).** Errors appear one at a time in a box under the form, not under the field (C6).

**Proposals:**

- **I1, I4.** **A (Recommended).** B5 money inputs ("$ … / month") and S2 percent inputs ("… %"), narrow and right-aligned, with errors under each field (C6 A). Trade-off: none.
- **I2.** **A (Recommended).** "Added when **more** than half…" (bold, sentence case). Trade-off: none.
- **I3.** **A (Recommended).** As agreed for billing Rates I4: read-only users see the values as text ("$12.00 / user / month", "25 %") with the subtitle "Read only. Ask an admin to change the rate card." Trade-off: a second rendering for read-only users.

**Agreed (2026-12-16):** I1, I4 A. I2 A. I3 A (read-only users see values as text with 'Read only. Ask an admin to change the rate card.').

## Purchase orders and vendors (/procurement)

**Used for:** ordering hardware from vendors (for stock or for a named client), tracking orders by status, and keeping the vendor list.

**Screens:**
- [procurement-1280](../../../.triad/ui/review/clients-sales/procurement-1280.png), [procurement-390](../../../.triad/ui/review/clients-sales/procurement-390.png)

**Checker:** clean. No purchase orders or vendors are seeded. The order table, the new-order form and the Vendors tab are judged from the code.

**Works well:**
- Status labels are already words, not codes ("Partly received", "Ordered").
- The new-order form handles a real purchase: several lines, a product or free text, serialised and billable flags, tax "From product", and markup left blank to "use the markup rules".
- Validation names the line ("Line 2: a free-text line needs a unit cost.").

**Issues:**

- **I1 (Confusing).** Two tab levels (Sales and procurement navigation I2), and "New purchase order" sits in the filter row (C1, B4).
- **I2 (Confusing).** Every field in a line is labelled with its line number: "Line 1 product", "Line 1 unit cost ($)", "Line 1 markup (%)", and visible checkbox labels "Line 1 serialised", "Line 1 billable". The labels are there for screen readers, but they are shown, so each line block repeats "Line 1" eight times.
- **I3 (Polish).** The table:
  - "Total cost" is right-aligned without tabular figures;
  - Ordered and Expected are ISO dates;
  - unnumbered drafts read "Draft #12";
  - status is plain text (B1, C8, C9).
- **I4 (Polish).** Empty and loading states:
  - "No purchase orders yet." has no action;
  - "Loading…" is bare text;
  - when no vendor exists, the form only says "Add a vendor first (Vendors tab)" (C4).

**Proposals:**

- **I1.** **A (Recommended).** Covered by S1 and navigation I1 A: Purchase orders is its own tab, with "New purchase order" as the `PageHeader` action opening the form in a panel, full screen on phones (B4 pattern). Trade-off: none.
- **I2.**
  - **A (Recommended).** Lay out lines as a compact table: one row per line with column headers (Product · Description · Qty · Unit cost · Markup · Tax · Serialised · Billable), and visible labels only in the header. Each input keeps a hidden label "Line 2 unit cost". On phones each line becomes a small card with plain labels ("Unit cost") and a "Line 2" heading. Trade-off: a new layout for the line editor, which the PO detail page probably shares.
  - **B.** Keep the card per line, with a "Line 2" heading and plain visible labels; the line number moves into hidden label text. Trade-off: smaller change, still tall.
- **I3.** **A (Recommended).** `DataTable` (C2 A) with B1 money and C9/B6 dates. Status uses `StatusBadge`: Draft → neutral · Ordered → info · Partly received → warning · Received → success · Cancelled → neutral. Trade-off: none.
- **I4.** **A (Recommended).** C4 A: `Skeleton` while loading; "No purchase orders yet." plus "New purchase order". When no vendor exists, the empty state says "Add a vendor before ordering." with an "Add vendor" button. Trade-off: none.

**Agreed (2026-12-16):** I1 A. I2 A (compact line table with column headers and hidden per-line labels; a card per line on phones). I3 A. I4 A.

## Inventory (/procurement/inventory)

**Used for:** stock received from purchase orders, delivered to a client (optionally linked to or creating an asset), consumed internally, or taken back.

**Screens:**
- [inventory-1280](../../../.triad/ui/review/clients-sales/inventory-1280.png), [inventory-390](../../../.triad/ui/review/clients-sales/inventory-390.png)

**Checker:** clean. No stock is seeded. The table, the deliver panel and the confirmations are judged from the code.

**Works well:**
- **The best-built confirmations in the app so far.** "Consume" and "Undo delivery" open an in-page panel that names the item and its effect ("Take back Laptop from Contoso Dental? Its charge is voided."), with "Confirm undo" in danger style and "Keep as is". Escape cancels, and focus goes to the panel and back to the trigger. This is C5 A / B3 in practice.
- The deliver panel only asks what it needs (quantity only for unserialised stock), and "Choose a client first" explains the disabled asset picker (C6).
- The filter row is search plus two selects, as C3 asks.

**Issues:**

- **I1 (Confusing).** Row actions and money:
  - Deliver, Consume and Undo delivery are full outlined buttons in the last column, two per in-stock row (C2: text actions or "⋯");
  - Cost is right-aligned without tabular figures;
  - Qty is left-aligned (B1, C2).
- **I2 (Polish).** "No inventory matches. Receive a purchase order to add stock." shows even when no filter is set. "Loading…" is bare text (C4).
- **I3 (Polish).** The Client filter lists archived clients too; the deliver panel correctly hides them. Filters are not in the URL (C3).
- **I4 (Confusing).** The deliver panel opens as a card above the table, away from the row that opened it. On a long list, the user clicks "Deliver" at the bottom and nothing seems to happen.

**Proposals:**

- **I1.** **A (Recommended).** `DataTable` (C2 A) with Qty and Cost right-aligned with tabular figures (B1). Status as a `StatusBadge` (In stock → info · Delivered → success · Used internally → neutral). Row actions: "Deliver" as a text action plus "⋯" for Consume and Undo delivery. Trade-off: none.
- **I2-I3.** **A (Recommended).** C4 A states ("No stock yet. Receive a purchase order to add stock." vs "No items match these filters." plus Reset), the Client filter without archived clients, and filters in the URL (C3 A). Trade-off: none.
- **I4.**
  - **A (Recommended).** Open the deliver form, and the existing confirm panel, directly under the row it belongs to. On phones, open it full screen (the `Panel` part). Trade-off: none.
  - **B.** Keep the panel at the top, scroll to it and move focus there. Focus already moves, but nothing scrolls. Trade-off: the smallest fix.

**Agreed (2026-12-16):** I1 A. I2-I3 A. I4 A (deliver form and confirm open under their row; full screen on phones).

## Markup rules (/procurement/markup)

**Used for:** the percentage added to cost when a delivered item is billed. The order is line, then product rule, then category rule, then the default.

**Screens:**
- [markup-1280](../../../.triad/ui/review/clients-sales/markup-1280.png), [markup-390](../../../.triad/ui/review/clients-sales/markup-390.png)

**Checker:** clean. No rules are seeded, and the default is 0.00 % (see the last section).

**Works well:**
- The intro states the precedence in one sentence.
- Editing a rule is explicit (Edit → Save / Cancel), and an invalid percent shows under the field with `aria-invalid`, as C6 asks.
- "Delete" says what is kept ("Items already delivered keep their price").

**Issues:**

- **I1 (Confusing).** Delete uses `window.confirm`, and the default markup saves without feedback. Deleting a rule changes what every future delivery bills (B3: reversible with a record). The default markup "Save default" button appears only after a change; after saving it vanishes with no "Saved" (B5, C6).
- **I2 (Polish).** Percent inputs: "Default markup (%)" and "New rule markup (%)" put the unit in the label, and the default is shown as "0.00" (S2).
- **I3 (Polish).** Categories show as lowercase codes ("hardware") in the add form; the table capitalises them with CSS (S3).
- **I4 (Polish).** "No markup rules yet. Everything uses the default markup." sits between two cards, unboxed. With no rules, the page is Default, a grey line, then "Add a rule".

**Proposals:**

- **I1.** **A (Recommended).** B3 tier 2: Delete in the row's "⋯" with `ConfirmInline` ("Delete the 20 % rule for Hardware? New deliveries will use the default, 15 %. Items already delivered keep their price."). The default markup uses Edit → Save / Cancel with `SaveStatus` and the effect ("New deliveries: cost + 15 %"). Trade-off: none.
- **I2-I3.** **A (Recommended).** S2 percent inputs ("15 %") and S3 labels ("Hardware"). Trade-off: none.
- **I4.** **A (Recommended).** One "Rules" card holding both tables, with the empty line inside it, and "Add rule" as the card's action (C4 A, C1 A for the card). Trade-off: none.

**Agreed (2026-12-16):** I1 A. I2-I3 A. I4 A.

## Warranty (/warranty)

**Used for:** every client's devices by warranty state, with filters for client, expiry window and status, and a CSV download. Used to sell replacements and renewals.

**Screens:**
- [warranty-1280](../../../.triad/ui/review/clients-sales/warranty-1280.png), [warranty-390](../../../.triad/ui/review/clients-sales/warranty-390.png)

**Works well:**
- Warranty badges pair colour with text, from one shared `WarrantyBadge`, the same as on the client page.
- The summary line counts each state and says "Devices with no date are shown as unknown, never guessed."
- "Download CSV" in the card header uses the filters on screen.
- Rows are sorted by warranty end, soonest first.

**Issues:**

- **I1 (Broken, at 390 px).** The table is cut after Serial: Warranty ends and its badge, the point of the page, are off screen. "computer" runs into the model ("computerOptiPlex"), and clients wrap ("Contoso / Dental") (C2, C7).
- **I2 (Polish).** The page title sits outside the only card ("Warranty", then "Devices by warranty") (C1). Dates are ISO ("As of 2026-12-15", "2027-01-10") (C9). Types are codes ("computer", "network") (S3).
- **I3 (Polish).** Filters are not in the URL, so a filtered view cannot be shared or bookmarked (C3). "device(s)" reads as a template.

**Proposals:**

- **I1.**
  - **A (Recommended).** `DataTable` with a sticky Device column; on phones each row is a card (device, client, model, warranty date and badge), because this list is read on site (C7 A). Trade-off: a card layout for one more table.
  - **B.** Sticky Device column and sideways scroll only (C2 A). Trade-off: the badge still needs a scroll to see.
- **I2-I3.** **A (Recommended).** `PageHeader` "Warranty" with "Download CSV" as its action and the summary as the subtitle ("5 devices: 1 expired, 1 within 30 days…"). Drop the card title, put the filters in a `FilterBar` in the URL (C3 A), and apply C9 dates and S3 labels. Trade-off: none.

**Agreed (2026-12-16):** I1 A (sticky Device column; cards on phones). I2-I3 A.

---

## Out of scope: needs a separate decision

Permission, pricing and data questions seen during the review. None are judged here. They are listed with the page and the value seen, so the owner can decide whether each needs its own task.

1. **CRM shows agreement monthly amounts to every CRM role.** When an agreement nears its end, the worker opens a renewal opportunity with `monthly_cents` copied from the agreement (`backend/app/renewals.py`, `monthly_amount_cents(a)`). Opportunities are readable with `crm:read`, which every staff role holds (tech, billing, read-only). The amount appears as "$X/mo" on Pipeline cards, in the client page's Opportunities card, on opportunity detail, and in Forecast totals. The Renewals table itself shows no amount. Phase 21 withheld agreement prices from roles without `invoice:read` (Agreements Agreed I6). Should renewal opportunities hide or omit the amount for those roles, or is the opportunity's value a sales figure that anyone in CRM may see? The seed has no renewals, so no value was seen on screen; this is from the code.
2. **Quote rate card: every base rate is $0.00.** On `/quotes/rates`, Per user, Per workstation, Per server, Per network device and Per other device are all "0.00", with a Hardware uplift of 25 %. The page says "A rate of $0 means that line is not used", so a quote priced today would come to $0.00 a month. Is that only the demo seed, or does a real install need rates set before the first quote (for example, a setup check or a warning on the Quotes page)?
3. **Default markup is 0.00 %.** On `/procurement/markup` the default is "0.00" and no rules exist, so every delivered item would be billed at cost. Is 0 the intended default, or should a fresh install start with a typical markup, or warn until one is set?
4. **A tech can edit and archive a client.** Terry Tech (`org:write`) sees "Save" and "Archive" on Contoso Dental's Details card, and Archive acts on one click. The tech can also change the client's status and billing address. Client page I4 adds a confirmation. Whether techs should hold archive (or edit details at all) is a permission decision.
5. **Purchase order "Total cost" is summed in the browser.** The list adds quantity × unit cost per line (`PurchaseOrders.tsx`); it has no tax or freight. Confirm that "Total cost" should mean exactly that, or whether the API should provide the PO total. No orders are seeded, so no value was seen.
6. **Warranty "As of" date (probably fine, please confirm).** The capture on 2026-12-16 shows "As of 2026-12-15". If the server computes "today" in UTC rather than the company's time zone, warranty states can flip a day early or late around midnight.
7. **Pages not reviewed: opportunity detail, quote detail, survey, purchase order detail, and Vendors.** The seed has no opportunity, quote, survey or purchase order, and phase 22 does not change the seed. Vendors is a sub-tab with no URL, so the capture cannot reach it. Options: add a small sales and procurement seed and capture these in a follow-up plan, or review them from the code in phase 23. The quote and survey pages carry the pricing a client sees, so they matter most.

**Owner decisions (2026-12-16):**
1. Renewal opportunities: the server stops sending the copied agreement amount to roles without `invoice:read` (Pipeline, client page, opportunity detail and Forecast follow); ordinary sales opportunities keep their value. Auth change on the main model, with permission tests.
2. Quote rate card at $0: when every base rate is $0, Quotes and the pricing step show "Set your rate card before pricing quotes" with a link; the demo seed gets realistic rates.
3. Default markup 0 %: the Markup page and the deliver panel warn "Default markup is 0 %: items bill at cost" until it is changed; the demo seed gets a typical default.
4. Techs keep editing clients, contacts and sites; archiving a client needs an admin. Permission change on the main model, with permission tests.
5. Purchase order totals come from the API (same rule, quantity × unit cost), so the browser does no money maths.
6. Warranty "As of" checked by Claude: the report uses the business time zone (`billing.today`), so no change.
7. Unseen pages: add a small sales and procurement demo seed (an opportunity, a survey and quote, a vendor and a purchase order), capture opportunity detail, quote detail, survey, purchase order detail and Vendors, and review them with the owner before phase 22's build plans.

## Follow-up: pages seen after the demo seed (2026-12-16)

The demo seed now adds two leads, two open deals (Ruiz Logistics, converted from a lead, and Contoso Dental's second office), a completed survey with draft quote Q-1 ($1,800.00 a month), the vendor Northline Distribution and draft purchase order #1 (never ordered, so no charges). It also sets demo rate-card rates ($95 per user, $25 per workstation, $150 per server, $20 per network device, $10 other), a 15 % default markup and a 20 % hardware markup rule. Screenshots: `.triad/ui/review/clients-sales/{opportunity-detail,quote-detail,survey,po-detail,vendors}-{1280,390}.png`. No console errors, failed requests or overflow on any of them. The capture's full-page screenshot came out blank on the quote and survey pages (the pages render fine), so these are screenshots of the main area.

### Opportunity detail (/crm/opportunities/:id)
Header: deal name, "Qualify · 10%" badge, "New" (kind). Cards: Details (client, quote Q-1, agreement), Stage (a lone "Move to stage" select), Deal (name, owner, monthly, term, expected close, notes, contract value, Save).
- **O1.** The Stage card holds one select. Proposal A: drop the card and use the Pipeline's agreed "Move to ▾" in the header next to the stage badge, with the same Won confirm and Undo. B: keep the card.
- **O2.** The Deal form saves only on Save, with no sign that it saved. Proposal A: autosave with SaveStatus and Undo, as agreed for the client page (B5). B: keep Save and add SaveStatus.
- **O3.** Kind "New" reads as a status. Proposal: a label map (S3) badge "New business" / "Renewal".

**Agreed (2026-12-16):** O1 A: Move to ▾ in the header, Stage card dropped; O2 A: autosave with SaveStatus and Undo; O3 kind badge via the label map.

### Quote detail (/quotes/:id)
Cards: Monthly flat fee ($1,800.00, PDF link, opportunity), How the price is built (per-line rates, base, uplift checks), Adjust the price (new price + required reason), Next step (Approve for sending; Revise at today's rates; Cancel quote).
- **Q1.** The status shows as plain "draft". Proposal: the agreed quote status badges.
- **Q2.** Uplift checks that do not apply still print ("no uplift Hardware out of warranty: 2 of 14…", "+0% Legacy…"). Proposal A: list only uplifts that change the price, then one muted line "3 checks added nothing" that expands. B: keep every line.
- **Q3.** "Cancel quote" acts on one click next to "Revise". Proposal: Cancel behind ConfirmInline; Approve stays primary.

**Agreed (2026-12-16):** Q1 status badge; Q2 A: only uplifts that change the price, plus an expandable 'N checks added nothing' line; Q3 Cancel quote behind ConfirmInline.

### Site survey (/quotes/surveys/:id)
A completed survey still renders the full edit form, disabled: 14 device cards with selects, dates and "Remove" links, about 3,200 px tall at desktop width.
- **SV1.** Proposal A: a completed survey shows a read-only summary: the environment line (14 users, 1 site, notes), a device table (Type, Name, Make/model, Warranty ends, Status, Covered) grouped by type with counts, and apps. Phones get cards. The edit form only shows while the survey is open. B: keep the disabled form.
- **SV2.** While a survey is open, each device takes a 2-row card. Proposal A: one compact row per device on desktop (cards stay on phones, where surveys are done on site). B: keep cards everywhere.

**Agreed (2026-12-16):** SV1 A: read-only summary for completed surveys (cards on phones); SV2 A: compact row per device on desktop while open, cards on phones.

### Purchase order detail (/procurement/purchase-orders/:id)
Header: "Draft #1", Draft badge, Order, Cancel order. Details card; Lines table (description, received/ordered, unit cost, markup, flags, Remove).
- **P1. Bug:** Client shows "Client #1" instead of "Contoso Dental"; the detail response has no client name. Fix: return `organization_name` on the detail as the list does.
- **P2.** The lines table is misaligned at desktop (Unit cost runs into Markup) and clipped on phones. Already agreed: compact line table. Proposal adds: Markup shows the effective rate ("20 % hardware rule" / "15 % default") instead of "Rules"; flags become small badges.
- **P3.** "Cancel order" acts on one click; dates show as ISO (2026-12-22). Proposal: ConfirmInline on Cancel order; dates through the shared date format.

**Agreed (2026-12-16):** P1 fix (organization_name on the detail response); P2 compact table, effective markup rate, flag badges; P3 ConfirmInline on Cancel order, shared date format.

### Vendors (/procurement → Vendors)
Name, Account, Contact (email), Website, Edit, Archive. Already agreed: its own URL `/procurement/vendors`.
- **V1.** Proposal A: DataTable with Name, Account, Contact (email and phone in one cell), open-PO count; Edit and Archive in a ⋯ menu, Archive with Undo. B: keep the plain table, add ConfirmInline on Archive.

**Agreed (2026-12-16):** V1 A: DataTable with combined contact (email and phone) and open-PO count; Edit and Archive in a ⋯ menu, Archive with Undo; own URL /procurement/vendors.

