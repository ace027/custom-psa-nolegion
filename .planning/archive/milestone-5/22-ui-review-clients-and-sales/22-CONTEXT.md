# Phase 22: UI review: clients and sales -- Context

## Phase Goal
Capture every clients-and-sales page and write per-page findings and proposals, ready for the owner session; build plans follow the session from the Agreed lines.

## Requirements Covered
- R22-1: capture every clients and sales page (Organizations and the client page, CRM pipeline/leads/forecast/renewals and opportunity detail, quotes, quote detail, rate card, surveys, procurement purchase orders/PO detail/inventory/markup, warranty) at 1280 and 390 px, with checker findings
- R22-2: per-page findings and proposals in .planning/designs/ui-review/22-clients-sales.md, each page ending '**Agreed:** _To be agreed with the owner._', ready for the owner session
- R22-3: build plans are written after the session from the Agreed lines (not in this planning round)

## What Already Exists (from prior phases)
- Phase 20: capture spec frontend/e2e/ui-review.spec.ts with groups in frontend/e2e/ui-review-groups.ts (UI_REVIEW_GROUP=<group> via scripts/e2e.sh); output .triad/ui/review/<group>/ (PNG, findings.json, findings.md), git-ignored
- Conventions C1-C9 and billing conventions B1-B6 agreed in .planning/designs/ui-review/README.md; shared kit in frontend/src/components/ (PageHeader, DataTable, FilterBar, useUrlState, States, ConfirmInline, Toast, SaveStatus, StatusBadge with invoiceBadge/runBadge/noticeBadge, Money, MoneyInput, Panel) and frontend/src/format.ts
- Doc formats to copy: .planning/designs/ui-review/20-service-desk.md and 21-billing.md
- Routes: /organizations, /organizations/:id, /crm (pipeline, leads, forecast, renewals), /crm/opportunities/:id, /quotes, /quotes/:id, /quotes/rates, /quotes/surveys/:id, /procurement, /procurement/purchase-orders/:id, /procurement/inventory, /procurement/markup, /warranty
- Demo users admin@, tech@, billing@, readonly@example.com (dev login)

## Key Design Decisions
- Group 'clients-sales' signs in as admin@example.com so every page in the group is visible; group 'clients-sales-tech' as tech@example.com captures only Organizations, the client page, CRM renewals and quotes, to compare what a tech sees
- Captures never click anything that sends, accepts, approves, receives stock, places an order or changes data; key states stop at an opened create form or dialog
- No seed change in this phase: a detail page whose link is missing from the seed is left out of the group and named in the plan summary
- Pricing, margin, markup and quote maths are not judged; anything that looks like a calculation problem goes under 'Out of scope: needs a separate decision' with the page and value seen
- Known open item for this group: CRM renewals shows agreement monthly amounts to every role with CRM access, while phase 21 withheld agreement prices from roles without invoice:read; 22-02 lists it under 'Out of scope: needs a separate decision' for the owner
- Autonomous run: the owner session, the Agreed lines and the build plans are not done in this round

## Plan Structure
- **Plan 22-01 (Wave 1)**: Clients and sales capture groups -- Add the 'clients-sales' and 'clients-sales-tech' review groups to the capture spec and produce screenshots and checker findings for every page of the group at 1280 and 390 px.
- **Plan 22-02 (Wave 2)**: Clients and sales findings and proposals -- Look at every clients-and-sales screenshot, read each page's code, and write per page what works, numbered issues and 1-3 concrete proposals per issue with one recommended, ready for the owner session.
