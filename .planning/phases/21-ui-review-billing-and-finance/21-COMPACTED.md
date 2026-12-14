---
phase: 21-ui-review-billing-and-finance
compacted: 2026-12-14
original_summaries: [21-01-SUMMARY.md, 21-02-SUMMARY.md]
requirements_satisfied: [R21-1, R21-2]
---

# Phase 21: UI review: billing and finance — Compacted Summary

## Deliverables
- 21-01 Billing capture groups (Complete)
- 21-02 Billing findings and proposals (Complete): .planning/designs/ui-review/21-billing.md, .planning/designs/ui-review/README.md

## Decisions
- 21-01: Left the existing group definitions unchanged, because they already meet the plan.
- 21-02: The run-detail and finalized invoice-detail captures only show "Loading…", so I judged those two pages from the code and said so in each section.

## Conventions and Open Questions
- 21-01 convention: Screens are in `/home/user/custom-psa-nolegion/.triad/ui/review/billing/` and `/home/user/custom-psa-nolegion/.triad/ui/review/billing-tech/`, named `<slug>-<12
- 21-01 convention: The billing group has two invoice detail captures: `invoice-detail` is invoice 6 (draft) and `invoice-detail-final` is invoice 3 (finalized, owes money). `run-d
- 21-01 convention: `payments-new` uses `?new=1`.
- 21-02 convention: The capture spec should wait for the page title on run-detail and invoice-detail-final
- 21-02 convention: both caught "Loading…" (the same problem phase 20 had).

## Files Modified
| File | Change |
|------|--------|
| `.planning/designs/ui-review/21-billing.md` | 21-02: Billing findings and proposals |
| `.planning/designs/ui-review/README.md` | 21-02: Billing findings and proposals |

## Verification
- 21-01 (R21-1): 7/7 verification commands passed
- 21-02 (R21-2): 6/6 verification commands passed

## Agents
- 21-01: engineering-frontend-developer
- 21-02: design-ui-designer

## Also Covered
- frontend/e2e/ui-review-groups.ts
