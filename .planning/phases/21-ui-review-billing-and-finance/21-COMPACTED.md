---
phase: 21-ui-review-billing-and-finance
compacted: 2026-12-16
original_summaries: [21-01-SUMMARY.md, 21-02-SUMMARY.md, 21-03-SUMMARY.md, 21-04-SUMMARY.md, 21-05-SUMMARY.md, 21-06-SUMMARY.md, 21-07-SUMMARY.md, 21-08-SUMMARY.md]
requirements_satisfied: [R21-1, R21-2, B1, B2, B3, B4, B5, B6, Billing navigation Agreed I1-I6, Monthly runs Agreed I1-I5, Run detail Agreed I1-I6, Invoices Agreed I1-I5, Invoice detail Agreed I1-I6, Agreements Agreed I1-I6, Products Agreed I1-I5, Rates Agreed I1-I5, Billing reports Agreed I1-I5, Receivables Agreed I1-I4, Payments Agreed I1-I5, Credit memos Agreed I1-I4, Late fees Agreed I1-I4, Client emails Agreed I1-I5]
---

# Phase 21: UI review: billing and finance — Compacted Summary

## Deliverables
- 21-01 Billing capture groups (Complete)
- 21-02 Billing findings and proposals (Complete): .planning/designs/ui-review/21-billing.md, .planning/designs/ui-review/README.md
- 21-03 Billing kit: money, badges, confirm, panel, inputs, periods (Complete)
- 21-04 Billing navigation, monthly runs, run detail and invoices (Complete with Warnings): frontend/e2e/billing.spec.ts, frontend/src/Billing.test.tsx, frontend/src/Navigation.test.tsx, frontend/src/Payments.test.tsx, frontend/src/Reminders.test.tsx, frontend/src/nav/navConfig.ts, frontend/src/pages/billing/BillingLayout.tsx, frontend/src/pages/billing/Invoices.tsx, frontend/src/pages/billing/Runs.tsx, frontend/src/pages/reports/AgingReport.tsx
- 21-05 Agreements, products and rates (Complete)
- 21-06 Billing reports (Complete)
- 21-07 Receivables, payments, credit memos and late fees (Complete): frontend/src/Payments.test.tsx, frontend/src/Phase3B.test.tsx, frontend/src/Phase3C.test.tsx, frontend/src/pages/billing/CreditMemos.tsx, frontend/src/pages/billing/LateFees.tsx, frontend/src/pages/billing/Payments.tsx, frontend/src/pages/billing/Receivables.tsx, frontend/src/pages/billing/StatementActions.tsx
- 21-08 Client emails (Complete): frontend/src/Reminders.test.tsx, frontend/src/pages/billing/Reminders.tsx

## Decisions
- 21-01: Left the existing group definitions unchanged, because they already meet the plan.
- 21-02: The run-detail and finalized invoice-detail captures only show "Loading…", so I judged those two pages from the code and said so in each section.
- 21-03: Reused the existing files unchanged because they already meet the plan.
- 21-04: The breadcrumb fix is in navConfig because App.tsx is outside my files. canOpen no longer requires listedWith, so a tech's header names Agreements, Products and
- 21-06: Left the files untouched, because a diff would only add churn.
- 21-07: The client's tax rate comes from `/organizations/{id}/billing` (`tax_rate_bp`). It is only quoted in text; the server returns the tax and the total.
- 21-07: The credit memo issue button first shows a ConfirmInline, and the memo is posted only on confirm.
- 21-07: The late-fee total in the sticky bar sums the server-supplied `fee_cents`.
- 21-08: A notice with a blocked reason has no "Approve & send" button, and the reason shows on the collapsed card. A stale notice keeps a disabled button.
- 21-08: The "Prepare…" menu is a small inline disclosure in this page. MoreMenu from Runs.tsx is fixed to the label "More", so it did not fit.
- 21-08: Send always uses the in-page confirm because the server cannot hold a send for Undo.

## Conventions and Open Questions
- 21-01 convention: Screens are in `/home/user/custom-psa-nolegion/.triad/ui/review/billing/` and `/home/user/custom-psa-nolegion/.triad/ui/review/billing-tech/`, named `<slug>-<12
- 21-01 convention: The billing group has two invoice detail captures: `invoice-detail` is invoice 6 (draft) and `invoice-detail-final` is invoice 3 (finalized, owes money). `run-d
- 21-01 convention: `payments-new` uses `?new=1`.
- 21-02 convention: The capture spec should wait for the page title on run-detail and invoice-detail-final
- 21-02 convention: both caught "Loading…" (the same problem phase 20 had).
- 21-03 convention: Import the badge helpers from StatusBadge.tsx and render them with `<StatusBadge tone={...}>`.
- 21-03 convention: Money renders as a block-level, right-aligned span.
- 21-03 convention: Panel moves focus to the first input, select or textarea.
- 21-04 convention: Import MoreMenu (⋯ More disclosure menu, destructive items last in red) and badgeOf (invoiceBadge for API invoices whose balance can be null) from pages/billing
- 21-07 convention: `StatementActions` takes `menu` and imports `MoreMenu` from Runs.tsx. OrgBillingCard still gets the button version.
- 21-07 convention: `BillingLayout`'s temporary h1 fallback is no longer needed for these four pages, since they now render their own title.
- 21-08 convention: Segment counts use the query keys `["notices","count",status]`. They are invalidated together with the rest of `["notices"]`.

## Files Modified
| File | Change |
|------|--------|
| `.planning/designs/ui-review/21-billing.md` | 21-02: Billing findings and proposals |
| `.planning/designs/ui-review/README.md` | 21-02: Billing findings and proposals |
| `frontend/e2e/billing.spec.ts` | 21-04: Billing navigation, monthly runs, run detail and invoices |
| `frontend/src/Billing.test.tsx` | 21-04: Billing navigation, monthly runs, run detail and invoices |
| `frontend/src/Navigation.test.tsx` | 21-04: Billing navigation, monthly runs, run detail and invoices |
| `frontend/src/Payments.test.tsx` | 21-04: Billing navigation, monthly runs, run detail and invoices |
| `frontend/src/Reminders.test.tsx` | 21-04: Billing navigation, monthly runs, run detail and invoices |
| `frontend/src/nav/navConfig.ts` | 21-04: Billing navigation, monthly runs, run detail and invoices |
| `frontend/src/pages/billing/BillingLayout.tsx` | 21-04: Billing navigation, monthly runs, run detail and invoices |
| `frontend/src/pages/billing/Invoices.tsx` | 21-04: Billing navigation, monthly runs, run detail and invoices |
| `frontend/src/pages/billing/Runs.tsx` | 21-04: Billing navigation, monthly runs, run detail and invoices |
| `frontend/src/pages/reports/AgingReport.tsx` | 21-04: Billing navigation, monthly runs, run detail and invoices |
| `frontend/src/Payments.test.tsx` | 21-07: Receivables, payments, credit memos and late fees |
| `frontend/src/Phase3B.test.tsx` | 21-07: Receivables, payments, credit memos and late fees |
| `frontend/src/Phase3C.test.tsx` | 21-07: Receivables, payments, credit memos and late fees |
| `frontend/src/pages/billing/CreditMemos.tsx` | 21-07: Receivables, payments, credit memos and late fees |
| `frontend/src/pages/billing/LateFees.tsx` | 21-07: Receivables, payments, credit memos and late fees |
| `frontend/src/pages/billing/Payments.tsx` | 21-07: Receivables, payments, credit memos and late fees |
| `frontend/src/pages/billing/Receivables.tsx` | 21-07: Receivables, payments, credit memos and late fees |
| `frontend/src/pages/billing/StatementActions.tsx` | 21-07: Receivables, payments, credit memos and late fees |
| `frontend/src/Reminders.test.tsx` | 21-08: Client emails |
| `frontend/src/pages/billing/Reminders.tsx` | 21-08: Client emails |

## Verification
- 21-01 (R21-1): 7/7 verification commands passed
- 21-02 (R21-2): 6/6 verification commands passed
- 21-03 (B1, B2, B3, B4, B5, B6): 3/3 verification commands passed
- 21-04 (Billing navigation Agreed I1-I6, Monthly runs Agreed I1-I5, Run detail Agreed I1-I6, Invoices Agreed I1-I5, Invoice detail Agreed I1-I6): 4/4 verification commands passed
- 21-05 (Agreements Agreed I1-I6, Products Agreed I1-I5, Rates Agreed I1-I5): 4/4 verification commands passed
- 21-06 (Billing reports Agreed I1-I5): 3/3 verification commands passed
- 21-07 (Receivables Agreed I1-I4, Payments Agreed I1-I5, Credit memos Agreed I1-I4, Late fees Agreed I1-I4): 4/4 verification commands passed
- 21-08 (Client emails Agreed I1-I5): 3/3 verification commands passed

## Agents
- 21-01: engineering-frontend-developer
- 21-02: design-ui-designer
- 21-03: engineering-frontend-developer
- 21-04: engineering-frontend-developer
- 21-05: engineering-frontend-developer
- 21-06: engineering-frontend-developer
- 21-07: engineering-frontend-developer
- 21-08: engineering-frontend-developer

## Also Covered
- frontend/e2e/ui-review-groups.ts
- frontend/src/money.ts
- frontend/src/format.ts
- frontend/src/components/StatusBadge.tsx
- frontend/src/components/ConfirmInline.tsx
- frontend/src/components/Money.tsx
- frontend/src/components/MoneyInput.tsx
- frontend/src/components/Panel.tsx
- frontend/src/components/BillingKit.test.tsx
- frontend/src/money.test.ts
- frontend/e2e/smoke.spec.ts
- frontend/src/pages/billing/Agreements.tsx
- frontend/src/pages/billing/Products.tsx
- frontend/src/pages/billing/Rates.tsx
- frontend/src/AgreementAttachment.test.tsx
- frontend/src/Block.test.tsx
- frontend/src/Phase3A.test.tsx
- frontend/src/BillingSetup.test.tsx
- frontend/src/pages/billing/Reports.tsx
- frontend/src/Reports.test.tsx
