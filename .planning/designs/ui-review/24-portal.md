# Phase 24 review: client portal

The portal is the part of the app that **the MSP's clients** use, not staff. A client contact signs in to open a ticket, follow it and reply, see booked visits, and, if the contact is allowed, read invoices and see the company's devices with warranty dates. Clients are not trained on the staff app. They read every word cold, often on a phone, and often only a few times a year. So this review also judges wording: no staff jargon, no internal codes, and nothing that makes a client wonder whether they did something wrong.

**How captured (2026-12-17).**
- `UI_REVIEW_GROUP=portal` signed in as **Dana Contoso** (`dana@contoso-dental.example.com`, Contoso Dental's primary and billing contact, devices shared). She sees all five sections.
- `UI_REVIEW_GROUP=portal-limited` signed in as **Sam Frontdesk** (`sam@contoso-dental.example.com`, no billing, no devices). Sam sees Tickets, Appointments and My details only. The capture also tried `/portal/invoices` as Sam, and the app sent Sam back to Tickets with no message.
- **Dev-only sign-in.** Real clients get an emailed one-time link and there is no password. The capture cannot read email, so plan 24-01 added a command-line tool (`python -m app.dev_portal_link <email>`) that runs only when the environment is `development` with dev login on, and prints one link token. The spec opens that link like a client would. It is not a web route, so it adds no way in.
- Every page is at 1280 px and 390 px on seeded demo data (see the [README](README.md) for the command). The capture never clicks send, reply, save, pay, book, cancel, sign out or export.
- Screenshots live in `.triad/ui/review/portal/` and `.triad/ui/review/portal-limited/` (not committed).

**Reading the screenshots.**
- **Blank page.** The Invoice detail capture (`portal-invoice`, both widths) shows only the tabs and the "← All invoices" link: the card never appeared. The page has no loading state at all, so a blank screen is also what a slow connection would show (see Invoice detail I1). That page is judged from `frontend/src/portal/PortalApp.tsx`.
- **Not captured.** Sign-in with Microsoft (shows only when single sign-on is on), the two notices on the sign-in page, the "This link cannot be used" page, the Upcoming and Past 30 days appointment lists (the seed has no appointments), custom fields on a ticket, and a closed ticket. All are judged from the code and marked "from the code".
- Portal pages stay narrow (the content is capped at 56 rem), so most pages are short. Whole-page captures are mostly empty grey below the card.

Proposals refer to the agreed conventions **C1-C9**, **B1-B6**, **S1-S3** and **A1-A2** in the [README](README.md), and to one new proposal, **P1** (downloads), which the README adds for this group and which is agreed first. The kit already exists in `frontend/src/components/` (`PageHeader`, `DataTable`, `FilterBar`, `Skeleton`/`EmptyState`/`ErrorState`, `StatusBadge`, `Money`, `SaveStatus`, `Toast`). **The portal uses none of it.** It uses only `Card`, `Button`, `Field`, `ErrorMsg` and `StatTile` from `ui.tsx`, plus its own plain tables. Most proposals below mean "move the portal onto the kit", with a client-friendly twist where staff wording would not do.

Severity:
- **Broken:** does not work, loses data, or a reader is likely to misread a value.
- **Confusing:** works, but users misread it or slow down.
- **Polish:** looks or reads worse than it should.

**Checker:** clean on every captured page at both widths, for both contacts. The only entries are on the signed-out sign-in page: the expected 401 from `GET /api/v1/portal/me` (the app asking whether anyone is signed in), and at 1280 px one extra 404 on a resource the checker did not name. Nothing shows on screen, and it did not repeat at 390 px or on any other page. Overflow reported below happens *inside* cards and tables, which the checker does not measure.

---

## All pages: header, navigation, dates (shell)

**Used for:** the frame around every signed-in page: the provider's name, who is signed in, Sign out, a colour-theme button, and the section tabs.

**Screens:**
- Dana: [tickets-1280](../../../.triad/ui/review/portal/portal-tickets-1280.png), [tickets-390](../../../.triad/ui/review/portal/portal-tickets-390.png)
- Sam: [tickets-1280](../../../.triad/ui/review/portal-limited/portal-tickets-1280.png), [ticket-390](../../../.triad/ui/review/portal-limited/portal-ticket-390.png)

**Works well:**
- The header names the provider ("Example MSP LLC client portal") and who is signed in ("Dana Contoso · Contoso Dental"), so a client always knows whose portal this is and which account they are using.
- Tabs show only what the contact may open. Sam has three tabs and no dead links.
- The current tab is marked in colour and bold.

**Issues:**

- **I1 (Confusing).** No page has a page title. The header is a `div`, each page opens with a card title ("Your tickets", "Invoices", "Appointments") or nothing at all (Devices opens with four tiles), and there is no `h1` anywhere in the portal. Screen-reader users have no page heading to jump to, and Appointments shows the tab name and the same word again as a card title (C1).
- **I2 (Confusing).** The header button reads "‹ Auto" (or "☀ Light", "☾ Dark"). It is the theme switch, but "Auto" means nothing to a client, and the "‹" looks like a back arrow. It is the only unexplained control on every page.
- **I3 (Broken, at 390 px).** The header wraps onto two rows ("Dana Contoso · Contoso Dental", "Sign out", "Auto"), and the five tabs wrap into a second row of two ("Devices", "My details"). That is about 170 px before the page starts. "Sign out" is a small text link (about 20 px tall) squeezed between a name and a button (C7).
- **I4 (Polish).** Dates follow the visitor's browser settings and show seconds: "12/17/2026, 2:31:34 AM" on the ticket list, ticket notes and attachments, but "2026-11-06" on invoices, "2026-12-16" on devices, and "Thu, Dec 17, 2026" with "9:00 AM – 10:00 AM" on appointments. One client sees four date styles in one visit (C9, B6).
- **I5 (Polish).** Loading is the bare word "Loading…" (Gate, Appointments), or nothing (Tickets list, Invoices, Devices, Ticket and Invoice detail). The Tickets list says "No tickets yet." before the data arrives (C4).

**Proposals:**

- **I1.**
  - **A (Recommended).** Use `PageHeader` on every page (C1 A): the page's own name as the title ("Tickets", "Invoices", "Devices", "My details"), the primary action on the right (on Tickets, "New ticket"; see Tickets I1), and the "← All tickets" back link above the title on detail pages. Trade-off: the card titles that repeat the page name go.
  - **B.** Keep the card titles and only make the page's first heading an `h1` (visually unchanged). Trade-off: smallest change, and Appointments still says its name twice.
- **I2.**
  - **A (Recommended).** Keep the theme switch but label it for a client: a sun and moon icon button with the text "Theme" in its tooltip, and move it into the "⋯" menu on phones (see I3). Trade-off: one more tap to change the theme.
  - **B.** Remove the switch from the portal and follow the device's light or dark setting. Trade-off: simplest for clients, and nobody can override it.
- **I3.**
  - **A (Recommended).** Follow C7 A and S1 A. Desktop: one header row (provider, signed-in name, "⋯" menu with Sign out and Theme) and one row of tabs. Phone: header in one row (provider name, ⋯ menu), and the tabs become one full-width select ("Tickets ▾"). Every tap target at least 44 x 44 px. Trade-off: the select hides the other sections until tapped, though a portal has only 3 to 5.
  - **B.** Same header, but keep the tabs as one row that scrolls sideways, with an edge fade. Trade-off: all sections stay visible and one tap away, which suits a short list of short labels, and it departs from S1 for the portal.
  - **C.** A fixed bottom bar with the sections, like the staff app on phones (C7). Trade-off: thumb-friendly, but five icons need labels, and the bar sits on top of long forms.
- **I4.**
  - **A (Recommended).** Apply C9 and B6 to the portal: "Thu 17 Dec 2026", "Thu 17 Dec, 14:30" (no seconds), "6 Nov 2026" in the invoice tables, and "2 h ago" in the tickets list with the full date on hover. Trade-off: the portal stops following each visitor's browser setting, and 24-hour times may feel foreign to a US client. The owner may prefer B.
  - **B.** One format that is the visitor's browser format but without seconds, the same on every page ("12/17/2026, 2:31 AM"). Trade-off: familiar to each client, and different from the staff app and the invoice PDFs.
- **I5.** **A (Recommended).** Use `Skeleton` while loading and `EmptyState` when empty (C4 A), and show an `ErrorState` with "Try again" on failure. Trade-off: none.

**Agreed (2026-12-17):** I1 A (PageHeader on every page), I2 A (sun/moon 'Theme' icon button, in the ⋯ menu on phones), I3 A (one header row with ⋯ menu for Sign out and Theme; sections as one full-width select on phones; 44 px targets), I4 A (staff-app formats C9/B6, in the company's time zone; zone named only when the visitor's differs), I5 A (Skeleton, EmptyState, ErrorState with Try again).

## Sign-in (/portal)

**Used for:** a client asking for a one-time sign-in link by email (and, when switched on, signing in with Microsoft). Seen signed out, so it is the first thing every client meets, and the page they land on when a link has expired.

**Screens:**
- [portal-login-1280](../../../.triad/ui/review/portal/portal-login-1280.png), [portal-login-390](../../../.triad/ui/review/portal/portal-login-390.png)

**Works well:**
- The wording is plain and calms the reader: "Enter your email address and we will send you a one-time sign-in link. There is no password."
- One field, one button, label above the field. The button says what happens ("Email me a link").
- The failed-link page says why and what to do ("It has expired or was already used. Ask for a new one.") and links straight back (from the code).
- The link token travels in the URL fragment so it never reaches a server, log or referrer (from the code).

**Issues:**

- **I1 (Confusing).** The page says only "Client portal" and "Sign in". It does not say whose portal this is, so a client who followed a bookmark or a forwarded link cannot tell it is their IT provider's. After signing in the provider's name appears. The name is not available before sign-in, because the app asks `/portal/me` first and learns it from the answer.
- **I2 (Polish).** The card is 820 px wide at 1280 px, so the email box is as long as a paragraph and the form sits at the top left of an empty screen. At 390 px it fits well.
- **I3 (Confusing).** After the request, the confirmation reads the server's message followed by "Check your inbox; the link expires in a few minutes." The server's message is not captured, and "a few minutes" is vague, so a client who waits 10 minutes does not know if they should ask again. The form stays on screen with the address still in it, which is helpful, but nothing says whether pressing the button twice sends two emails (C6, from the code).
- **I4 (Polish, from the code).** The "‹ Auto" theme button (shell I2) shows on this page, where it is the only control besides the form. The two notices (could not sign in with Microsoft, check your email) are plain coloured boxes, and "Ask your IT contact to check your account" assumes the client has an IT contact.

**Proposals:**

- **I1.**
  - **A (Recommended).** Add a line under the title that works without the provider's name: "Sign in to your support portal". Trade-off: a client still cannot confirm the provider by name.
  - **B.** Show the provider's name above the card, which needs the company name added to the existing public login-options response. Trade-off: best for trust (a phishing-wary client can see a familiar name), and it changes an API response, so the owner decides (see Out of scope).
- **I2.** **A (Recommended).** A card about 28 rem wide, centred in the page, with the heading, the explanation and the form in a column. Trade-off: none.
- **I3.** **A (Recommended).** After sending: "We sent a link to dana@… . It works once and expires in 15 minutes." (the real lifetime from the server's setting). The button changes to "Send another link" and stays disabled for 30 seconds. Trade-off: a small cooldown is new behaviour on the client side only. The lifetime wording depends on the owner's answer in Out of scope.
- **I4.** **A (Recommended).** Hide the theme switch here (follow the device), and reword the notice to "We could not sign you in with Microsoft. Use an email link instead, or contact your IT provider." Trade-off: none.

**Agreed (2026-12-17):** I1 B (show the company name above the card; added to the public login-options response), I2 A, I3 A ('It works once and expires in 15 minutes' from the server setting; 'Send another link'; the server already caps 3 links per contact per hour), I4 A.

## Tickets (/portal/tickets)

**Used for:** opening a new support ticket and seeing the contact's tickets with their status.

**Screens:**
- Dana: [tickets-1280](../../../.triad/ui/review/portal/portal-tickets-1280.png), [tickets-390](../../../.triad/ui/review/portal/portal-tickets-390.png)
- Sam: [tickets-1280](../../../.triad/ui/review/portal-limited/portal-tickets-1280.png), [tickets-390](../../../.triad/ui/review/portal-limited/portal-tickets-390.png)

**Works well:**
- Asking for a subject and "What is happening?" is the right amount of question, in a client's words.
- After sending, the app opens the new ticket, so the client sees it exists.
- Each ticket in the list links with its number and subject, and the list is short and fast to scan.
- Sam sees the same page with no change, which is right: billing and devices do not touch it.

**Issues:**

- **I1 (Confusing).** The new-ticket form is the first thing on the page, 330 px tall at 1280 px and nearly 500 px at 390 px. A client who came back to see how their ticket is doing has to scroll past it. A client with many tickets has to scroll far. "Send" is vague: send what? (C1, B4).
- **I2 (Confusing, at 390 px).** Each row is split in two columns: the subject wraps to two lines on the left, and "Open · 12/17/2026, 2:31:34 AM" wraps to two lines on the right. The status and the date run together in one grey string (C2, C7, C9).
- **I3 (Polish).** Status is plain text ("Open", "New"), and any status without a display name falls back to its stored code in lowercase with underscores removed ("waiting on client", from the code) (C8, S3). There is no sign of which tickets are closed, no sort, and no filter, so a year of closed tickets looks the same as the one that needs attention.
- **I4 (Polish).** "Export tickets (CSV)" is the only action on the "Your tickets" card, so for a client with one ticket the loudest control in the list is an export (P1).
- **I5 (Polish, from the code).** The page does not say whose tickets these are. Contacts who may see every ticket of their company (`can_see_all_tickets`) and contacts who see only their own get the same list with no "Requested by" column.
- **I6 (Polish, from the code).** If Send fails the error shows under the form in a red box with the server's raw message. Disabled "Send" while sending gives no sign of progress (C4, C6).

**Proposals:**

- **I1.**
  - **A (Recommended).** The list comes first. "New ticket" is the `PageHeader` action (C1 A, B4 A) and opens the form in a panel, full screen on phones. The button on the form says "Open ticket". A client with no tickets sees an empty state with the same button. Trade-off: one tap before typing.
  - **B.** Keep the form on the page but collapse it to a one-line bar ("+ Open a new ticket") that expands in place, above the list. Trade-off: no navigation to a panel, and the page still moves when it expands.
  - **C.** Keep today's layout and move the form below the list. Trade-off: no new part, and a new client does not find the form.
- **I2-I3.**
  - **A (Recommended).** `DataTable` with a sticky ticket column (C2 A). Columns: Ticket (number and subject), Status as a `StatusBadge` with client-readable names (neutral: New, Open, Closed; info: In progress; warning: Waiting for you), and Last updated ("2 h ago", full date on hover). On phones each ticket is a card (C7 A): subject first, status badge and last-updated underneath. A "Show closed" switch, off by default, keeps closed tickets out of the way. Trade-off: a "Waiting for you" tone needs the owner to say which statuses mean the client must act, see Out of scope.
  - **B.** As A without "Show closed". Trade-off: less to build, and the list grows for ever.
- **I4.** **A (Recommended).** Follow P1: "Download CSV" moves to a "⋯" menu on the list card. Trade-off: one more tap for the few who want it.
- **I5.** **A (Recommended).** When the contact can see company tickets, add a "Requested by" column (first name and initial); otherwise show nothing. Trade-off: none. Needs the owner's answer on who may see which tickets (Out of scope).
- **I6.** **A (Recommended).** `ErrorState` wording in plain English ("We could not send your request. Check your connection and try again.") that keeps what the client typed, and "Opening…" on the button while sending (C4, C6). Trade-off: none.

**Agreed (2026-12-17):** I1 A (list first; 'New ticket' opens a panel, button 'Open ticket'), I2-I3 A (DataTable, cards on phones, 'Last updated', 'Show closed' off by default; client status names mapped by behaviour: New, In progress, Waiting for you, Resolved, Closed), I4 A (CSV in ⋯), I5 A ('Requested by' only for contacts who see company tickets), I6 A.

## Ticket detail (/portal/tickets/:id)

**Used for:** following one ticket: the original request, replies from support, files, and the client's own reply. Opened from the list or from an email.

**Screens:**
- Dana (ticket #10001): [ticket-1280](../../../.triad/ui/review/portal/portal-ticket-1280.png), [ticket-390](../../../.triad/ui/review/portal/portal-ticket-390.png)
- Sam (ticket #10002): [ticket-1280](../../../.triad/ui/review/portal-limited/portal-ticket-1280.png), [ticket-390](../../../.triad/ui/review/portal-limited/portal-ticket-390.png)

**Works well:**
- The story reads top to bottom: title and status, "Original request", then replies, oldest first. Support replies have a blue tint, so the client's eye separates "them" from "me".
- Each note has the author and the time above it. The "← All tickets" link sits above the title.
- The reply form is one labelled box and a button, and the attachment card gives its limits up front (10 MB, the allowed types) and explains when files can no longer be added ("This ticket is closed…").
- Sam's page is the same and just as clear, which is the point.

**Issues:**

- **I1 (Confusing).** The Attachments card sits between the conversation and the reply box. The client's main task, replying, comes after a card about files, and a file goes in a different place from the reply it belongs to (C5).
- **I2 (Confusing).** Support replies are told apart from the client's own only by a blue tint. There is no word ("Support" or "You"), and the author is a staff member's full name. A colour-blind reader, or anyone reading in dark mode, cannot tell who wrote what (C8, accessibility).
- **I3 (Polish).** The status is a small grey tag after the title ("Open", "New"), not a `StatusBadge`. At 390 px it wraps under the title on its own line. It says nothing about what happens next: a client does not know whether "New" means "someone has seen this". (C8)
- **I4 (Polish).** The attachment hint lists every allowed extension in one string ("txt, log, csv, pdf, png, jpg, jpeg, gif, webp, doc, docx, xls, xlsx, ppt, pptx, zip, eml, msg"), which a client reads as a wall of jargon. "Choose File No file chosen" is the browser's own control, unstyled (C6).
- **I5 (Polish).** "Send reply" is pale and disabled until text is typed, with no hint why (C6). After sending, the reply appears with no confirmation. Notes show date and time with seconds (shell I4).
- **I6 (Polish, from the code).** An empty custom field is printed through `String(value)`, so a missing value could read "null". Field names are shown exactly as the staff named them. (S3)

**Proposals:**

- **I1.**
  - **A (Recommended).** Order: title and status, conversation, **reply box with an "Attach a file" button inside it**, then the attachment list (files already on the ticket). "Send reply" is the one filled button (C5 A). Trade-off: the form and the attachment card merge.
  - **B.** Keep the card, but move it below the reply box. Trade-off: smaller change, and a file still travels apart from its reply.
- **I2.** **A (Recommended).** Each note has a label before the author: "You" for the client's own, "Support team" for staff replies, and a small "from support" badge in tone with the tint. Trade-off: none. Whether to show a staff member's full name to clients is the owner's call (Out of scope).
- **I3.** **A (Recommended).** `PageHeader` with "← All tickets" above, "#10001 Front desk printer offline" as the title and the status as a `StatusBadge` beside it, with a one-line subtitle of the last update ("Updated 2 h ago"). Trade-off: none.
- **I4.** **A (Recommended).** "Attach a file (up to 10 MB)" as a styled button with a link "Which files are allowed?" that opens the list. Trade-off: one more tap for the rare client who needs the list.
- **I5.** **A (Recommended).** The button is always enabled and a required-field message appears under the box if it is empty (C6 A). After sending, a `Toast` says "Reply sent", and the new note is highlighted. Trade-off: none.
- **I6.** **A (Recommended).** Hide any custom field whose value is empty, and show true or false as "Yes" or "No" (already done). Trade-off: none.

**Agreed (2026-12-17):** I1 A (reply box with 'Attach a file' inside, then the files list), I2 A (labels 'You' and '<first name> (Support team)'; staff full names never shown), I3 A (status through the client status map), I4 A, I5 A, I6 A. On a closed ticket the reply box stays with the hint 'Replying reopens this ticket.' and attaching is allowed on that reply.

## Appointments (/portal/appointments)

**Used for:** seeing the visits booked for the contact's tickets: when, who is coming, and for which ticket.

**Screens:**
- Dana: [appointments-1280](../../../.triad/ui/review/portal/portal-appointments-1280.png), [appointments-390](../../../.triad/ui/review/portal/portal-appointments-390.png)
- Sam: [appointments-1280](../../../.triad/ui/review/portal-limited/portal-appointments-1280.png), [appointments-390](../../../.triad/ui/review/portal-limited/portal-appointments-390.png)

**Works well:**
- Visits are split into "Upcoming" (soonest first) and "Past 30 days" (most recent first), and each row shows the day, the time range, the technician's first name and a link to the ticket (from the code).
- Giving only the technician's first name is a sensible amount of staff detail for a client.
- The page is the same for Sam as for Dana.

**Issues:**

- **I1 (Confusing).** Both captures show only the empty state: a card titled "Appointments" under the tab "Appointments", saying "No appointments scheduled". It does not say what an appointment is or how one appears, so a client does not know if the page is broken or whether they should book something (C4).
- **I2 (Confusing, from the code).** The times are shown in the visitor's browser time zone with no zone named ("9:00 AM – 10:00 AM"). A client travelling, or working from a different zone than the provider, would misread when the technician arrives. (C9)
- **I3 (Polish, from the code).** Rows show "#10001 Front desk printer offline" as a link, and just the subject, or the word "Ticket", when the number is missing. "Ticket" alone says nothing. The row is a flex line that wraps awkwardly at 390 px, with the link under the time (C7).
- **I4 (Polish, from the code).** "Loading…" is bare text above everything (shell I5), and a failed list shows the raw error.

**Proposals:**

- **I1.** **A (Recommended).** An `EmptyState` line that explains: "No visits are booked. When a technician is scheduled for one of your tickets, it appears here." with the "Open a ticket" link beneath. Trade-off: none.
- **I2.**
  - **A (Recommended).** Show the zone after the time range only when the visitor's zone differs from the company's ("9:00 – 10:00 AM (Sydney time)"). Trade-off: needs the company's zone from the server, so the owner decides (Out of scope).
  - **B.** Always show the zone ("9:00 – 10:00 AM AEDT"). Trade-off: no new data, a little noise on every row.
- **I3.** **A (Recommended).** Each row is a card on phones (C7 A): the day and time range first, then "Technician: Terry", then the ticket link. If a number is missing, show "Ticket #" with the ticket's subject. Trade-off: none.
- **I4.** **A (Recommended).** Follow C4 A.

**Agreed (2026-12-17):** I1 A, I2 A (times in the company's zone, zone named only when the visitor's differs), I3 A, I4 A.

## Invoices (/portal/invoices)

**Used for:** seeing what the client owes and has been billed. **Dana only.** For Sam the tab does not exist, and typing the address sends Sam to Tickets with no message.

**Screens:**
- Dana: [invoices-1280](../../../.triad/ui/review/portal/portal-invoices-1280.png), [invoices-390](../../../.triad/ui/review/portal/portal-invoices-390.png)
- Sam: no screenshot. The capture row `portal-invoices-redirect` records that `/portal/invoices` lands on `/portal/tickets`.

**Works well:**
- One row per invoice with the number as a link, dates, total, balance and a status, which is what a client looks for. Money is right-aligned.
- An overdue invoice stands out in red, with the number of days ("25 days overdue").
- "Download account statement" is a useful extra in the right place.
- Sam never sees billing, and there is no dead tab.

**Issues:**

- **I1 (Broken, at 390 px).** The table is cut after "Due": the Total is clipped ("$2,") and the Balance and the status are off screen. Without the balance, the page does not say how much is owed. No shadow or hint shows there is more to the right (C2, C7).
- **I2 (Confusing).** The last column replaces the payment state with "25 days overdue". The invoice is partly paid (total $2,655.88, balance $2,605.88, so $50.00 was received), but the page says only "overdue". A client who paid part of it sees no sign that the payment arrived. The column has no header (C8, B2: a flag sits beside the value, never in place of it).
- **I3 (Polish).** Dates are "2026-11-06" (B6). Amounts have no tabular figures and sit with no gap between columns. A partly paid invoice has no way to show the amount paid (B1).
- **I4 (Polish).** Three download links ("Export invoices (CSV)", "Download account statement", and the invoice PDF on the next page) are plain text links in the card header and wrap to two lines at 390 px, next to the title (P1).
- **I5 (Polish, from the code).** An empty list says "No invoices yet." in a table cell. The card title "Invoices" repeats the tab name (shell I1).

**Proposals:**

- **I1-I3.**
  - **A (Recommended).** `DataTable` with a sticky Invoice column (C2 A). Columns: Invoice, Date, Due, Total, Balance, Status. Money through `Money`, right-aligned with tabular figures (B1 A). Dates "6 Nov 2026" (B6 A). Status as a `StatusBadge` with B2's words: Unpaid, Partly paid, Paid (success), Written off shown to clients as "Closed", plus "Overdue 25 d" as a danger flag beside it, never instead of it. On phones each invoice is a card: number and status, then Total and Balance. Trade-off: one more badge per row.
  - **B.** As A, but a total of "Balance due" above the table ("$2,605.88 due on 1 invoice") and no card layout. Trade-off: shows the one number clients want first, and the table still scrolls on phones. The owner can take the balance line with A.
- **I4.** **A (Recommended).** Follow P1. Trade-off: see P1.
- **I5.** **A (Recommended).** An `EmptyState` line ("No invoices yet. Your invoices appear here when we bill you.") (C4 A). Trade-off: none.

**For Sam (limited contact):**
- **I6 (Confusing).** Opening an invoice link someone forwarded, or a bookmarked address, lands silently on Tickets. Sam gets no message, and may think the portal broke.
- **I6 A (Recommended).** Keep the redirect and show a one-line `Toast` on Tickets: "You do not have access to invoices. Ask your account contact if you need it." Trade-off: the wording needs the owner's agreement (Out of scope).
- **I6 B.** Show a "No access" page at the same address with a link to Tickets. Trade-off: clearer, and a second page to maintain.
- **I6 C.** Keep it silent, as today. Trade-off: no change, and the confusion stays.

**Agreed (2026-12-17):** I1-I3 A with B's 'Balance due' line above the list (badges Unpaid / Partly paid / Paid with an 'Overdue n d' flag beside, cards on phones), I4 A, I5 A, I6 A (keep the redirect and show the toast).

## Invoice detail (/portal/invoices/:id)

**Used for:** reading one invoice's lines, tax and total, and downloading it as a PDF. **Dana only.** Not read from a screenshot: both captures are blank (see "Reading the screenshots"). Judged from the code.

**Screens:**
- Dana: [invoice-1280](../../../.triad/ui/review/portal/portal-invoice-1280.png), [invoice-390](../../../.triad/ui/review/portal/portal-invoice-390.png) (blank: only the tabs and "← All invoices" show)

**Works well (from the code):**
- A clear sentence sums it up: "Dated …, due …. Partly paid, balance $2,605.88." (but see I2).
- Lines show description, quantity, price and amount, then Tax and a bold Total row, with the table in its own scroll box (a 28 rem minimum).
- "Download PDF" is in the card header.

**Issues:**

- **I1 (Broken).** The page has no loading state. Until the data arrives there is nothing but "← All invoices", which is what the capture caught at both widths. A slow connection, or a failed request that the app does not show, looks like an empty page (C4).
- **I2 (Confusing).** The summary line is one run-on sentence: "Dated 2026-11-06, due 2026-11-21. Partly paid, balance $2,605.88." It gives the status but never says it is overdue, which the list does. It shows no payments received, and nothing about how to pay (B2, B6).
- **I3 (Polish).** The title is the number, "INV-2026-0001", with nothing else. "Qty" and "Price" are abbreviations, and "Tax" and "Total" are separate rows with no gap above the total (B1).
- **I4 (Polish).** "Download PDF" is a plain link to a file URL, not the portal's download helper, so if the download fails the client leaves the portal and sees the server's raw error in the browser (P1).
- **I5 (Polish, from the code).** At 390 px the line table scrolls sideways in its box, with no edge cue, and "Description" wraps (C2, C7).

**Proposals:**

- **I1.** **A (Recommended).** `Skeleton` blocks in the shape of the card while loading, and an `ErrorState` with "Try again" on failure (C4 A). Trade-off: none.
- **I2.**
  - **A (Recommended).** A summary strip above the lines with the facts as labelled pairs: Status (badge, with the "Overdue 25 d" flag), Date, Due, Balance due. A "Payments received" line when there are any. Trade-off: payments need to come from the server (the app does not return them today), so the owner decides (Out of scope).
  - **B.** Same strip without payments. Trade-off: no API change, and a client still cannot see what was paid.
- **I3.** **A (Recommended).** Title "Invoice INV-2026-0001" in a `PageHeader` with "← Invoices" above and "Download PDF" as the secondary action; columns "Quantity", "Unit price", "Amount"; a Total row with a top border (B1 A). Trade-off: none.
- **I4.** **A (Recommended).** Follow P1 (the shared download helper, with an inline error). Trade-off: see P1.
- **I5.** **A (Recommended).** `DataTable` with a sticky Description column and a scroll shadow (C2 A). Trade-off: none.

**Agreed (2026-12-17):** I1 A, I2 A (summary strip with payments received; the server adds payments to the portal invoice response), I3 A, I4 A, I5 A. Invoices stay read-only; the page shows 'Questions about this invoice? Contact us' with the support contact.

## Devices (/portal/devices)

**Used for:** seeing the company's computers, network equipment and servers with their warranty dates, so a client knows what will soon need replacing. **Dana only.** It shows only when the provider has published the company's devices and the contact is allowed to see them.

**Screens:**
- Dana: [devices-1280](../../../.triad/ui/review/portal/portal-devices-1280.png), [devices-390](../../../.triad/ui/review/portal/portal-devices-390.png)
- Sam: none. There is no Devices tab and no route.

**Works well:**
- It is a clear overview: four tiles (Devices, Expiring in 90 days, Out of warranty, Unknown date), a coverage bar and a table.
- Colour always comes with text: the badges say "Expires within 30 days", "Expired", "In warranty", "Unknown", and the bar has a screen-reader description of every segment.
- The honest "Unknown" for devices without a date, with the note "never guessed", is a good thing to tell a client.
- Device names are bold, and the table is a normal reading order.

**Issues:**

- **I1 (Confusing).** The same numbers show three times: in the tiles, in the coverage bar, and in a sentence over the table ("5 device(s) as of 2026-12-16: 2 with warranty ending in the next 90 days and 1 out of warranty"). "device(s)" is form-letter wording (S3).
- **I2 (Confusing).** The bar has no legend. A sighted reader sees red, amber, green and grey stripes and has to guess which is which from the tiles above (colours repeat the tiles' text colours, but the red and amber are close). Only a screen reader gets a description.
- **I3 (Confusing).** One thing has two names: the tile says "Out of warranty", the row badge says "Expired". "Expiring in 90 days" counts both devices ("within 30 days" and "within 90 days"), but the row badges split them (C8).
- **I4 (Broken, at 390 px).** The table is cut after "Make / model" (model names are clipped at the edge: "Dell OptiPlex 308"), so the Warranty ends column, the main point of the page, is off screen. Device names wrap in the middle ("FRONTDESK-/01", "CORE-/SWITCH") (C2, C7).
- **I5 (Polish).** "Type" shows the stored code in lowercase ("computer", "network", "server") (S3). Dates are "2027-01-11" and "as of 2026-12-16" (B6, C9).
- **I6 (Polish).** The page ends with the facts and no next step. A client who sees "Expired" has no hint about what to do ("Contact us to renew"), and a client who sees "Unknown" does not know that the provider can add a date.

**Proposals:**

- **I1-I2.**
  - **A (Recommended).** Keep the four tiles and the coverage bar (with a legend under it: Expired, Expiring within 90 days, In warranty, Unknown, each with its count), and drop the sentence over the table. Trade-off: one less sentence, and the screen-reader description stays.
  - **B.** Keep the tiles and the table, and drop the bar. Trade-off: simplest page, and the "how much of my fleet is covered" picture is gone.
- **I3.** **A (Recommended).** One word per state everywhere (S3 A, C8 A): Expired, Expiring soon (within 90 days, 30 days shown in the badge), In warranty, Unknown. The tile says "Expired" and "Expiring within 90 days". Trade-off: tile and badge wording are set once in `WARRANTY_LABEL`.
- **I4.** **A (Recommended).** `DataTable` with a sticky Device column and a scroll shadow (C2 A), and on phones a card per device: name, type and make, then the warranty date and its badge (C7 A). Trade-off: a second layout.
- **I5.** **A (Recommended).** Type through a label map ("Computer", "Network device", "Server") (S3 A), dates "11 Jan 2027" (B6 A). Trade-off: none.
- **I6.** **A (Recommended).** A short line under the table: "Warranty ended or ending soon? Contact us and we will help you renew." with the provider's contact if the owner supplies one (Out of scope). Trade-off: a line of copy for the owner to agree.

**Agreed (2026-12-17):** I1-I2 A (tiles and bar with a legend, sentence dropped), I3 A, I4 A, I5 A, I6 A (the line uses the new support email and phone).

## My details (/portal/me)

**Used for:** the contact checking their email address and editing their name, phone and title.

**Screens:**
- Dana: [me-1280](../../../.triad/ui/review/portal/portal-me-1280.png), [me-390](../../../.triad/ui/review/portal/portal-me-390.png)
- Sam: [me-1280](../../../.triad/ui/review/portal-limited/portal-me-1280.png), [me-390](../../../.triad/ui/review/portal-limited/portal-me-390.png)

**Works well:**
- A short form with labels above, the email greyed out and read-only, and a clear reason ("Contact us to change your email").
- After a save, a green "Saved" shows, and it clears when the client types again (from the code).
- It is the same for Dana and Sam, and fits at 390 px with no cut-off.

**Issues:**

- **I1 (Confusing).** "Contact us to change your email" does not say how. The portal shows no phone number or email address for the provider anywhere (C6).
- **I2 (Polish).** "Title" could mean Mr or Dr as well as a job. "Name" is the client's full name. A new client does not know whether what they enter is seen by the provider only or by the company.
- **I3 (Polish).** "Save" is a filled button that is always enabled, even before any change, and "Saved" is a green box under the form, not next to the button (A1, C6).
- **I4 (Polish).** The page is narrow (28 rem) at the left of a 56 rem card at 1280 px, which leaves half the card empty. It has no page title (shell I1).

**Proposals:**

- **I1.**
  - **A (Recommended).** "To change your email address, contact {provider}" with the provider's email or phone as a link, from company details the owner provides. Trade-off: needs a contact detail from the server (Out of scope).
  - **B.** Keep the sentence and add "…by emailing the person who set up your account." Trade-off: no new data, and still no address.
- **I2.** **A (Recommended).** Rename "Title" to "Job title" and add one line under the form: "Your provider uses these details to contact you about your tickets." Trade-off: a line of copy.
- **I3.** **A (Recommended).** Follow A1 and C6 A: "Save" always visible and disabled until something changes, with `SaveStatus` ("Saved" or "Could not save") beside it. Trade-off: none.
- **I4.** **A (Recommended).** `PageHeader` "My details", with the form in a card sized to the form (shell I1 A). Trade-off: none.

**Agreed (2026-12-17):** I1 A (new 'Support email' and 'Support phone' in Settings › General company details, shown here, in a portal footer and on Devices), I2 A, I3 A, I4 A.

## P1. Downloads (proposed here, agreed before the pages)

**Today:** four portal pages offer a file, each differently.
- **Tickets:** "Export tickets (CSV)" in the card corner, through the portal's download helper. On failure it shows an inline message.
- **Invoices:** "Export invoices (CSV)" (same helper) and "Download account statement" (a plain link to a PDF URL).
- **Invoice detail:** "Download PDF" (a plain link).
- **Devices:** "Export devices (CSV)" (helper).

The plain links leave the portal on failure and show the server's raw error. The helper's messages are in plain English ("Export failed: your session may have expired. Sign in again and retry.") but sit beside the title and wrap on phones. Nothing tells the client the file is on its way after a click.

- **A (Recommended).** One download pattern. Files that belong to the page's main purpose (an invoice's PDF, the account statement) are a secondary button in the `PageHeader` actions, with the format in the label ("Download PDF"). Exports (CSV) move into a "⋯" menu on the list. Every download goes through the portal's helper: the button shows "Preparing…" while it works, and an inline message with "Try again" appears under the header if it fails. Trade-off: the PDF links move onto the helper, and the CSV exports are one tap further away.
- **B.** As A, but every file stays a text link in its card header, as now, and only the failure handling is shared. Trade-off: smallest change, and the headers still wrap at 390 px.

**Agreed (2026-12-17):** A.

## Out of scope: needs a separate decision

These are about what a client may see or do, figures that need a second look, and sign-in. They are not UI design, so no proposal above depends on the answer unless it says so.

**What a client may see or do**
- **Whose tickets a contact sees.** The API returns `can_see_all_tickets` per contact, but the portal does not show which applies. In the seed, Dana (billing contact) sees only ticket #10001 and Sam sees only #10002. Is that the intended rule? It decides Tickets I5 ("Requested by" column).
- **Staff names.** Ticket replies show the support person's full name ("Ada Admin"). Should clients see first name only, as appointments do, or "Support team"? It decides Ticket detail I2.
- **Reply on a closed ticket.** The page hides file upload on a closed ticket but still shows the reply box. Does a client reply reopen it, or should the box go?
- **Billing.** Invoices and the statement are read-only: there is no way to pay, dispute or ask a question from an invoice. Is "contact us" enough, or is a "Pay this invoice" or "Ask about this invoice" action wanted? It would be a new feature, so it is not proposed here. The Invoice detail summary (I2) would also like "payments received", which the server does not return today.
- **Who sees Invoices and Devices.** The limited contact is sent to Tickets with no message. The wording of a "no access" notice (Invoices I6) belongs to the owner, as does whether Sam should be told whom to ask.
- **Which statuses mean "waiting for you".** Tickets I2-I3 proposes a "Waiting for you" tone. Which of the provider's ticket statuses does it cover? Which status names are safe to show a client (internal ones such as "Waiting on vendor" or "Needs triage" may not be)?
- **Provider contact details.** My details I1, Devices I6 and Sign-in I1 would use the provider's name, email or phone. The company name is returned only after sign-in. Showing it on the sign-in page means adding it to the public login-options response (an API change).
- **Appointment time zone.** Times show in the visitor's browser zone. Should they show in the company's zone, with the zone named (Appointments I2)?

**Figures that look wrong or odd**
- **Invoices, row INV-2026-0001 (page and value).** Total $2,655.88, balance $2,605.88, "25 days overdue". The $50.00 difference is a payment that the list never mentions (Invoices I2). The amounts agree with each other, so this is a display gap, not a wrong figure.
- **Dates near midnight.** Devices says "as of 2026-12-16" and the overdue count is worked out from the same day, while ticket notes in the same session show "12/17/2026, 2:31 AM" (the visitor's clock). So two dates a day apart appear in one visit. The server's date is probably the company's time zone, and the stamps the visitor's. Which one should a client see?
- **Sign-in 404.** At 1280 px the signed-out page logs one 404 for a resource the checker did not name, and it did not repeat at 390 px. It shows nothing on screen, and the cause is unknown (possibly a missing icon or a stale request). It is for a developer, not a design decision.

**Sign-in, sessions and email**
- **Link lifetime.** The page says the link "expires in a few minutes". What is the real lifetime? Sign-in I3 would state it.
- **Resending.** The button can be pressed again straight away. Is a limit on repeated link emails wanted? The 30-second wait proposed in Sign-in I3 is on the page only, so it limits no one.
- **Session length and Sign out.** There is no "Sign out everywhere", no session timeout notice, and nothing tells the client how long they stay signed in. Is that wanted?
- **Microsoft sign-in.** Judged from the code only. The denied notice tells the client to "ask your IT contact", and the confirm notice says a link was emailed. Both are about account linking, which is a security question. The owner decides the wording with whoever runs sign-in.
- **Email content.** The sign-in email and the ticket emails that bring a client to the portal are not part of this review.

**Owner decisions (2026-12-17):**
1. Which tickets a contact sees stays the per-contact "company tickets" switch staff set; the portal shows "Requested by" when it is on.
2. Staff appear to clients as "<first name> (Support team)"; full names are never shown.
3. Client status names come from each status's behaviour (New, In progress, Waiting for you, Resolved, Closed), never the internal name.
4. Invoices stay read-only (no pay or ask action now); the page points to the support contact.
5. Limited contacts reaching Invoices or Devices see a toast: "You do not have access to invoices. Ask your account contact if you need it." (devices wording to match).
6. New company settings "Support email" and "Support phone" feed the portal footer, My details, Devices and Invoice detail; the company name and support contact are added to the public login-options response.
7. All portal dates and times use the company's time zone; the zone is named only when the visitor's differs.
8. Sign-in link lifetime (15 min) and the existing 3-per-hour cap stay; the page states the lifetime. A client reply keeps reopening a closed ticket and the page says so.
9. Session length, sign-out-everywhere and email content are not changed in this phase.
