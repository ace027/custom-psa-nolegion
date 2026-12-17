# Phase 21: UI review: billing and finance -- Context

## Phase Goal
The owner and Claude go through each billing and finance page together and agree how it should look and work; the agreed changes are built and checked in a browser.

## Requirements Covered
- R21-1: capture every billing and finance page at 1280 and 390 px as the billing user, with checker findings
- R21-2: per-page findings and proposals in .planning/designs/ui-review/21-billing.md, ready for the owner session
- R21-3: build plans are written after the session from the Agreed lines (not in this planning round)

## What Already Exists (from prior phases)
- Phase 20: capture spec frontend/e2e/ui-review.spec.ts with groups in frontend/e2e/ui-review-groups.ts (UI_REVIEW_GROUP=<group> via scripts/e2e.sh); output .triad/ui/review/<group>/ (PNG, findings.json, findings.md), git-ignored
- Phase 20: cross-page conventions C1-C9 agreed in .planning/designs/ui-review/README.md, and the shared kit built from them (frontend/src/components/: PageHeader, DataTable, FilterBar, useUrlState, States, ConfirmInline, Toast, SaveStatus, StatusBadge, FilePicker; frontend/src/format.ts)
- Phase 20 doc format to copy: .planning/designs/ui-review/20-service-desk.md
- Billing pages: frontend/src/pages/billing/ (Runs, Invoices, Receivables, Reminders = 'Client emails', Payments, CreditMemos, LateFees, Agreements, Products, Rates, Reports, StatementActions, BillingLayout); routes /billing/<page>, detail routes /billing/runs/:id and /billing/invoices/:id
- Demo user billing@example.com (role billing: invoice read, billing write and finalize, payments, reports)

## Key Design Decisions
- Review group 'billing' signed in as billing@example.com; one extra group 'billing-tech' as tech@example.com capturing only the pages a tech sees (agreements, products, rates) to compare permission-trimmed views.
- Captures never click anything that finalizes, voids, sends, emails, records a payment or changes data; key states are opening a create form or a dialog and stopping there.
- C1-C9 are already agreed and apply here; 21-02 proposes only billing-specific conventions (money display, invoice and run status badges, totals rows, destructive finance actions) as B1, B2... for the owner.
- No money math, rounding, tax or invoice logic is judged or proposed to change in this phase; findings are about layout, clarity and flow. Anything that looks like a calculation problem is listed under 'Out of scope: needs a separate decision' with the page and value seen.
- The review session follows the Phase 20 pattern: conventions first, then page by page via closed-option questions, recorded as '**Agreed (date):**'.

## Plan Structure
- **Plan 21-01 (Wave 1)**: Billing capture groups -- Add the 'billing' and 'billing-tech' review groups to the capture spec and produce screenshots and findings for every billing and finance page at 1280 and 390 px.
- **Plan 21-02 (Wave 2)**: Billing findings and proposals -- Look at every billing screenshot, read each page's code, and write per page what works, numbered issues and 1-3 concrete proposals per issue with one recommended, plus billing-specific conventions B1..., ready for the owner session.
