# Phase 21: UI review: billing and finance — Review Fixes

Fixes applied by the review loop, one section per cycle. Re-review decides whether each one holds.

## Cycle 1

**Date**: 2026-12-16
**Checks**: 18/19 passed
**Files changed**: `frontend/.triad/ui/check/report.json`, `frontend/.triad/ui/runs.jsonl`, `frontend/src/components/BillingKit.test.tsx`, `frontend/src/components/ConfirmInline.tsx`, `frontend/src/components/Money.tsx`, `frontend/src/pages/billing/Agreements.tsx`, `frontend/src/pages/billing/Invoices.tsx`, `frontend/src/pages/billing/Rates.tsx`, `frontend/src/pages/billing/Reminders.tsx`, `frontend/.triad/ui/check/billing-invoices-1280.png`, `frontend/.triad/ui/check/billing-invoices-390.png`, `frontend/.triad/ui/check/billing-rates-1280.png`, `frontend/.triad/ui/check/billing-rates-390.png`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-001 | major | `frontend/src/pages/billing/Rates.tsx` | engineering-frontend-developer | not fixed | partial |
| F-003 | major | `frontend/src/pages/billing/Reminders.tsx (with /home/user/custom-psa-nolegion/frontend/src/components/ConfirmInline.tsx)` | engineering-frontend-developer | not fixed | partial |
| F-006 | major | `frontend/src/components/Money.tsx` | engineering-frontend-developer | not fixed | partial |
| F-007 | major | `frontend/src/pages/billing/Invoices.tsx` | engineering-frontend-developer | not fixed | partial |
| F-009 | major | `frontend/src/pages/billing/Agreements.tsx` | engineering-frontend-developer | not fixed | partial |
| F-010 | critical | `frontend/src/pages/billing/Invoices.tsx` | engineering-frontend-developer | not fixed | partial |

## Cycle 2

**Date**: 2026-12-16
**Checks**: 18/19 passed
**Files changed**: `frontend/src/pages/billing/CreditMemos.tsx`, `frontend/src/pages/billing/Invoices.tsx`, `frontend/src/pages/billing/LateFees.tsx`, `frontend/src/pages/billing/Payments.tsx`, `frontend/src/pages/billing/Rates.tsx`, `frontend/src/pages/billing/Receivables.tsx`, `frontend/src/pages/billing/Reports.tsx`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-011 | critical | `frontend/src/pages/billing/Payments.tsx (also CreditMemos.tsx, LateFees.tsx, Receivables.tsx)` | engineering-frontend-developer | fix applied | Date-only fields on Payments, CreditMemos, LateFees and Receivables now use fmtDate(x, "UTC"). text-slate-400 is now text-slate-500 on the billing pages you named. The Invoices empty state now points to "Show more" when a search finds nothing and more pages remain. Rates callbacks now run for every save. |
| F-012 | major | `frontend/src/pages/billing/Payments.tsx (also CreditMemos.tsx, Invoices.tsx, Receivables.tsx, Reports.tsx)` | engineering-frontend-developer | fix applied | Date-only fields on Payments, CreditMemos, LateFees and Receivables now use fmtDate(x, "UTC"). text-slate-400 is now text-slate-500 on the billing pages you named. The Invoices empty state now points to "Show more" when a search finds nothing and more pages remain. Rates callbacks now run for every save. |
| F-007 | major | `frontend/src/pages/billing/Invoices.tsx` | engineering-frontend-developer | fix applied | Date-only fields on Payments, CreditMemos, LateFees and Receivables now use fmtDate(x, "UTC"). text-slate-400 is now text-slate-500 on the billing pages you named. The Invoices empty state now points to "Show more" when a search finds nothing and more pages remain. Rates callbacks now run for every save. |
| F-013 | critical | `frontend/src/pages/billing/Payments.tsx (also CreditMemos.tsx:30,166; LateFees.tsx:45; Receivables.tsx:103)` | engineering-frontend-developer | fix applied | Date-only fields on Payments, CreditMemos, LateFees and Receivables now use fmtDate(x, "UTC"). text-slate-400 is now text-slate-500 on the billing pages you named. The Invoices empty state now points to "Show more" when a search finds nothing and more pages remain. Rates callbacks now run for every save. |
| F-014 | major | `frontend/src/pages/billing/Invoices.tsx (also Payments.tsx, CreditMemos.tsx, Receivables.tsx, Reports.tsx)` | engineering-frontend-developer | fix applied | Date-only fields on Payments, CreditMemos, LateFees and Receivables now use fmtDate(x, "UTC"). text-slate-400 is now text-slate-500 on the billing pages you named. The Invoices empty state now points to "Show more" when a search finds nothing and more pages remain. Rates callbacks now run for every save. |
| F-001 | major | `frontend/src/pages/billing/Rates.tsx` | engineering-frontend-developer | fix applied | Date-only fields on Payments, CreditMemos, LateFees and Receivables now use fmtDate(x, "UTC"). text-slate-400 is now text-slate-500 on the billing pages you named. The Invoices empty state now points to "Show more" when a search finds nothing and more pages remain. Rates callbacks now run for every save. |
| F-015 | major | `frontend/src/pages/billing/Invoices.tsx` | engineering-frontend-developer | fix applied | Date-only fields on Payments, CreditMemos, LateFees and Receivables now use fmtDate(x, "UTC"). text-slate-400 is now text-slate-500 on the billing pages you named. The Invoices empty state now points to "Show more" when a search finds nothing and more pages remain. Rates callbacks now run for every save. |
