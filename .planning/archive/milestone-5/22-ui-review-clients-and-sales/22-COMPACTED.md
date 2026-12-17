---
phase: 22-ui-review-clients-and-sales
compacted: 2026-12-16
original_summaries: [22-01-SUMMARY.md, 22-02-SUMMARY.md, 22-03-SUMMARY.md, 22-04-SUMMARY.md, 22-05-SUMMARY.md, 22-06-SUMMARY.md, 22-07-SUMMARY.md, 22-08-SUMMARY.md]
requirements_satisfied: [R22-1, R22-2, Owner decision 1, Owner decision 4, Owner decision 5, Renewals I2, PO P1, S1, S2, S3, Navigation I1-I3, Clients, Client page, Pipeline, Leads, Forecast, Renewals, Opportunity detail O1-O3, Quotes, Rate card, Quote detail Q1-Q3, Survey SV1-SV2, Owner decision 2, Purchase orders, PO detail P1-P3, Vendors V1, Inventory, Markup, Warranty, Owner decisions 3 and 5]
---

# Phase 22: UI review: clients and sales — Compacted Summary

## Deliverables
- 22-01 Clients and sales capture groups (Complete)
- 22-02 Clients and sales findings and proposals (Complete with Warnings): .planning/designs/ui-review/22-clients-sales.md, .planning/designs/ui-review/README.md
- 22-03 Server: renewal amounts, client archive permission, PO totals and renewal reopen (Complete)
- 22-04 Frontend foundations: types, label maps, PercentInput, page tabs and procurement navigation (Complete): frontend/src/pages/OrgOpportunitiesCard.tsx, frontend/src/pages/crm/OpportunityPage.tsx, frontend/src/pages/crm/Pipeline.tsx
- 22-05 Clients list and client page (Complete)
- 22-06 CRM: pipeline, leads, forecast, renewals and opportunity detail (Complete)
- 22-07 Quotes: list, rate card, quote detail and survey (Complete): frontend/src/pages/quotes/QuotesList.tsx
- 22-08 Procurement, vendors and warranty (Complete)

## Decisions
- 22-01: Dropped opportunity-detail, quote-detail, survey and po-detail. The seed has no opportunities, quotes, surveys or purchase orders, and the plan says to drop suc
- 22-02: The renewal amounts item is based on the code: the Renewals table shows no money, but `backend/app/renewals.py` copies the agreement's monthly amount into the r
- 22-03: For a viewer without invoice:read, a withheld renewal still counts in a forecast bucket's count but adds 0 to its money columns, so the opportunity count stays 
- 22-04: Forecast bucket money fields stay `number`, because 22-03 decided a withheld renewal adds 0 to them.
- 22-04: `PO_STATUS_LABEL` is now also exported from `api.ts`. The copy in `pages/procurement/PurchaseOrders.tsx` is untouched because that folder is forbidden.
- 22-04: In `OpportunityPage.tsx`, a null amount gives an empty edit field instead of "\u2014". The field holds an editable string, so a dash would be saved as the amoun
- 22-07: A completed survey counts as "to price" when it has no quote that is neither cancelled nor declined.

## Conventions and Open Questions
- 22-01 convention: Screenshots and findings are in `.triad/ui/review/clients-sales/` and `.triad/ui/review/clients-sales-tech/`.
- 22-01 convention: The `clients-sales` pages are organizations, organization-detail, crm-pipeline, crm-leads, crm-forecast, crm-renewals, quotes, quote-rates, procurement, invento
- 22-01 convention: The `clients-sales-tech` pages are organizations, organization-detail, crm-renewals and quotes.
- 22-02 convention: The owner session agrees S1-S3 first, then the pages
- 22-02 convention: build plans come from the Agreed lines.
- 22-03 convention: OpportunityOut.monthly_cents can now be null
- 22-03 convention: the frontend must show a renewal's amount as withheld (not $0) when it is null.
- 22-04 convention: Wave 3 should import the label maps (`LEAD_STATUS_LABEL`, `OPP_KIND_LABEL`, `STAGE_KIND_LABEL`, `QUOTE_STATUS_LABEL`, `SURVEY_STATUS_LABEL`, `PO_STATUS_LABEL`, 
- 22-04 convention: `PercentInput` takes `value` in basis points and calls `onChange(bp)`. It is also used in `PageHeader`'s sibling kit as `PercentInput` with an optional `readOnl
- 22-04 convention: `PageHeader` `tabs` is `{label, to}[]`. A tab matches exactly when another tab lives under its path
- 22-05 convention: The client page tabs are driven by a ?tab= URL param with values overview, devices, billing, sales and settings. App.tsx is unchanged.
- 22-05 convention: Navigation.test.tsx "registers every nav route" needs a longer timeout, or it will keep failing under load.

## Files Modified
| File | Change |
|------|--------|
| `.planning/designs/ui-review/22-clients-sales.md` | 22-02: Clients and sales findings and proposals |
| `.planning/designs/ui-review/README.md` | 22-02: Clients and sales findings and proposals |
| `frontend/src/pages/OrgOpportunitiesCard.tsx` | 22-04: Frontend foundations: types, label maps, PercentInput, page tabs and procurement navigation |
| `frontend/src/pages/crm/OpportunityPage.tsx` | 22-04: Frontend foundations: types, label maps, PercentInput, page tabs and procurement navigation |
| `frontend/src/pages/crm/Pipeline.tsx` | 22-04: Frontend foundations: types, label maps, PercentInput, page tabs and procurement navigation |
| `frontend/src/pages/quotes/QuotesList.tsx` | 22-07: Quotes: list, rate card, quote detail and survey |

## Verification
- 22-01 (R22-1): 6/6 verification commands passed
- 22-02 (R22-2): 3/3 verification commands passed
- 22-03 (Owner decision 1, Owner decision 4, Owner decision 5, Renewals I2, PO P1): 5/5 verification commands passed
- 22-04 (S1, S2, S3, Navigation I1-I3): 4/4 verification commands passed
- 22-05 (Clients, Client page, Owner decision 4): 6/6 verification commands passed
- 22-06 (Pipeline, Leads, Forecast, Renewals, Opportunity detail O1-O3, Owner decision 1): 3/3 verification commands passed
- 22-07 (Quotes, Rate card, Quote detail Q1-Q3, Survey SV1-SV2, Owner decision 2): 3/3 verification commands passed
- 22-08 (Purchase orders, PO detail P1-P3, Vendors V1, Inventory, Markup, Warranty, Owner decisions 3 and 5): 5/5 verification commands passed

## Agents
- 22-01: engineering-frontend-developer
- 22-02: design-ui-designer
- 22-03: engineering-backend-architect
- 22-04: engineering-frontend-developer
- 22-05: engineering-frontend-developer
- 22-06: engineering-frontend-developer
- 22-07: engineering-frontend-developer
- 22-08: engineering-frontend-developer

## Also Covered
- frontend/e2e/ui-review-groups.ts
- backend/app/permissions.py
- backend/app/routers/crm.py
- backend/app/crm_schemas.py
- backend/app/crm.py
- backend/app/routers/organizations.py
- backend/app/procurement.py
- backend/app/procurement_schemas.py
- backend/app/routers/procurement.py
- backend/tests/test_crm_api.py
- backend/tests/test_renewals.py
- backend/tests/test_organizations.py
- backend/tests/test_permissions.py
- backend/tests/test_procurement_api.py
- backend/tests/test_zz_api_contract.py
- docs/api/openapi.json
- docs/PERMISSIONS.md
- docs/CRM.md
- docs/PROCUREMENT.md
- frontend/src/api.ts
- frontend/src/components/PageHeader.tsx
- frontend/src/components/PercentInput.tsx
- frontend/src/components/Kit.test.tsx
- frontend/src/App.tsx
- frontend/src/Navigation.test.tsx
- frontend/src/nav.ts
- frontend/src/Layout.tsx
- frontend/src/pages/Organizations.tsx
- frontend/src/pages/OrganizationDetail.tsx
- frontend/src/pages/OrgAssetsCard.tsx
- frontend/src/pages/OrgBillingCard.tsx
- frontend/src/pages/OrgInventoryCard.tsx
- frontend/src/pages/OrgProjectsCard.tsx
- frontend/src/Clients.test.tsx
- frontend/src/Phase1A.test.tsx
- frontend/src/Integrations.test.tsx
- frontend/src/PortalPolish.test.tsx
- frontend/src/pages/crm/Sales.tsx
- frontend/src/pages/crm/Leads.tsx
- frontend/src/pages/crm/Forecast.tsx
- frontend/src/pages/crm/Renewals.tsx
- frontend/src/Crm.test.tsx
- frontend/src/pages/quotes/RateCard.tsx
- frontend/src/pages/quotes/QuotePage.tsx
- frontend/src/pages/quotes/SurveyPage.tsx
- frontend/src/Quotes.test.tsx
- frontend/src/pages/procurement/PurchaseOrders.tsx
- frontend/src/pages/procurement/PurchaseOrderPage.tsx
- frontend/src/pages/procurement/Vendors.tsx
- frontend/src/pages/procurement/Inventory.tsx
- frontend/src/pages/procurement/MarkupRules.tsx
- frontend/src/pages/WarrantyReport.tsx
- frontend/src/Procurement.test.tsx
- frontend/e2e/ui-review-groups.ts
