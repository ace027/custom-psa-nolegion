---
phase: 22-ui-review-clients-and-sales
compacted: 2026-12-16
original_summaries: [22-01-SUMMARY.md, 22-02-SUMMARY.md]
requirements_satisfied: [R22-1, R22-2]
---

# Phase 22: UI review: clients and sales — Compacted Summary

## Deliverables
- 22-01 Clients and sales capture groups (Complete)
- 22-02 Clients and sales findings and proposals (Complete with Warnings): .planning/designs/ui-review/22-clients-sales.md, .planning/designs/ui-review/README.md

## Decisions
- 22-01: Dropped opportunity-detail, quote-detail, survey and po-detail. The seed has no opportunities, quotes, surveys or purchase orders, and the plan says to drop suc
- 22-02: The renewal amounts item is based on the code: the Renewals table shows no money, but `backend/app/renewals.py` copies the agreement's monthly amount into the r

## Conventions and Open Questions
- 22-01 convention: Screenshots and findings are in `.triad/ui/review/clients-sales/` and `.triad/ui/review/clients-sales-tech/`.
- 22-01 convention: The `clients-sales` pages are organizations, organization-detail, crm-pipeline, crm-leads, crm-forecast, crm-renewals, quotes, quote-rates, procurement, invento
- 22-01 convention: The `clients-sales-tech` pages are organizations, organization-detail, crm-renewals and quotes.
- 22-02 convention: The owner session agrees S1-S3 first, then the pages
- 22-02 convention: build plans come from the Agreed lines.

## Files Modified
| File | Change |
|------|--------|
| `.planning/designs/ui-review/22-clients-sales.md` | 22-02: Clients and sales findings and proposals |
| `.planning/designs/ui-review/README.md` | 22-02: Clients and sales findings and proposals |

## Verification
- 22-01 (R22-1): 6/6 verification commands passed
- 22-02 (R22-2): 3/3 verification commands passed

## Agents
- 22-01: engineering-frontend-developer
- 22-02: design-ui-designer

## Also Covered
- frontend/e2e/ui-review-groups.ts
