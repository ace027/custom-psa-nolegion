# Backlog

Ideas that are not in scope for the current phase. Nothing here gets built without approval.
When an item ships, take it off this list; what was built is described in the other docs.

- Parity roadmap to replace Autotask/Halo/ConnectWise (proposal, not approved): docs/PARITY_ROADMAP.md
- vCISO platform: Phase 1 (device and warranty inventory) is built; Phases 2 to 5 are hand built from our own RMM and PSA data (no ConnectSecure or Compliance Scorecard): docs/VCISO_PLAN.md
- Warranty follow-ups: warranty-expiry alert emails, Hudu *Expiration* entries as a warranty source, per-device notes, bulk override, a refresh-planning summary for the portal, retire-after-days setting in the UI
- Quoting follow-ups: survey photos, offline mode, e-signature / portal acceptance, visit as a ticket/calendar entry, custom uplift factors, import survey from Hudu, quote pipeline reporting, survey fields beyond notes (email platform, printers, phone system, compliance needs)
- Portal follow-ups: online card/ACH payment
- Integrations: Microsoft 365 sync (users and licences)
- Security features: compliance evidence tracking, vCISO reporting
- Malware scanning on Azure (`deploy/azure` has no ClamAV container yet, so it is off there; it needs about 3 GB of memory, which costs money) and for expense receipts
- Entra group to role mapping
- Multiple business-hours calendars (per client or per priority)
- Custom ticket workflows: rules for which status may follow which (named statuses are built)
- Ticket split, and moving notes in a merge (links and close-as-duplicate are built; notes and time stay where they were written)
- Ticket templates: a new ticket pre-filled from a saved one (canned responses are built)
- Rendering (sanitized) HTML email bodies and inline images
- Multiple inbound mailboxes mapped to queues
- Delta-query mail sync (current design: poll unread in Inbox)
- Notifications: daily digest (Teams webhooks, new-ticket alerts by automation rule, and escalation on SLA breach are built)
- Auto-send after a set delay with a per-client opt-in (currently every notice needs approval)
- Statement and reminder history per client on the client page
- Bank/CSV import to speed up recording payments; batch deposits
- "Paid" stamp / running balance on a re-issued copy of the invoice PDF
- Payment terms exceptions (per-invoice due date override)
- Sales tax by jurisdiction / multiple tax rates per client
- Configurable invoice number format; invoice PDF branding/logo
- Per-user quantities on agreements populated from Microsoft 365 (the quantity field is the hook)
- Report follow-ups: margin on products, revenue by cash received, replaying past agreement quantity changes, invoice line-item CSV, charts
- Minimum billable time per entry
- Outbound email threading by real headers (`In-Reply-To`/`References`): Graph `sendMail` only allows `x-` headers, so this needs the createReply flow and a live tenant to test. Today replies thread by the `[#number]` subject tag.
- One-off "recalculate open tickets" button after adding holidays (existing due dates are intentionally left alone).
- CSAT: editable survey email wording; notify staff on a low rating; per-technician and per-client satisfaction reports; resend a survey on request
- Sort the ticket list by a custom field value (filtering is built)
- Merge-style combined view of a duplicate's notes
- Expenses: mark expenses "reimbursed" (paid) so a payroll export cannot repay one; removing a wrongly uploaded receipt (receipts are append-only today); per-category GL codes; receipt OCR; a billing user's view of billable expenses
- Timesheets: an admin's page to view and fix another person's week; reminders for unsubmitted weeks; overtime / pay-period rules (the CSV gives actual hours per day only)

- Credit memo PDF and a client-portal view of credit memos (credit memos and refunds themselves are built).

- Late fees (built, applied by hand): no automatic apply, no fee on a schedule other than the per-invoice cap, no per-client override of the rule, no late-fee tax option (fees are non-taxable). Add only if asked.
