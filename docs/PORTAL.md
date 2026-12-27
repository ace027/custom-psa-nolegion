# Client portal

A small, separate site at `/portal` where a client's people can open and follow tickets and, if they are
billing contacts, see invoices and download PDFs and an account statement. It is **off until you turn it
on** (Settings > Client portal) and needs the mailbox configured, because sign-in links are emailed.

## Who gets in
- Only a **contact you have given portal access** (Organizations > contact > *Give portal access*). Giving
  access is **admin-only** (`portal:manage`); anyone who can edit contacts can *remove* it.
- The contact needs an email address. An email address can have portal access for **one client at a
  time** (the sign-in link names no organization, so the database enforces this).
- **Changing the email of a contact with portal access is admin-only** too. The change signs them out, cancels
  unused sign-in links, unlinks their Microsoft account and turns off signing quotes and the security page until an admin allows it again.
- Contacts see **their own tickets**. Tick *See all company tickets* (admin) for a manager who should see
  every ticket their company has opened.
- **Invoices, credit memos, their PDFs and the statement are for contacts marked as billing contacts only.** Drafts and
  voided invoices or memos are never shown.
- **Proposals** (reading, signing and declining quotes) are only for contacts an admin allowed to sign
  (`portal_quotes`). Being a billing contact is not enough. See [QUOTING.md](QUOTING.md).
- **Security** (`GET /portal/security`) needs two switches, both off at first and both for admins only: published
  for the client (Security page, filtered to that client) and allowed for the contact (`portal_security`). It shows
  how many devices have each problem and how many could not be checked, the score, and what we do not measure. It
  never names a device. Every view is in the audit log. The same contacts can download the client's security
  reports (`GET /portal/security/reports`), and every download is logged.

## Appointments page
Signed-in contacts get an **Appointments** tab (`/portal/appointments`, backed by `GET /api/v1/portal/appointments`).
It lists upcoming appointments first (soonest first), then past ones from the last 30 days, each with the
date, the time range, the technician's **first name** and a link to the ticket. With none it says "No
appointments scheduled".
- **Visibility rule:** only appointments that are `scheduled` and marked client-visible, on tickets the contact
  may already see (their own, or the whole company's with *See all company tickets*). Cancelled appointments,
  notes, cancel reasons, the tech's email and internal ids are never returned.

## How signing in works (no passwords)
1. The person enters their email at `/portal`. The answer is always the same ("if that address has portal
   access, a link is on its way"), so the form cannot be used to find out who has access.
2. If it matches, the worker emails a link. It is **single use**, valid **15 minutes**, stored only as a hash,
   and carries its token in the URL *fragment* (`#token=...`) so it is not sent to servers, logs or
   referrers. Opening the page redeems it with a POST (so mail scanners that prefetch links cannot use it up).
3. A portal session cookie (`psa_portal`, HttpOnly, SameSite=Lax, Secure in production) lasts 8 hours.
   Every request re-checks that the contact and client are still active and portal access is still on, so
   removing access, archiving the contact or client, or switching the portal off ends sessions immediately.
- **Sign in with Microsoft** is offered too when configured: contacts of a client whose Entra tenant id
  is set on the organization can sign in with their work account instead of a link. Setup, matching rules
  and the denial reasons are in [PORTAL_SSO.md](PORTAL_SSO.md). Links keep working for everyone.
- Limits: at most 3 links per contact and 20 per IP per hour; 20 new tickets and 50 replies per contact
  per day. Sign-in requests, sign-ins, failures and denials are all in the audit log (`portal.*`).

## What keeps clients apart
- The portal principal is scoped to exactly one organization in the application **and** in PostgreSQL
  row-level security, the same backstop as staff data. A ticket or invoice from another client looks
  exactly like one that does not exist (404).
- Only customer-visible information leaves the building: never internal notes, assignees, SLA clocks, time
  entries, product costs or other clients' data. Staff and portal sessions are separate cookies and tables;
  neither works on the other's API.
- Everything a client does is recorded (`portal.ticket_create`, `portal.ticket_reply`) with the contact id.

## Attachments, self-service and exports
- **Attachments:** on a ticket they can see that is not closed, a contact can attach a file
  (`POST /portal/tickets/{id}/attachments`, JSON `{filename, content_base64}`). The size cap is the same as
  for emailed attachments (`MAX_ATTACHMENT_BYTES`, 413 above it); empty files and bad base64 are 422; only common
  document, image, archive and text types are accepted (415 otherwise); a closed ticket is 409; at most 20
  uploads per contact per hour (429). Path components in the filename are stripped. Downloads are always
  `application/octet-stream`, `nosniff`, as an attachment. The portal lists and serves only files uploaded
  through the portal on tickets the contact may see; emailed attachments stay internal. Staff see portal
  uploads in the ticket's attachment list with `source: portal` and the uploader's name. Audited as
  `portal.attachment_upload`.
- **Self-service:** `PATCH /portal/me/contact` changes the contact's own name, phone and title. Email is rejected
  (422). Audited as `portal.contact_update` with before/after values.
- **CSV export:** `GET /portal/export/tickets.csv` (their visible tickets), `invoices.csv` (billing contacts)
  and `devices.csv` (designated contacts on a published client), newest first, at most 10,000 rows, cells that
  start like a spreadsheet formula are neutralised. Audited as `portal.export` with kind, row count and whether it was truncated.
  A longer list is cut at the 10,000-row cap and the response carries `X-Export-Truncated: true` (`false` otherwise).
- **Client status labels:** `status_name` is a fixed client wording by status behaviour (New, In progress,
  Waiting for you, Resolved, Closed; unknown behaviour reads "In progress"), never the admin-chosen status name.
- **Staff first names:** note authors from staff are the first word of their display name ("Support" when the
  user is missing). Full names are never returned.
- **`requested_by`:** on ticket rows, "First L." of the ticket's contact, only for contacts with
  `portal_org_tickets`; `null` for everyone else.
- **Support contact:** admins set `support_email` and `support_phone` in settings (empty string clears). They
  come back in `GET /portal/me` and the public `GET /portal/login-options`.
- **Time zone:** `GET /portal/me` returns the company `timezone` so the portal shows times in it.
- **Login options (public):** `GET /portal/login-options` returns only `sso`, `company_name`, `support_email`,
  `support_phone` and `link_minutes` (how long an emailed sign-in link works). Nothing contact-specific.
- **Invoice payments:** `GET /portal/invoices/{id}` lists `payments` (`received_on`, `amount_cents`), oldest
  first; voided payments and voided applications are left out.

- **Type of request:** `GET /portal/ticket-types` lists the ticket types a client may choose on a new ticket: active
  types with at least one field marked *Show to client*, by name, with only those fields. `POST /portal/tickets` takes
  `type_id` and `custom_values`; required client fields are enforced. A required field that is not shown to clients
  does not block them: staff are asked for it when they next save the ticket's type and fields.

## Decisions worth a second look
- Tickets opened in the portal appear in your normal unassigned queue (source *portal*); nobody is emailed
  about them unless an automation rule on `ticket.created` notifies someone (docs/AUTOMATION.md).
- A client's reply reopens a waiting/resolved/closed ticket, exactly like an emailed reply.
- No online payment (payments are still recorded by hand). Contacts can edit only their own name, phone and title; email and access flags stay staff-only.
- Someone who controls the mailbox of a portal contact can sign in as them. That is the same trust
  model as email replies to tickets; keep portal access to people whose mailboxes you trust.
- A sign-in request from a known address does slightly more work than one from an unknown address, so
  response *timing* could in theory hint at whether an address has access. The content never does.
