# Billing: how it works and how to run it

## The rules (these are tested; change them only deliberately)
1. **Money is integer cents everywhere.** No floating point in billing code, the API or the database.
2. **Time**: billable minutes = actual minutes **rounded up** to the billing increment (Settings; default 15), fixed on each time entry when it is logged. Non-billable entries bill 0.
3. **Each invoice line**: `amount = round(quantity x unit price)`, then `tax = round(amount x tax rate)`. Ties round **half up, away from zero**, so a credit is the exact mirror of a charge. Tax is computed **per line on the rounded amount**.
4. **Invoice totals are plain sums of the lines** (subtotal = sum of amounts, tax = sum of line taxes). The invoice can never disagree with its own lines by a penny. (A single tax calculation over the whole subtotal could differ from the sum of line taxes by a few cents; the per-line rule is the one we follow.)
5. **Tax rate is a snapshot on the line** (basis points; 825 = 8.25%). Changing a client's rate later never changes existing drafts or finalized invoices. Each client has one rate, and optionally a second one for **products** (product charges, purchase-order lines and billed expenses); with no second rate, everything uses the first. A line is taxed if its source is marked taxable (agreement / product / work type). Manual lines, credit memo lines and edits to any draft line choose between no tax and the client's rates, never a typed rate. An invoice or credit memo PDF that mixes rates shows the tax for each one.
6. **Finalized invoices are immutable**, enforced by database triggers as well as the app. Corrections = **void and reissue**, or a **credit line** (negative manual line) on the next invoice.
7. **Invoice numbers** are `INV-YYYY-NNNN` unless you change the format, gap-free, assigned only at finalize. The year comes from the invoice date. A voided invoice keeps its number (never reused).
8. **A month can be run once.** Only one non-cancelled billing run per month can exist, so an agreement period cannot be billed twice. (A database rule also forbids two live invoice lines for the same agreement and month.)
9. **Time and product charges are locked onto an invoice line** the moment they are invoiced (time entries can no longer be edited or voided). Removing the line, or voiding the invoice, releases them to be billed again.
10. **Snapshots**: at finalize, the client name/address, your company details and payment terms are copied onto the invoice, so editing them later never rewrites history.
11. **Block hours** (agreement type `block`): a fixed monthly price (quantity always 1) that includes a number of hours, stored as minutes and a positive multiple of the billing increment. The price bills every month whatever the use.
    - **What it covers**: the client's billable time with a work date inside the run month that is attached to this block or to **no agreement**, except work types marked **Not covered by blocks** (Billing > Rates), which always bill normally. Time attached to any other agreement never draws the block down. Unbilled time from earlier months bills normally.
    - **Order**: time is drawn in work-date order, then by time entry number. An entry that crosses the end of the block is **split by minutes**: the covered part goes on the block, the rest bills as overage.
    - **Overage** bills as ordinary time lines (ticket + work type, the client's rate override or the work type rate, work type taxability).
    - **Unused hours expire** at month end by default (rollover `expire`). See rule 13 for rolling them over.
    - **Mid-month start or end**: the price gets the usual proration credit line, and the included minutes are prorated by the same calendar days, `block_minutes x covered_days / days_in_month`, **rounded down** to the billing increment.
    - **One block per client at a time**: a block agreement whose dates overlap another block of the same client is refused.
    - **Only the monthly run uses blocks**: a one-off invoice leaves covered time from a block month for the run. Voiding the run's invoice releases the time and what it drew from the block.
12. **All-inclusive flat agreements** (type `flat` with *all-inclusive* on; phase 17): time attached to the agreement is recorded and costed but **never billed**: no time lines on the run, a one-off invoice or *Add unbilled*, and it never draws a block down. The client pays the flat fee only. Unattached time, and time attached to a flat agreement that is not all-inclusive, bills as T&M exactly as before.
13. **Block rollover** (block agreements; `rollover` = `expire` (default) or `roll`, optional `rollover_cap_minutes`). Carried-in minutes are **computed, never stored**:
    - `expire`: carried in = 0 (unused minutes are lost at month end).
    - `roll`: walking the months from the agreement's start, `carried_in(M) = min(cap, max(carried_in(M-1) + included(M-1) - used(M-1), 0))`; no cap means no `min`. `included` is the month's (prorated) included minutes from rule 11.
    - **used(M)** counts only the block minutes drawn in the month's **finalized** run (on the client's live invoice that bills this block). Only months the client was **billed** for count: a month with no finalized run billing this block on a live invoice (before the PSA was used, still draft/reviewed, cancelled, or its invoice voided) neither accrues nor uses minutes, so it carries nothing. An agreement that started long before its first run therefore starts with nothing carried. **Voiding** an invoice removes that month from the carry, so the next run reflects it; a run already drafted must be cancelled and run again to see it.
    - The run month can draw `carried_in + included` minutes; carried minutes are used first. Overage bills exactly as before. The block line shows it: "Retainer: 14 h included (incl. 4 h carried over), 6 h used".

## What goes on a monthly run
For each client, one **draft** invoice containing:
- **Agreements** in force at any point in the month: `unit price x quantity`, **as the quantity is on the day you start the run**. **Proration**: an agreement that starts or ends mid-month is billed as the full-month line plus a separate negative `proration` line for the calendar days not covered: `-round_half_up(quantity x unit price x days_not_covered / days_in_month)`, taxed at the same rate as the agreement. Starting on the 1st or ending on the last day creates no credit. Quantity changes *within* a month are not prorated; edit the draft. Example: 10 users x $150.00 from 15 Oct = $1,500.00 - $677.42 (14 of 31 days) = $822.58.
- **Billable time** logged up to the end of the month, grouped by ticket and work type, at the client's hourly rate override or the work type's default rate.
- **One-off product charges** dated up to the end of the month.
- **Billable expenses and mileage** dated up to the end of the month (see below).

**Never billed silently at $0:** a work type with no hourly rate leaves its time **unbilled** and adds a warning to the run. Fix the rate (Billing > Rates), then use *Add unbilled time and charges* on the draft.

### Billable expenses and mileage (phase 2C)
A billable expense becomes an ordinary **product** line (quantity 1) the same way a one-off charge does, so freezing, tax and voiding behave identically.
- Line price = cost + markup, the markup rounded half up to a cent: cost 12,345 c at 1,500 bp = 12,345 + 1,852 = **14,197 c**.
- Tax is per line on that rounded price at the client's rate when the expense is marked taxable: 14,197 c at 825 bp = **1,171 c**, line total 15,368 c.
- Mileage = miles x the rate copied from Settings when entered (67 c/mile: 37.5 mi = 2,513 c; 12.35 mi = 827 c; 0.5 mi = 34 c), billed at cost unless a markup is set.
- Pulled by the same generation as time and charges (dated on or before the run end, not voided, not already invoiced). Timesheet approval does **not** gate it. Voiding the invoice or deleting the draft line releases the expense. The person is reimbursed the cost, never the marked-up price.

## The monthly procedure
Billing > Monthly runs
1. **Start billing run** for the month (the current or next month; "in advance" is normal).
2. Read the **warnings** at the top of the run, then open each invoice: check quantities (users/devices changed?), mid-month changes, credits owed. Edit lines, add manual lines, remove lines, add a memo. Use the PDF download to see exactly what the client will get.
3. **Mark reviewed.** *Any* later change to a draft in the run undoes the review, so what you finalize is what you reviewed.
4. **Finalize all invoices.** All-or-nothing: if any invoice can't be finalized (e.g. a negative total), nothing is finalized and no numbers are used. Fix it and try again.
5. Send the invoices: prepare an email for each client and approve it, or let opted-in clients get theirs automatically (see the email sections below).

Made a mistake before finalizing? **Cancel run**: its drafts are discarded, all time and charges are released, and the month is free to run again.
Made a mistake after finalizing? **Void** the invoice (a reason is required), then create a one-off invoice (Billing > Invoices > New one-off invoice) to reissue. The month stays "run"; you never run it twice.

## One-off invoices
Billing > Invoices > *New one-off invoice for*: a draft that pulls in the client's unbilled time and product charges up to today; add manual lines as needed; finalize it. Use this for projects, hardware sales between runs, and reissuing a voided invoice.

## Where each thing is set
| What | Where | Who |
|---|---|---|
| Company name, address, invoice footer | Settings > Invoicing | admin (needs `config:manage`) |
| Logo on invoices and credit memos | Settings > General > Logo | admin. A finalized invoice keeps the logo it was issued with; statements and quotes do not show one yet |
| Invoice number format, next number | Settings > General > Invoice numbers | admin. `{NNNN}` is the number, `{YYYY}` or `{YY}` the year. With a year it restarts each January, without one it never does. It needs a letter, is saved in upper case, and the next number can only go up |
| Business time zone, billing increment | Settings | admin |
| Hourly rate and taxability per work type | Billing > Rates | admin, billing |
| Client payment terms, tax rates, rate overrides | Organization page > Billing | admin, billing |
| Agreements (per user / per device / flat / block hours with included hours) | Billing > Agreements | admin, billing (unit price and monthly amount are withheld from roles without `invoice:read`; they see the coverage) |
| Work types *Not covered by blocks* | Billing > Rates | admin, billing |
| Product catalog (price, cost) | Billing > Products | admin, billing (cost is hidden from other roles) |
| Sell a product on a ticket | Ticket page > Parts and products | admin, tech, billing |
| Review / finalize runs, finalize or void invoices | Billing | admin, billing |

## Worked example
Client tax rate 8.25%; agreement "Managed Services" 12 users x $12.00 (taxable); 0.5 h After-hours at $225.00 (labor not taxable); a $10.00 credit:

| Line | Amount | Tax |
|---|---|---|
| Managed Services: 12 users x $12.00 | $144.00 | $11.88 (8.25% of 144.00) |
| Ticket #10001 (After hours), 0.5 h x $225.00 | $112.50 | - |
| Goodwill credit | -$10.00 | - |
| **Subtotal $246.50, tax $11.88, total $258.38** | | |

### Worked example: block hours
"Retainer" block at $1,000.00/month including 10 h (600 minutes); the client's labor rate is $150.00/h; no tax. 12.5 h of covered time is logged in October:

| Line | Amount |
|---|---|
| Retainer (block, 10 h included) | 100,000 c ($1,000.00) |
| Overage time, 2.5 h x $150.00 | 37,500 c ($375.00) |
| **Total** | **137,500 c ($1,375.00)** |

- **Straddling entry**: 9.0 h of the block is already used when a 1.5 h entry comes next (by work date). It is split: **1.0 h covered** by the block, **0.5 h overage** = 0.5 x 15,000 = 7,500 c. The entry records 60 covered minutes.
- **Not covered by blocks**: an entry of a work type with that flag never draws on the block; it bills at its normal rate even when block hours are left.
- **Mid-month start**: the block starts 15 Oct (17 of 31 days covered). Included minutes = 600 x 17/31 = 329.03 -> rounded **down** to the 15-minute increment = **315 min = 5.25 h**. The price follows the usual proration: 100,000 c - round_half_up(100,000 x 14/31 = 45,161.29) = 100,000 - 45,161 = **54,839 c**.

### Worked example: block rollover
"Retainer" as above (10 h a month from 1 Jul), rollover `roll`, $150.00/h overage, every run finalized:

| Month | Carried in | Available | Used | Overage | Invoice |
|---|---|---|---|---|---|
| Jul | 0 | 10 h | 6 h | - | 100,000 c |
| Aug | 4 h | 14 h | 0 h | - | 100,000 c |
| Sep | 14 h | 24 h | 25 h | 1 h x 15,000 = 15,000 c | 115,000 c |

- **With a 2 h cap** (`rollover_cap_minutes` = 120) and nothing used in July: August carries min(120, 600) = 120 min (12 h available). August uses 11 h, so September carries min(120, 120 + 600 - 660 = 60) = **60 min** (11 h available).
- **Voiding July** (when July used all 10 h): July's used drops to 0, so August (cancelled and run again) carries **10 h**, 20 h available. July's released time is prior-month time and bills as ordinary overage on August: 10 h x 15,000 = 150,000 c.
- **Mid-month start** (15 Jul): July includes 5.25 h (rule 11); unused, it carries into August: 15.25 h available.

## Project billing
A project is billed in one of two modes, `fixed_fee` or `tm` (time and materials). Mode, fee and the taxable flag cannot change after the project is approved.

**Approved by the owner 2026-10-21 (PRF-002):**
1. **Fixed fee is billed 100% up front.** Once the project is approved, the whole fee is billed as one invoice line. Extra time is never billed.
2. **T&M is billed at the existing rates and rounding, and the total billed is capped at the project budget.** Time over the cap is written off at our cost.
3. **Tax and deposits are the same as normal invoices.**

**Assumed, confirm in Phase 15** (stated to the owner, not yet confirmed):
- Milestones (project phases) track progress only and are never billed.
- Project time never draws down block hours.

### When the fee is billed
The fee line is added to the next monthly billing run after approval, or immediately with "Bill fixed fee now", which creates a draft one-off invoice holding only that line. A fee is billed once. Voiding the line or its invoice releases the fee (and the time covered by it) so it can be billed again. The line is kind `project`, quantity 1, unit price = the fee, taxed at the client's rate only if the project is marked taxable (default no), described "Project: <name> (fixed fee)".

### Time on project tickets
Time on tickets that belong to a project is never billed by the normal time pull or by block hours; the project rules below handle it. Time on a draft project, or one cancelled before approval, stays unbilled.
- **Fixed fee**: time through the run end is attached to one $0 `project` line per project ("<h> h covered by the fixed fee"), which marks it billed so it never bills twice.
- **T&M**: the cap algorithm below.

### The T&M cap, in plain words
Work in pre-tax cents. Billed so far = the sum of the project's non-voided lines on non-voided invoices. Remaining = budget minus billed so far, never below zero (a budget changed after approval is used as it stands). Take the project's unbilled time grouped by ticket number, then work type, and price each group exactly as a normal time line.
- If the group fits in what remains, bill it as a normal time line and reduce what remains.
- If only part fits, bill one line, quantity 1, priced at exactly what remains, with the description ending "(capped at the project budget)"; nothing remains after it.
- If nothing remains, the group's time is attached to one $0 `project` line ("<h> h over budget, not billed").

Every entry is linked to the line it landed on. A work type with no rate leaves its time unbilled, with the usual warning.

Expenses and product charges on project tickets bill normally and are outside the cap.

### Worked example
Remote work at $150.00/h, untaxed; budget $1,000.00.

| Run | Time | Billed | Remaining |
|---|---|---|---|
| 1 | 4 h | 600.00 | 400.00 |
| 2 | two tickets, 2 h each | 300.00, then 100.00 (capped at the project budget; full price would be 300.00) | 0.00 |
| 3 | 3 h | $0.00 over-budget line | 0.00 |

Total billed: 600.00 + 300.00 + 100.00 + 0.00 = **1,000.00**.

## Payments and receivables
**An invoice's balance is never stored on the invoice** (finalized invoices are frozen). It is always
`invoice total - payments applied - write-offs`, worked out from the records below.

| Record | What it is | Can it be edited? |
|---|---|---|
| **Payment** | Money received from a client: amount, date, method (check/ACH/card/cash/other), reference | No. Void it (reason required) and record it again |
| **Application** | The part of a payment that pays a particular invoice | No. Undo it (reason required); the money returns to the payment as credit |
| **Write-off** | An uncollectible balance you give up on, with a required reason | No. Reverse it (reason required) |

Rules (enforced by database triggers as well as the app, including under simultaneous requests):
- A payment can be **split across several invoices** and can be **partial**; whatever is not applied stays as **credit** on the client's account, to be applied to a later invoice.
- Money can only be applied to a **finalized** invoice **of the same client**, never more than the invoice's remaining balance, and never more than the payment's unapplied amount.
- An invoice with payments or write-offs on it **cannot be voided**: undo those first (so nothing is ever left pointing at a void invoice).
- A payment cannot be dated in the future (your business time zone). Leave the date blank for today.
- Voiding a payment undoes all of its applications: the invoices it paid become open again.

Invoice payment status: **unpaid** (nothing received), **partial**, **paid** (balance 0), **written off**
(balance 0 after a write-off). **Overdue** = balance > 0 and past the due date.

**Receivables** (Billing > Receivables) groups open balances by client into Current (not yet due),
1-30, 31-60, 61-90 and 90+ days **past the due date**, and shows each client's unapplied credit. The
Billing tab shows how many invoices are overdue. Filter the Invoices list by Payment (owes money /
overdue / nothing paid / paid).

Recording a payment: Billing > Payments (or *Record payment* on an invoice or a receivables row).
Pick the client, enter the amount, then *Auto-apply, oldest first* or type amounts per invoice; the
form tells you how much will be kept as credit. To use credit later: Payments > details > *Apply credit*.

**Import from bank** (Billing > Payments): choose the CSV your bank gives you. The PSA lists the deposits and suggests a client and invoice from the invoice number, client name and amount. Only strong matches start ticked (an invoice number, or name plus exact amount, for one invoice). You check the list and confirm; all ticked payments are recorded, or none.
- Withdrawals are ignored: a minus sign, or a column that says debit. Rows it cannot read are listed, never dropped silently. Dates are read as US month/day/year or year-month-day.
- Loading the same file again marks what is already recorded, by date, amount and reference. Two identical deposits in one file count as two. A payment typed in by hand with the same amount within 5 days is pointed out, not blocked.
- The reference is the check number, or the bank's description when there is none; like any reference, it shows on client statements. The file is not stored.

The invoice PDF is the document you issued and does not change when payments arrive (no PAID stamp or
running balance); a *statement* (below) shows the current position.

## Statements and payment reminders
**Nothing is emailed without a person approving it, unless you opt a client in to automatic sending (below).** The worker only *prepares* notices; you read,
edit if you like, and approve them on Billing > Reminders. Approved notices go through the normal outbox
(sent by the worker from the support mailbox, so a client's reply arrives as a ticket).

- **Reminders.** Default schedule: 1, 15, 30 and 60 days past due (Friendly reminder, Follow-up, Second
  notice, Final notice). Edit days, wording or switch a stage off under Settings. Each stage is issued **at
  most once per invoice**; a client gets **one** notice listing all their overdue invoices, using the
  highest stage newly reached (never a lower stage after a higher one), and is not re-reminded within
  the *minimum gap* (default 7 days). Clients marked **Do not send payment reminders**, archived clients
  and fully paid invoices are skipped. Editing days does not re-issue stages already sent.
- **Recipients.** The client's billing contacts; if none, the primary contact. If nobody has an email the
  notice is **blocked** and cannot be sent (the app never guesses an address).
- **Stale notices.** If a payment or void changes the numbers after a notice was prepared, it is marked
  stale and must be *Refreshed* (text is regenerated from the template) before it can be sent. If
  everything was paid it expires instead.
- **Attachments.** The invoice PDFs (up to 10); over that, a statement PDF.
- **Statements.** A statement is a frozen snapshot: open invoices with days late, payments since the last
  statement (first one looks back 90 days), unapplied credit, and an aging summary, with a PDF. Generate
  one from Receivables or the client page (*Statement PDF*), or *Prepare statement email* to review and send it.
  The monthly batch (Prepare monthly statements, or automatic on the 1st when enabled) prepares one per client
  with a balance or credit, once per month.
- **Invoice emails.** On any finalized invoice, *Prepare email to client* queues an email with the invoice
  PDF for review (same recipients rule; one waiting email per invoice, enforced by the database; a voided
  invoice cannot be sent). Optionally (Settings, off by default) one is prepared automatically whenever an
  invoice is finalized, including every invoice in a billing run; it is still only sent when you approve it, or by automatic sending.
- **Automatic sending** is off by default and needs two switches: Settings > Billing > *Automatic sending*, and the client's
  own *Send billing emails to this client automatically* (needs billing:finalize to turn on). Emails prepared after both are
  on go out once the wait has passed (24 hours by default, 1 to 168). Until then you can edit, send or dismiss them.
  Editing or refreshing one restarts its wait, so new text is never sent before there was time to read it.
  These always wait for a person: emails prepared before the switches were on, reminders and invoice emails you prepare by
  hand for one client, notices with no recipient or whose balance changed (an invoice paid while its email waits included; refresh or send it yourself), and anything more than 7 days past its sending time.
  Each email shows its sending time, and later *sent automatically*; the audit log has no user on it.
- **Templates.** Placeholders in `{braces}` are checked when saved (unknown ones are refused).
- **Permissions.** billing:write prepares/edits/refreshes; billing:finalize approves (sends) or dismisses
  (with a reason). Everything is audited (`notice.*`, `statement.create`, `reminder_stage.update`).
- **Records.** Statements, sent/dismissed notices and the exact PDF bytes that were emailed cannot be changed
  or deleted (database triggers), so you can show what a client was told.

## Credit memos and refunds
- **Balance** of a finalized invoice = total - payments applied - write-offs - credit memo applications. The invoice itself is never edited.
- **Credit memo** (`Billing > Credit memos`): numbered `CM-YYYY-NNNN` (gap-free per year, like invoices), with one or more lines of *positive* amounts and tax per line, rounded per line exactly like an invoice. Immutable once issued (enforced by database triggers). Optionally names the invoice it corrects: its taxable lines then use a rate **that invoice charged**, even if the client's rates have changed since (you choose which when it charged more than one, and an invoice without tax gets a credit without tax). Credits naming one invoice can never give back more than it charged at each rate, nor more tax: the memo is refused with what is left, and the credit that uses up the rest takes exactly the tax that is left. Voiding a memo frees its share. A goodwill credit beyond that names no invoice. A void invoice cannot be named, and an invoice cannot be voided while an active memo names it. With no invoice named, taxable lines use the client's rates of today.
- A memo reduces what the client owes only when **applied** to finalized invoices of the same client (never beyond the invoice balance or the memo's unapplied value). Value not applied is **credit on the client's account**, shown on receivables and statements, and can be applied later.
- **Void a memo** (reason required): its applications are undone and the invoices owe again. **Undo one application** returns that value to the memo. An invoice with memo value applied cannot be voided until it is removed.
- Example: invoice total 15,368 c contains an overbilled 14,197 c taxable line (tax 1,171 at 8.25%). A memo for that line + tax is 15,368 c; applied, the invoice balance is 0. The invoice still reads 15,368 c.
- **PDF and portal**: *Download PDF* on a memo gives its lines, the invoice it corrects, what it has been applied to and what is left. The reason stays staff-only: it is not on the PDF or in the portal. The client name, address and company details are today's (a memo stores no copy of them). Billing contacts see their active memos, with PDFs, under Invoices in the client portal; voided memos are hidden there.
- **Refund** (`Billing > Payments > details`): records money you paid back against a payment (by hand; nothing is sent anywhere). It comes out of the payment's *unapplied, unrefunded* part, or, with **Refund** beside an invoice it paid, out of that invoice: the invoice then owes the refunded amount again (issue a credit memo too if the client should not owe it). Refunded money cannot be applied again. A payment with live refunds cannot be voided; void the refund first (with a reason).
- Permissions: issuing/voiding memos, refunds and undoing applications need `billing:finalize`; applying a memo needs `payment:write`; everyone with billing read can list.
- Every create, apply, unapply and void is in the audit log (`credit_memo.*`, `payment.refund*`).
- Invoices that are fully cleared by credit show status `paid` and a **Credited** amount; the invoices CSV has a `credited` column.

## Late fees
- **Off by default**, and nothing is charged by itself. Set the rule in **Settings > Late fees** (percent of balance, flat fee, grace days, most fees per invoice), then tick **Charge late fees to this client** on each client you want it for.
- **Billing > Late fees** lists final invoices that still owe money and are *more than* the grace days past due. A person ticks the ones to charge (`billing:finalize`) and applies. The server recomputes every amount; the browser only says which invoices.
- Fee = round half-up (balance x percent / 10,000) + flat fee, in cents. Example: balance 100,000 c, 150 bp = 1,500 c ($15.00); with a $10.00 flat fee, 2,500 c.
- An applied fee is an ordinary **non-taxable product charge** dated today, billed on the client's next invoice like any charge. Void the charge before it is invoiced to cancel the fee (that frees the invoice's slot). After it is invoiced, correct it with a credit memo.
- **No compounding:** fee lines already sitting on an invoice are excluded from that invoice's base, so a fee is never charged on a fee. An invoice takes at most the configured number of fees (default 1).
- Each fee is recorded in `late_fee_applications` (append-only, forced RLS) and audited as `late_fee.apply`.

## Reports and CSV exports
Billing > Reports (admin and billing roles only: the `report:read` permission; techs and read-only
users do not get revenue figures). Every CSV is in dollars and each download is recorded in the audit
log (`report.export`). Cells that start with `=`, `+`, `-` or `@` are prefixed with `'` so a spreadsheet
never runs a client-supplied name as a formula.
- **Revenue:** finalized, non-void invoices by *invoice date* (not cash received), by client and by
  month, split into time / products / agreements / other, with tax shown separately. Default: last 12
  months; ranges over 60 months are refused.
- **Unbilled work:** billable time and one-off charges not yet on an invoice, priced at *today's*
  rates (client override, else the work type rate), before tax. Time with no rate anywhere is reported
  as unpriced hours, not as $0.
- **Recurring revenue:** per month, *contracted* (each agreement's current quantity x price, for
  agreements active that month, the same rule the run uses) next to *invoiced* (what agreement lines were
  actually billed for that month). Past quantity changes are not replayed, so use "invoiced" for history.
- **Invoice CSV:** one row per finalized or voided invoice by invoice date, with paid, written-off,
  balance and payment status, for your accountant. Nothing is sent to any accounting system.

## Automation time
Time entries of type `automation` (logged by integrations, never billable) are never billable, never invoiced and never drawn from block hours. Billing runs, block drawdown, project T&M billing and the unbilled report select labour entries only. Automation minutes are shown separately in the utilisation report (owner decision 2026-10-30).

## Procurement charges
Hardware and other goods you buy for a client are tracked in Procurement (see `docs/PROCUREMENT.md`). Billable goods become product charges at **cost plus markup** (line markup, then product rule, then category rule, then the default markup), picked up like any other charge on the client's **next run**. When the charge is made (owner decision 2026-11-02):
- A purchase order **for a client** is billed when it is **ordered**: one charge per billable line for the whole quantity. Delivering its items adds no further charge. **Cancelling** the order voids those charges while none is invoiced; once one is invoiced, cancel is refused ("Already invoiced") and a credit memo is the fix. Its stock cannot be marked used internally. If the order charge is voided by hand, the line counts as unbilled again: its items bill at delivery and can be used internally.
- **Stock** bought with no client named is billed per item when it is **delivered**.
- Tax follows the taxable flag on the purchase order line, which defaults from the product.
- **Undo delivery** of stock voids its charge while it is not yet invoiced (an item from a client order has no delivery charge, so the order charge stands).
- Once the charge is on an invoice, undo is refused ("Already invoiced"); correct it with a credit memo instead.
- Items marked "used internally" and non-billable lines never create a charge.

## Not built (by design or deferred)
Automatic sending only for opted-in clients, no automatic late fees (a person approves each one), no accounting/payment-processor integrations (payments
are *recorded by hand*, nothing is charged or reconciled with a bank), at most two tax rates per
client, for services and for products (no per-state/jurisdiction tax). See `docs/BACKLOG.md`.
