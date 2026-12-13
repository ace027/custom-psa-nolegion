# Phase 20 review: daily service desk

These are the pages a technician uses all day, at a desk or at a client site, often on a phone: the app shell, the dashboard, search, tickets, ticket detail, timesheet and expenses. A dispatcher or service manager uses them at a desk to plan and assign work (dispatch, on-call, the ticket list).

**How captured (2026-12-13).**
- `UI_REVIEW_GROUP=service-desk` captured the pages signed in as the demo tech (Terry Tech, `tech@example.com`).
- `UI_REVIEW_GROUP=service-desk-admin` captured the fuller admin navigation and dashboard (Ada Admin).
- Every page is at 1280 px and 390 px, on seeded demo data (see [README](README.md) for the command).
- Screenshots live in `.triad/ui/review/service-desk/` and `.triad/ui/review/service-desk-admin/` (not committed).

**Reading the screenshots.**
- Captures are full-page. The sticky header, the phone bottom bar and the desktop rail are drawn where they sit in the first screen. On long pages they appear halfway down, and the rail's white background stops at 900 px. That comes from the screenshot method.
- `ticket-detail-*.png` caught the page while it still said "Loading…". `ticket-detail-note-*.png` shows the loaded page and is the one to look at. The capture spec should wait for the ticket title (handoff note for the build plans).
- 12 Dec 2026 is a Saturday, so the dispatch board is all "off hours" and the timesheet entries sit on Saturday.

Proposals refer to the cross-page conventions **C1-C9** in the [README](README.md), which are agreed first. Severity:
- **Broken:** does not work or loses data.
- **Confusing:** works, but users misread it or slow down.
- **Polish:** looks or reads worse than it should.

---

## App shell (nav rail, header, bookmarks, timer bar, command palette, phone nav)

**Used for:** getting to any page (rail and bookmarks, "All pages", the "Go to" palette), seeing where you are (breadcrumb), the running timer, and signing out.

**Screens:**
- [shell-command-palette-1280](../../../.triad/ui/review/service-desk/shell-command-palette-1280.png)
- [shell-command-palette-390](../../../.triad/ui/review/service-desk/shell-command-palette-390.png)
- [shell-mobile-nav-390](../../../.triad/ui/review/service-desk/shell-mobile-nav-390.png)
- admin rail: [dashboard-1280 (admin)](../../../.triad/ui/review/service-desk-admin/dashboard-1280.png), [shell-command-palette-1280 (admin)](../../../.triad/ui/review/service-desk-admin/shell-command-palette-1280.png)
- the rail and header also appear in every page capture below.

**Checker:** command palette at both widths and for both users:
- 2 console errors ("useEffect must not return anything besides a function … returned a Promise");
- 2 page errors ("destroy is not a function");
- a warning that the error happened in `<Dialog>`.

The other shell captures are clean.

**Works well:**
- The rail is short and personal: Go to, the user's own bookmarks, All pages. The admin and the tech get different rails from the same nav list.
- Phone bottom bar: 6 targets, about 65 px wide and 64 px tall, the current page highlighted. Page content clears it (`pb-24`).
- All pages groups every page by section with a star to bookmark it, and Escape returns focus to the button that opened it.
- There is a "Skip to content" link, and the palette has full keyboard support with `aria-activedescendant`.

**Issues:**

- **I1 (Broken).** The command palette blanks the whole app. Pressing Ctrl K, "/", the rail's "Go to" or the header's "Go to (Ctrl K)" button leaves an empty grey screen at both widths. Cause, read from the code:
  - `CommandPalette.tsx` line 123 is `useEffect(() => …scrollIntoView?.(…), [at])`.
  - Current Chromium returns a Promise from `scrollIntoView`, so the effect returns a non-function and React crashes the dialog.
  - The palette sits outside the page `ErrorBoundary`, so the whole shell unmounts.
  - Unit tests run in jsdom, where `scrollIntoView` returns nothing, so they pass.

  This is the main way to jump to a ticket number, so it matters to everyone.
- **I2 (Confusing).** The phone header takes about 100 px and wraps. At 390 px:
  - "Go to (Ctrl K)" breaks over 2-3 lines in a tall box;
  - "Sign out" drops to its own row;
  - the bottom bar also has "Go to", so search appears twice;
  - "Ctrl K" means nothing on a phone.

  A tech on site loses an eighth of the screen on every page.
- **I3 (Confusing).** "Bookmark this page" on a detail page bookmarks the list instead. On a ticket (`/tickets/12`) the header shows "Service desk › Tickets" and a filled star. Pressing it adds or removes the *Tickets list*, not the ticket. The label never changes to show it is already bookmarked: it stays "Bookmark this page", and only the colour changes.
- **I4 (Confusing).** The All pages panel on a phone has no close control. It fills the screen above the bottom bar, with no "×" and no backdrop. It closes only by tapping "All pages" again, choosing a page, or Escape (no Escape on a phone). Rows are about 28 px tall and stars 24 px, under the 44 px minimum.
- **I5 (Polish).** Rail labels are 10 px and break mid-word. "Organizations" renders as "Organization / s" on the desktop rail in every capture. The 10 px labels are also below a comfortable reading size.
- **I6 (Polish).** The running timer scrolls away and announces every second.
  - The `TimerBar` sits at the top of the page content, not in the sticky header. Down a long ticket it is out of sight, though it exists "so it is never forgotten".
  - It is `role="status"` around a clock that changes every second, so screen readers may read it constantly.
  - Not captured: there is no running timer in the seed data.

**Proposals:**

- **I1.** Command palette crash:
  - **A (Recommended).** Fix the effect so it returns nothing (wrap the call in braces). Also wrap the palette in the existing `ErrorBoundary`, so a future palette error cannot blank the app. Add a browser test that opens the palette. The user sees the palette open again. Trade-off: none worth naming. Small fix, plus one e2e test.
  - **B.** Only the effect fix. Trade-off: the next palette bug would blank the app again.
- **I2.** Phone header:
  - **A (Recommended).** Apply C7 A: one header row with the page title, a search icon and a "⋯" menu holding "Bookmark this page" and "Sign out". Remove the header search box on phones, since the bottom bar has "Go to". The user gets about 50 px back, and no wrapping. Trade-off: Sign out becomes two taps on phones.
  - **B.** Keep the layout, but shorten the box to an icon and move "Sign out" into the profile page. Trade-off: profile is not on the phone bar, so sign-out is harder to find.
- **I3.** Bookmark on detail pages:
  - **A (Recommended).** Hide the bookmark button on detail pages (ticket, project, client). Show it only on pages that can be bookmarked. When bookmarked, the label reads "Bookmarked" with a filled star (`aria-pressed` stays). Trade-off: tickets cannot be bookmarked. Recent pages in the palette cover that.
  - **B.** Keep it on detail pages, but label it with what it bookmarks ("Bookmark Tickets"). Trade-off: honest, but still odd on a ticket page.
- **I4.** All pages panel on a phone:
  - **A (Recommended).** Add a visible "Close" button at the top right of the panel and a dimmed backdrop that closes it on tap. Make rows and stars 44 px tall on touch screens. Trade-off: the list gets longer and needs more scrolling.
  - **B.** Make it a bottom sheet that slides up from the bar with a drag handle. Trade-off: more native feel, more work.
- **I5.** Rail labels:
  - **A (Recommended).** Show a shorter rail label for long names ("Orgs"/"Clients"; the nav list already supports a separate rail label via `short`). Do not break words: allow two whole-word lines only. Raise labels to 11 px. Trade-off: the short label must stay part of the full name for screen readers (WCAG 2.5.3), so "Clients" needs the full label renamed or a different short choice. That is an owner choice.
  - **B.** Widen the rail to 88 px. Trade-off: costs content width on every page.
- **I6.** Timer bar:
  - **A (Recommended).** Show the running timer as a compact pill in the sticky header ("● 0:42:10 #10012 · Stop"), always visible. Tapping it opens the full bar. Keep the live region for start and stop events only, not every second. Trade-off: the header gets one more item, so on phones it replaces the title while a timer runs.
  - **B.** Make the existing bar sticky under the header. Trade-off: costs about 44 px of height whenever a timer runs.

**Agreed (2026-12-13):** I1 effect fixed and pushed (49a0e77); also wrap the palette in the ErrorBoundary and add a browser test that opens it. I2 A (phone header: title, search icon, ⋯ menu with Bookmark and Sign out; no header search box on phones). I3 A (no bookmark button on detail pages; label reads 'Bookmarked' when bookmarked). I5: rename 'Organizations' to 'Clients' across the staff app (rail, page titles, nav, breadcrumbs, command palette); rail labels 11 px, whole-word wrapping only. I4 A (All pages on phones: Close button, dimmed backdrop that closes on tap, 44 px rows and stars). I6 A (running timer as a pill in the sticky header, tap opens the full bar; live region announces start and stop only).

---

## Dashboard (/dashboard)

**Used for:** the tech's start of day: my week at a glance, then the tickets that need me (SLA at risk, mine, unassigned). Admins also see a Business section.

**Screens:**
- [dashboard-1280](../../../.triad/ui/review/service-desk/dashboard-1280.png)
- [dashboard-390](../../../.triad/ui/review/service-desk/dashboard-390.png)
- [dashboard-1280 (admin)](../../../.triad/ui/review/service-desk-admin/dashboard-1280.png)
- [dashboard-390 (admin)](../../../.triad/ui/review/service-desk-admin/dashboard-390.png)

**Checker:** clean (tech and admin).

**Works well:**
- Clear, plain titles ("My week", "SLA at risk or breached", "My open tickets", "Unassigned"). The page refreshes every minute.
- Warning tiles turn amber ("Needs triage 1"), and SLA badges carry text as well as colour.
- Tile values use tabular figures. Most "My week" tiles link to the page behind them.

**Issues:**

- **I1 (Confusing).** The same numbers appear twice in two different tile styles. For the tech:
  - "My open tickets 6" (My week card) and "Mine 6" (row below);
  - "My SLA at risk 0" and "SLA at risk 0".

  The two rows also use different tile parts: `Tile` (bold xl) and `Stat` (semibold 2xl). The reader has to work out whether these are different numbers.
- **I2 (Confusing).** On a phone, the tickets start a full screen down. At 390 px, 13 tiles (8 + 5) stack before the first ticket table, and the "Needs triage" tile ends behind the bottom bar's first screen. A tech opening the app at a client site sees numbers, not work.
- **I3 (Confusing).** Tiles that look the same behave differently. Some go somewhere: "My open tickets" goes to /tickets, "Appointments today" to /dispatch, "Logged this week" to /timesheet. Others do not: "Billable this week", "My utilisation", and all five lower tiles, including the amber "Needs triage", which is exactly the one a user wants to click. There is no visual cue except a hover border.
- **I4 (Polish).** The ticket tables repeat what their title says. "My open tickets" has an Assignee column that is always "Terry Tech". "Unassigned" has an Assignee column that is always "unassigned". At 390 px those columns push SLA due off screen.
- **I5 (Polish).** Empty tables still draw a full header row. "SLA at risk or breached" draws 7 column headers above "Nothing at risk."; for the admin, "My open tickets" does the same above "Nothing assigned to you.". The good news reads as an empty grid.
- **I6 (Polish).** Number formats:
  - "My utilisation 12.59%" (two decimals);
  - admin "100.00% (n=12)";
  - margin "-$1,440.00" with a gap after the minus;
  - "Margin % month to date" shown as "-".

  Too precise for a glance, and the "-" reads like a minus sign.

**Proposals:**

- **I1.** Duplicate numbers:
  - **A (Recommended).** Merge into one "My week" card. Drop "Mine" and "SLA at risk" from the lower row, keep "Open", "Unassigned" and "Needs triage" as the team row, and use the one shared tile part for both. Trade-off: the team row becomes 3 tiles. They fit on one line on phones too.
  - **B.** Keep both rows, but give the lower row a heading ("Team queue") so the difference is explicit. Trade-off: still repeats numbers.
- **I2.** Tickets a full screen down on phones:
  - **A (Recommended).** Order the page as work first: "SLA at risk or breached" (hidden when empty, replaced by a one-line "Nothing at risk" in the tile row), then "My open tickets", then "Unassigned", with the tiles after. On phones show only 4 tiles (open, SLA at risk, appointments today, logged this week) plus a "More" toggle. Trade-off: the desktop view changes too, and managers who like the tiles first lose that.
  - **B.** Keep the order on desktop. On phones only, collapse "My week" to a 2 x 2 summary. Trade-off: two layouts to keep in step.
- **I3.** Clickable and non-clickable tiles:
  - **A (Recommended).** Every tile that has a page behind it links there and shows a small "›" in the corner. "Needs triage" opens /tickets filtered to triage, "Unassigned" opens /tickets filtered to unassigned (this needs the filters in the URL, C3 A). Tiles with no page behind them have no hover state. Trade-off: depends on C3.
  - **B.** Remove links from tiles entirely and add "View all" links on the cards. Trade-off: one more tap.
- **I4.** Redundant columns:
  - **A (Recommended).** Pass a column list to the shared ticket table: "My open tickets" hides Assignee, "Unassigned" hides Assignee. On phones these tables become cards (C7 A) showing # and subject, client, priority and the SLA badge. Trade-off: a small option on `TicketTable`.
  - **B.** Hide only on phones. Trade-off: keeps the noise on desktop.
- **I5.** Empty tables: **A (Recommended).** Apply C4 A: an empty card shows one line ("Nothing at risk.") with no table header. Trade-off: none.
- **I6.** Number formats:
  - **A (Recommended).** Show percentages as whole numbers on tiles ("13%", "100% of 12"), money with a proper minus ("−$1,440"), and "No data yet" instead of "-". Trade-off: the exact figure moves to the report page behind the tile.
  - **B.** Keep one decimal place. Trade-off: still busy.

**Agreed (2026-12-13):** I1 A (one My week card; team row of Open, Unassigned, Needs triage; one shared tile part). I2 A (work first on every width: SLA at risk or breached, hidden when empty, then My open tickets, then Unassigned, then tiles; phones show 4 tiles plus 'More'). I3 A (every tile with a page behind it links there with a ›; Needs triage and Unassigned open filtered Tickets via URL filters, C3; no hover on display-only tiles). I4 A, I5 A, I6 A.

---

## Search (/search)

**Used for:** finding a ticket, client, contact or device by text. You reach it from the palette's "Search tickets for …" row or by URL.

**Screens:**
- [search-1280](../../../.triad/ui/review/service-desk/search-1280.png)
- [search-390](../../../.triad/ui/review/service-desk/search-390.png)

Both captures show "printer" typed.

**Checker:** clean.

**Works well:**
- One labelled field ("Tickets, clients, contacts and devices"), focused on load. Results are grouped by kind (Tickets, Clients, Contacts, Devices).
- It asks for at least 2 characters, says "Nothing found for '…'" when empty, and keeps the query in the URL.
- It fits a phone well: no overflow, results readable.

**Issues:**

- **I1 (Confusing).** Two "searches" that do different things. The header box labelled "Go to (Ctrl K)" looks like a search field but finds pages and ticket numbers. Real search is a separate page with no rail entry, no breadcrumb and no bookmark (the header is empty on /search). The palette's fallback row says "Search tickets for …", but the page also searches clients, contacts and devices. Users looking for a client by name do not know where to type.
- **I2 (Confusing).** Every keystroke adds a browser history entry. The field calls `setParams` on each change, which pushes a new entry. After typing "printer", Back steps through "printe", "print" … before leaving the page.
- **I3 (Polish).** Results show only a title and a raw lowercase status. "#10001 Front desk printer offline open" has no client and no assignee, and the status is a lowercase word next to the link. A tech cannot tell which client's printer it is without opening it.
- **I4 (Polish).** No result count, and no cap message. When a group returns many hits there is no "12 tickets" or "showing first 20".

**Proposals:**

- **I1.** Two searches:
  - **A (Recommended).** Make the palette do both. Typing shows matching pages and the ticket number as now, plus the top 3 search hits per kind, live. "See all results" opens /search. Rename the palette fallback row to "Search everything for …" and give /search a nav entry under Service desk, so it has a breadcrumb. Trade-off: the palette calls the search API while typing (debounced).
  - **B.** Keep the palette for pages only, and change the header box's text to "Go to page or ticket #". Add a "Search" rail entry by default. Trade-off: two boxes stay, but each is labelled honestly.
  - **C.** Only fix the labels ("Search everything for …") and add the nav entry. Trade-off: smallest change, and the confusion mostly remains.
- **I2.** History entry per keystroke:
  - **A (Recommended).** Replace the history entry while typing, and push one entry when the user pauses or presses Enter. Back leaves the page in one step. Trade-off: none.
- **I3.** Bare results:
  - **A (Recommended).** Each ticket hit shows "#10001 Front desk printer offline", then on a second grey line "Contoso Dental · Terry Tech", plus a status badge (C8 A). Contacts show their client, devices their client and type. Trade-off: the search API may need to return client and assignee names, which the build plan must check.
  - **B.** Add only the client name after the title. Trade-off: smaller, and still no assignee.
- **I4.** Counts: **A (Recommended).** Show the count in each group heading ("Tickets (1)"), and a "Showing the first 20" note when the API caps results. Trade-off: none.

**Agreed (2026-12-13):** I1 A (palette shows pages, ticket #, and the top 3 live search hits per kind, debounced; 'See all results' opens /search; fallback row 'Search everything for …'; /search gets a Service desk nav entry and breadcrumb). I2 A (replace history while typing, push on pause or Enter). I3 A (ticket hits get a grey second line 'Client · Assignee' and a StatusBadge; contacts show client, devices client and type; build plan checks the search API returns these). I4 A (counts in group headings, 'Showing the first 20' when capped). Follow-up (owner, after build): the API keeps 6 hits per kind, so the cap note reads 'Showing the first 6'.

---

## Tickets list (/tickets)

**Used for:** the dispatcher's and tech's queue: filter, sort, select several tickets to change in bulk, open one, or create a new ticket.

**Screens:**
- [tickets-1280](../../../.triad/ui/review/service-desk/tickets-1280.png)
- [tickets-390](../../../.triad/ui/review/service-desk/tickets-390.png)

**Checker:** clean.

**Works well:**
- Dense, scannable rows. The subject is a link, the SLA badge is at the end, and "unassigned" is greyed so assigned rows stand out.
- Filters are labelled and sit above the table. Pagination shows "1–12 of 12".
- Bulk change appears only once rows are selected ("n selected", Status, Assignee, Queue, Priority, "Apply to n", "Close n").
- Sorting is announced with `aria-sort`.

**Issues:**

- **I1 (Confusing).** Two controls for "open". The Status select's default option reads "Open", and there is a separate "Open only" checkbox. Unticking "Open only" changes the select's text to "Any". Choosing a status silently ignores the checkbox. Users cannot tell which one is in charge.
- **I2 (Confusing).** Filters reset when you come back from a ticket. Filter, sort and page live only in page memory. Open a ticket, press "← Back", and you return to "Open / Any / Anyone", page 1. A dispatcher working down a filtered queue redoes the filter for every ticket.
- **I3 (Confusing).** The main action is at the bottom. The "New ticket" form sits below the table and the pagination. With 50 rows per page it is out of sight. The palette's "New ticket" action just opens /tickets at the top, so the user still has to find the form.
- **I4 (Confusing).** "Needs triage" replaces the client name. In the Organization column, row 10005 shows bold amber "Needs triage" instead of a client. That mixes a status into a name column, and you cannot see who sent the ticket.
- **I5 (Confusing).** The phone table is cut off and cramped. At 390 px subjects wrap to 3-4 lines, Status is cut at "Waiting on customer", and Assignee and SLA due are off screen. Checkboxes are about 13 px. The filters scroll sideways along with the table (shared problem, C2).
- **I6 (Polish).** Sortable headers look different, and the loading state lies. "#", "Priority" and "SLA due" are sort buttons in mixed case, while the other headers are uppercase. Nothing shows that they sort until clicked. While loading, the table shows "No tickets." and the footer "No tickets".

**Proposals:**

- **I1.** Two "open" controls:
  - **A (Recommended).** One Status select whose options start with "Open (any open status)", "All", and then each status. Remove the "Open only" checkbox. The user sees one control and always knows what is shown. Trade-off: none. Same data, simpler control.
  - **B.** Keep the checkbox, and disable it with a hint when a specific status is chosen. Trade-off: still two controls.
- **I2.** Filters reset on Back: **A (Recommended).** Apply C3 A. Filters, sort and page go into the URL, so Back, refresh and a shared link keep the view, and add "Reset filters". Trade-off: none beyond the C3 work.
- **I3.** "New ticket" at the bottom:
  - **A (Recommended).** A "New ticket" primary button in the page header (C1 A) opens the form in a dialog (a full screen sheet on phones), with Organization, Subject and Description. The palette's "New ticket" opens the same dialog. Trade-off: one dialog to build. It can be reused from the client page later.
  - **B.** Move the form above the table, collapsed behind a "New ticket" button. Trade-off: pushes the queue down while open.
- **I4.** "Needs triage" replacing the client: **A (Recommended).** Show the sender (email or "Unmatched sender") in the Organization column, plus a "Needs triage" warning badge next to it (C8 A). Trade-off: none.
- **I5.** Phone table:
  - **A (Recommended).** Under 768 px each row becomes a card. Line 1: "#10012 · Cut over and train staff". Line 2: "Fabrikam Engineering · Normal · New". On the right: the SLA badge. A 44 px checkbox shows only after "Select" in the header. Filters collapse to Search plus "Filters (n)" (C3 A). Trade-off: a second layout for the most used list.
  - **B.** Keep the table in its own sideways scroll box, with # and Subject fixed (C2 A). Trade-off: one layout, but more scrolling on site.
- **I6.** Headers and loading state: **A (Recommended).** Apply C2 A (one header case, a faint sort icon on sortable headers) and C4 A (placeholder rows while loading, never "No tickets" before the data arrives). Trade-off: none.

**Agreed (2026-12-13):** I1 A (one Status select: 'Open (any open status)', 'All', then each status; 'Open only' checkbox removed). I2 A (filters, sort and page in the URL per C3, plus 'Reset filters'). I3 A ('New ticket' primary button in the page header opens a dialog, full-screen sheet on phones, with Client, Subject, Description; the palette's 'New ticket' opens the same dialog). I4 A (sender email or 'Unmatched sender' in the client column with a 'Needs triage' warning badge). I5 A (cards under 768 px; 44 px checkboxes after 'Select'; Search plus 'Filters (n)'). I6 A (C2 headers with sort icons, C4 placeholder rows while loading).

---

## Ticket detail (/tickets/:id)

**Used for:** the tech's main workspace: read the problem, change status or assignee, add notes, log time, book a visit, add parts. A dispatcher uses it to assign work and link duplicates.

**Screens:**
- [ticket-detail-note-1280](../../../.triad/ui/review/service-desk/ticket-detail-note-1280.png)
- [ticket-detail-note-390](../../../.triad/ui/review/service-desk/ticket-detail-note-390.png)
- [ticket-detail-1280](../../../.triad/ui/review/service-desk/ticket-detail-1280.png) and [ticket-detail-390](../../../.triad/ui/review/service-desk/ticket-detail-390.png), captured while still loading

**Checker:** clean.

**Works well:**
- The title carries the number, the subject and the SLA badge. The subtitle gives the client, when it was opened, how, and the project link.
- Details is a tidy 3 x 2 grid of selects, and it stacks to one column on phones.
- Notes have author filters with counts (All, Human, System, AI). The composer offers Internal or Visible to customer, with an optional email.
- The Time card explains the billing rounding ("Billable time rounds up to 15-minute increments").
- Close as duplicate explains its effect ("Notes and time stay on this ticket; a pointer note is added to both").

**Issues:**

- **I1 (Confusing).** The problem description is buried. The order is Details, Linked tickets, Type and custom fields, then *Description*, Hudu articles, Notes, Time. A tech arriving on site has to scroll past the link and duplicate forms to read what is wrong. On a phone, Linked tickets alone takes a full screen.
- **I2 (Broken).** "Void" on time and parts acts on one click. In the Time card, "Void" in red text voids a billable entry at once, with no confirmation and no undo. The same goes for "Void" on parts. A mis-tap on a phone loses billable time.
- **I3 (Confusing).** Five filled primary buttons on one page: "Add note", "Log time", "Book", "Add to ticket", and "Link" when enabled. Nothing says what the main job is. For a tech it is a note plus time.
- **I4 (Confusing).** Details save silently. Each select (Status, Assignee, Priority, Queue, Category, Agreement) saves the moment it changes. There is no "Saved", no pending state, and an error shows only at the bottom of the card. A tech changing Status to "Resolved" cannot tell whether it took.
- **I5 (Confusing).** The phone Time table is cut off. At 390 px the Time table squeezes:
  - the date breaks as "2026- / 12-12";
  - "Remote60 min" runs together;
  - the per-row Agreement select shows "No agi";
  - Note is cut to "Pro / wo".

  The log-time form wraps into a ragged block, and the notes textarea has no visible label (only `aria-label="Add a note"`).
- **I6 (Polish).** Loading and dates. While loading, the page shows the bare text "Loading…" (the 1280 and 390 captures show only this). Dates in one screen: "opened 12/13/2026, 5:29:43 AM" (with seconds), "First response due: 12/14/2026, 6:00:00 PM", and time entry "2026-12-12".

**Proposals:**

- **I1.** Buried description:
  - **A (Recommended).** Reorder by what the tech needs:
    1. Title and subtitle.
    2. Description (always shown, "No description" if empty).
    3. Notes with the composer.
    4. Time.
    5. Details on the right in a sidebar on desktop (at 1024 px and up: Status, Assignee, Priority, Queue, Category, Agreement, SLA).
    6. Appointments, Parts and products, Attachments.
    7. Linked tickets and Close as duplicate, collapsed under "Links and duplicates".

    Trade-off: a two-column layout on desktop, so the page needs a bigger rework than other pages.
  - **B.** Keep one column. Move Description and Notes directly under the title, and collapse Linked tickets, custom fields and Hudu by default. Trade-off: smaller change, and Details still sits between the title and the work.
- **I2.** One-click Void: **A (Recommended).** Apply C5 A. "Void" uses the danger style and asks inline ("Void 60 min Remote on 12 Dec? This cannot be undone." with "Void" and "Cancel"). Same for parts. Trade-off: one extra tap.
- **I3.** Five primary buttons:
  - **A (Recommended).** Apply C5 A. "Add note" stays primary (with A1 it is the first action on the page). "Log time" stays primary inside its own card. "Book", "Add to ticket" and "Link" become secondary. Trade-off: none.
  - **B.** A single sticky action bar at the bottom on phones ("Note", "Time", "Status") that opens each form. Trade-off: best on site, but a new pattern. Consider it for a later phase.
- **I4.** Silent saves: **A (Recommended).** Apply C6 A. Show "Saving…", then "Saved", next to the changed field, or "Could not save" with the reason under it, and put the old value back on error. Trade-off: none.
- **I5.** Phone Time table:
  - **A (Recommended).** On phones show time entries as cards (C7 A): "12 Dec · Remote · 1h 00m, billable 1h 00m", the note, the agreement as text with "Change", and "Void" at the right. The log-time form stacks one field per row with a full-width "Log time" button. The note box gets a visible label "Add a note". Trade-off: a second layout for the Time card.
  - **B.** Put the Time table in its own sideways scroll box (C2 A) and only stack the form. Trade-off: less work, and harder to read on site.
- **I6.** Loading and dates: **A (Recommended).** Apply C4 A (a placeholder outline of the page while loading) and C9 A (one date format, no seconds: "Opened Sun 13 Dec, 05:29"). Trade-off: none.

**Agreed (2026-12-13):** I1 A (main column: title, Description, Notes with composer, Time; Details sidebar at 1024 px and up; then Appointments, Parts, Attachments; Linked tickets and Close as duplicate collapsed under 'Links and duplicates'). I2 A (Void in danger style with inline confirm, time and parts). I3 A ('Add note' and 'Log time' primary; Book, Add to ticket, Link secondary). I4 A (Saving…/Saved/Could not save beside each Details field; old value restored on error). I5 A (time entry cards on phones, stacked log-time form, visible 'Add a note' label). I6 A (page placeholder while loading; C9 dates without seconds).

---

## Dispatch (/dispatch)

**Used for:** the dispatcher's board: each tech's day or week, booking visits, dragging to reschedule, and spotting time off, Outlook busy, on-call and conflicts.

**Screens:**
- [dispatch-1280](../../../.triad/ui/review/service-desk/dispatch-1280.png)
- [dispatch-390](../../../.triad/ui/review/service-desk/dispatch-390.png)

**Checker:** 1 warning at both widths ("outdated JSX transform", from the calendar library). No errors.

**Works well:**
- Clear toolbar: Today, Prev, Next, a date field, a Day/Week toggle, and one primary "New booking" on the right.
- The time zone is explicit ("Times in America/Chicago"), so the 12 Dec date at 05:30 UTC is right and explained.
- The legend names every shading, and the shading pairs a pattern with colour. Touch targets on coarse pointers are already raised to 44 px.
- Date and view live in the URL.

**Issues:**

- **I1 (Confusing).** An empty board gives the dispatcher nothing to act on. On a quiet day (the capture is a Saturday, all hatched as off hours) the board is two grey columns. The dispatcher's input, unassigned or unscheduled tickets, is on other pages: the Dashboard and Tickets. Booking starts from a blank "New booking" or from a ticket's "Book" button.
- **I2 (Confusing).** On a phone only one tech is visible. At 390 px day view shows only "Ada Admin". "Terry Tech" is off to the right with no hint that more columns exist. The toolbar wraps onto 3 rows, with "New booking" alone on the third.
- **I3 (Polish).** The legend is always shown and the off-hours hatch is heavy.
  - The 6-item legend (Off hours, Time off, Pending time off, Outlook busy, On call, Conflict) sits above the board even when none of them are on screen.
  - The diagonal off-hours hatch covers 07:00-21:00 on weekends with dense lines. That makes empty time look busy, and real bookings would compete with it.
- **I4 (Polish).** "Prev" and "Next" do not say what they step. They move one day in Day view and one week in Week view.

**Proposals:**

- **I1.** Nothing to act on:
  - **A (Recommended).** Add a collapsible "To schedule" panel to the right of the board on desktop. It lists unassigned and unscheduled open tickets (number, subject, client, SLA badge). Each has a "Book" button that opens the booking dialog with the ticket filled in. Drag from the panel can come later. Trade-off: a new panel and probably a new API filter, so it is a feature rather than a fix. The owner decides whether it is in this phase's scope.
  - **B.** Add a link row above the board: "6 unassigned tickets · 0 at risk → Tickets". Trade-off: cheap, but the dispatcher still leaves the board.
  - **C.** Leave as is. Trade-off: none to build, and dispatchers keep two tabs open.
- **I2.** One tech visible on phones:
  - **A (Recommended).** On phones default to the single-tech view (the existing Week view's "Tech" select, or Day with a tech picker), starting with the signed-in tech. Put Today, Prev and Next in one row and the date and view in a second row, with "New booking" as a floating "+" button above the bottom bar. Trade-off: the dispatcher's all-techs view stays desktop-only.
  - **B.** Keep all columns and show a "1 of 2 techs ›" hint with sideways scroll. Trade-off: the columns are too narrow to read at 390 px.
- **I3.** Legend and hatch:
  - **A (Recommended).** Show the legend collapsed behind a "Key" button, and only list the shadings that are on screen. Lighten off hours to a flat light grey without hatching, and keep hatching for time off and pending time off. Trade-off: users new to the board need one tap to read the key.
  - **B.** Keep the legend and only lighten the hatch. Trade-off: still uses a row of height.
- **I4.** "Prev" and "Next": **A (Recommended).** Label them "‹ Previous day" and "Next day ›" (or "week") on desktop, and as arrow icons with those names as accessible labels on phones. Trade-off: none.

**Agreed (2026-12-13):** I1 A (collapsible 'To schedule' panel on desktop listing unassigned and unscheduled open tickets with number, subject, client and SLA badge; 'Book' opens the booking dialog prefilled; in this phase's scope; drag from the panel later). I2 A (phones default to the signed-in tech with a tech picker; Today/Prev/Next on one row, date and view on a second; 'New booking' as a floating '+'). I3 A ('Key' button listing only on-screen shadings; off hours flat light grey; hatching kept for time off). I4 A ('‹ Previous day' / 'Next day ›' or week; labelled arrow icons on phones).

---

## On-call (/oncall)

**Used for:** setting up on-call rotations (members, hand-over), overrides, and seeing who is on call for the next 4 weeks.

**Screens:**
- [oncall-1280](../../../.triad/ui/review/service-desk/oncall-1280.png)
- [oncall-390](../../../.triad/ui/review/service-desk/oncall-390.png)

The seed has no rotations, so both captures show the empty state.

**Checker:** clean.

**Works well:**
- The page header follows the pattern proposed in C1: the title on the left and one primary "New rotation" on the right, on the same line at both widths.
- The empty state says what to do ("No rotations yet. Create one to start scheduling on-call.") and only suggests creating one to users who can.
- Fits a phone with no overflow.

**Issues:**

- **I1 (Confusing).** The page does not answer "who is on call now?". A tech or dispatcher opening On-call usually wants tonight's person and phone number. With rotations, the answer is in a "Next 4 weeks" card below each rotation. Empty, the page does not say who would get after-hours tickets.
- **I2 (Confusing).** A tech can create rotations. The demo tech sees "New rotation", because techs have `schedule:write` (the same permission as booking visits). Who may set up on-call rotations is a permissions decision, not a layout one.
- **I3 (Polish).** The empty state is a bare box. The grey sentence in a white box has no "New rotation" button inside it. The only action is at the top right, far from the message on wide screens.

**Proposals:**

- **I1.** Who is on call now:
  - **A (Recommended).** Add a "Now on call" strip at the top of the page: the person's name, the rotation, "until Mon 08:00", and a tap-to-call phone link if a number is on the profile. With no rotations it reads "Nobody is on call. After-hours tickets wait for the morning." Trade-off: it needs the current-shift data the header's on-call widget already uses. It is a small new section.
  - **B.** Leave the page, and rely on the header's on-call widget. Trade-off: no work, but that widget is hidden when empty and easy to miss.
- **I2.** Techs can create rotations:
  - **A (Recommended).** Raise it as an owner decision: should rotations need a separate permission (for example service:configure) while techs keep read access and overrides? This review does not change permissions. If the owner keeps today's rule, nothing changes on screen. Trade-off: a permission change touches auth, so it needs its own plan.
  - **B.** Keep as is. Trade-off: any tech can change everyone's on-call.
- **I3.** Bare empty state: **A (Recommended).** Apply C4 A: put a short "A rotation hands on-call duty around a team, for example weekly." line and a "New rotation" button inside the empty state. Trade-off: the action appears twice on the empty page, which is fine.

**Agreed (2026-12-13):** I1 A ('Now on call' strip: name, rotation, 'until …', tap-to-call phone; empty: 'Nobody is on call. After-hours tickets wait for the morning.'). I2 owner decision: creating and editing rotations needs a configure-level permission (admins and managers); techs keep read access and may still add overrides. Auth change, so its own plan with permission tests; the UI hides 'New rotation' and rotation edit controls without it. I3 A (explanation line and 'New rotation' button inside the empty state). Follow-up (owner, after build): staff profiles have no phone number, so the strip has no tap-to-call link; no schema change.

---

## Timesheet (/timesheet)

**Used for:** the tech's week: hours per day, every entry (ticket and internal), logging internal time, starting an internal timer, and submitting the week for approval.

**Screens:**
- [timesheet-1280](../../../.triad/ui/review/service-desk/timesheet-1280.png)
- [timesheet-390](../../../.triad/ui/review/service-desk/timesheet-390.png)

**Checker:** clean.

**Works well:**
- Week navigation in the header ("← Previous", "Week of 2026-12-07", "Next →", "This week"). A day strip with a bold total.
- A status pill and "Submit week" with a confirmation that explains the lock.
- "Log internal time" explains itself: "For work that is not for a client … Time on a ticket is logged from the ticket."
- Ticket entries link back to their ticket, and invoiced or locked entries cannot be voided.

**Issues:**

- **I1 (Confusing).** Billable is larger than total. The summary line reads "Billable ticket time: **6.00 h** · Internal: 0.00 h · Total logged: **5.67 h**". Billable is rounded up per entry to 15 minutes (20 → 30 min) and logged is not, but the page does not say so. A tech checking their week sees numbers that do not add up.
- **I2 (Confusing).** Three ways to write time on one page, and another on the dashboard:
  - the day strip: "5.67" (decimal hours, no unit);
  - Entries: "Minutes 20 / 120" (minutes, no unit);
  - summary: "6.00 h";
  - the Dashboard: "5h 40m" for the same week.
- **I3 (Broken).** "Void" acts on one click. Each entry's red "Void" removes it at once, with no confirmation. "Submit week" next to it does confirm. Voiding ticket time from here also changes the ticket.
- **I4 (Confusing).** The phone layout is cut off and wraps. At 390 px:
  - "Week of 2026-12-07" breaks over two lines between the buttons;
  - the day strip shows "TUE / 12- / 08" in three lines;
  - entries squeeze so "Remote20" runs together;
  - "Void" targets are about 20 px tall.
- **I5 (Polish).** Two cards for internal time, and a disabled button with no reason. "Log internal time" and "Start an internal timer" are two cards, each with its own Category select. "Start timer" is greyed out with no hint until a category is chosen. The status pill reads lowercase "open".

**Proposals:**

- **I1.** Billable larger than total:
  - **A (Recommended).** Change the summary to "Logged 5h 40m · Billable 6h 00m (rounded up to 15 min per entry) · Internal 0h 00m", with the rounding note always visible when billable differs from logged. Trade-off: none. It is wording only, and the money math does not change.
  - **B.** Show billable as logged (unrounded) here, and rounded only on invoices. Trade-off: changes what the number means, so it is a billing decision for the owner, not a layout fix.
- **I2.** Time formats: **A (Recommended).** Apply C9 A. Durations everywhere read "5h 40m": the day strip, the Minutes column (renamed "Time") and the summary. Trade-off: decimal hours disappear here, and payroll exports keep their own format.
- **I3.** One-click Void: **A (Recommended).** Apply C5 A. Confirm inline, naming the entry ("Void 2h 00m on #10010 Prepare tenant and domains? It is removed from the ticket too."). Trade-off: one extra tap.
- **I4.** Phone layout:
  - **A (Recommended).** On phones:
    - the week bar becomes "‹  7-13 Dec 2026  ›", plus "This week" when away from the current week;
    - the day strip becomes a 7-row list (Mon 7: —, … Sat 12: 5h 40m) or a 4 + 3 grid with short day names;
    - entries become cards: "Sat 12 · #10001 Front desk printer offline · Remote · 20m · Initial triage", with "Void" as a 44 px button.

    Trade-off: a second layout for the entries.
  - **B.** Keep the tables in their own sideways scroll boxes (C2 A) and only fix the week bar. Trade-off: less work, but harder to read.
- **I5.** Internal time cards:
  - **A (Recommended).** Merge into one "Internal time" card: Category, Date, Minutes, Note, then "Add" (primary) and "Start timer instead" (secondary, which needs only the category). A disabled button shows the hint "Choose a category first" (C6 A). Show the status as a sentence-case badge ("Open", "Submitted", "Approved"; C8 A). Trade-off: none.
  - **B.** Keep two cards and add only the hints and badge. Trade-off: the category is still chosen twice.

**Agreed (2026-12-13):** I1 A ('Logged 5h 40m · Billable 6h 00m (rounded up to 15 min per entry) · Internal 0h 00m'; rounding note whenever they differ; wording only, money math unchanged). I2 A (durations read '5h 40m' everywhere; Minutes column renamed 'Time'; payroll exports unchanged). I3 A (inline Void confirm naming the entry and saying it leaves the ticket too). I4 A (phone week bar '‹ 7–13 Dec 2026 ›', 7-row day list, entry cards with 44 px Void). I5 A (one 'Internal time' card with Add and 'Start timer instead', hint 'Choose a category first', sentence-case status badge).

---

## Expenses (/expenses)

**Used for:** a tech entering a receipt or mileage (often on site or in the car), choosing whether to be reimbursed and whether to bill the client, and seeing what they have entered.

**Screens:**
- [expenses-1280](../../../.triad/ui/review/service-desk/expenses-1280.png)
- [expenses-390](../../../.triad/ui/review/service-desk/expenses-390.png)

**Checker:** clean.

**Works well:**
- Labels sit above every field, and the receipt field states the allowed files and size ("PDF, PNG, JPEG or WebP, up to 10 MB").
- The form adapts to Type: Mileage swaps Amount for Miles and hides Category. Taxable and Markup appear only once "Bill to client" is ticked.
- One clear primary button ("Add expense"). It stacks cleanly to one column on phones.

**Issues:**

- **I1 (Confusing).** "Bill to client" is disabled with no reason. It stays greyed out until a client is chosen in "Client (optional)", and nothing says so. A tech who wants to bill the client cannot tell why the box will not tick.
- **I2 (Broken).** "Void" acts on one click. Each entered expense has a red "Void" text link that acts at once with no confirmation, the same pattern as Timesheet and Ticket detail.
- **I3 (Polish).** The receipt field is the browser's raw file input. "Choose File No file chosen" sits in a bordered box styled like a text field. On a phone the main job, photographing the receipt, is not obvious. "Add expense" sits next to the file field and reads as part of it.
- **I4 (Polish).** The "Entered" list is a vague heading on a cramped table.
  - The heading "Entered" does not say what it lists.
  - The empty state is a grey line squeezed under 6 column headers.
  - At 390 px the headers run together ("DATE WHAT CLIENT COST BILLED RECEIPTS").
  - Cost and Billed are left-aligned.

**Proposals:**

- **I1.** Disabled "Bill to client":
  - **A (Recommended).** Apply C6 A. While no client is chosen, show a hint under the checkbox: "Choose a client to bill this expense". Better still, order the fields so Client comes right before the two checkboxes on one line (it already nearly does). Trade-off: none.
  - **B.** Keep the box enabled, and ask for the client only when it is ticked. Trade-off: the error comes after the click, not before.
- **I2.** One-click Void: **A (Recommended).** Apply C5 A (inline confirmation naming the expense and amount). Trade-off: one extra tap.
- **I3.** Receipt field:
  - **A (Recommended).** Replace the raw input with a drop zone and button: "Add receipt photo or file" (on phones: "Take photo or choose file"). Once picked, show the file name and size with a "Remove" link. Put "Add expense" on its own row under the form, at full width on phones. Trade-off: a small shared file-picker part, reusable on ticket attachments.
  - **B.** Keep the native input, but style its button and move "Add expense" to its own row. Trade-off: less work, and it still looks like a browser default.
- **I4.** "Entered" list:
  - **A (Recommended).** Rename the card "My recent expenses" and show the empty state with no table (C4 A). On phones show cards ("Sat 12 Dec · Mileage 42 mi · Contoso Dental · $27.30 · billed $30.03"). Right-align Cost and Billed (C2 A). Trade-off: a second layout for a short list.
  - **B.** Only rename the card, fix the empty state and align the money. Trade-off: the phone table stays cramped.

**Agreed (2026-12-13):** I1 A (hint 'Choose a client to bill this expense'; Client right before the checkboxes). I2 A (inline Void confirm naming expense and amount). I3 A (shared file picker 'Add receipt photo or file' / 'Take photo or choose file' with name, size, Remove; 'Add expense' on its own full-width row). I4 A ('My recent expenses', empty state without table, cards on phones, money right-aligned).
