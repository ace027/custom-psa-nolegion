# Milestone 5: Page-by-page UI review — Summary

## Completed
2026-12-17

## Goal
Review every page with the owner, agree the UI and build it: service desk, billing, clients and sales, projects to admin, and the client portal.

## Metrics
| Metric | Value |
|--------|-------|
| Phases | 5 |
| Plans completed | 44/44 |
| Requirements satisfied | n/a |
| Key files | 98 created/modified |

## Phase Outcomes
| Phase | Name | Plans | Key Deliverable |
|-------|------|-------|-----------------|
| 20 | UI review: daily service desk | 10/10 | Reusable UI capture spec, shared UI kit and the agreed service desk pages |
| 21 | UI review: billing and finance | 8/8 | Billing kit (money, badges, panels) and the agreed billing and finance pages |
| 22 | UI review: clients and sales | 8/8 | Agreed clients, CRM, quotes and procurement pages, with renewal and PO server fixes |
| 23 | UI review: projects, reports, knowledge and admin | 11/11 | Agreed projects, reports, knowledge and admin pages; admin-only cost rates and webhook secret grace |
| 24 | UI review: client portal | 7/7 | Agreed client portal: client status labels, support contact settings, invoice payments, new shell and pages |

## Key Decisions
- Every page agreed with the owner before it was built
- Staff full names and internal status names never reach the portal
- Cost rates only through the admin-only /users/cost-rates endpoint
- Per-session spend log is no longer tracked in git

## Files Created
- .planning/designs/ui-review/20-service-desk.md
- .planning/designs/ui-review/21-billing.md
- .planning/designs/ui-review/22-clients-sales.md
- .planning/designs/ui-review/23-admin-reports.md
- .planning/designs/ui-review/24-portal.md
- .planning/designs/ui-review/README.md
- .planning/memory/PREFERENCES.md
- Portal.test.tsx
- ReportsTabs.tsx
- backend/alembic/versions/0044_support_contact.py
- backend/app/config_services.py
- backend/app/dev_portal_link.py
- backend/app/hudu_articles.py
- backend/app/integrations/hudu.py
- backend/app/models.py
- backend/app/notices.py
- backend/app/permissions.py
- backend/app/portal.py
- backend/app/portal_schemas.py
- backend/app/project_schemas.py
- backend/app/projects.py
- backend/app/routers/auth.py
- backend/app/routers/organizations.py
- backend/app/routers/portal.py
- backend/app/routers/users.py
- backend/app/schemas.py
- backend/app/webhooks.py
- backend/tests/test_api_keys.py
- backend/tests/test_auth.py
- backend/tests/test_config.py
- backend/tests/test_dev_portal_link.py
- backend/tests/test_hudu_articles.py
- backend/tests/test_notices.py
- backend/tests/test_permissions.py
- backend/tests/test_portal.py
- backend/tests/test_portal_polish.py
- backend/tests/test_portal_sso.py
- backend/tests/test_projects_api.py
- backend/tests/test_seed_and_migrations.py
- backend/tests/test_webhooks_api.py
- docs/API_KEYS.md
- docs/INTEGRATIONS.md
- docs/PERMISSIONS.md
- docs/PORTAL.md
- docs/WEBHOOKS.md
- docs/api/openapi.json
- frontend/e2e/billing.spec.ts
- frontend/e2e/ui-review-groups.ts
- frontend/e2e/ui-review.spec.ts
- frontend/src/AgreementAttachment.test.tsx
- frontend/src/Billing.test.tsx
- frontend/src/Dashboards.test.tsx
- frontend/src/IntegrationReadiness.test.tsx
- frontend/src/Navigation.test.tsx
- frontend/src/OnCall.test.tsx
- frontend/src/Payments.test.tsx
- frontend/src/Phase3B.test.tsx
- frontend/src/Phase3C.test.tsx
- frontend/src/PortalPolish.test.tsx
- frontend/src/PortalTickets.test.tsx
- frontend/src/Reminders.test.tsx
- frontend/src/RmmAlerts.test.tsx
- frontend/src/components/ConfirmInline.tsx
- frontend/src/components/DataTable.tsx
- frontend/src/components/FilePicker.tsx
- frontend/src/components/FilterBar.tsx
- frontend/src/components/Kit.test.tsx
- frontend/src/components/PageHeader.tsx
- frontend/src/components/SaveStatus.tsx
- frontend/src/components/States.tsx
- frontend/src/components/StatusBadge.tsx
- frontend/src/components/Toast.tsx
- frontend/src/components/useUrlState.ts
- frontend/src/format.test.ts
- frontend/src/format.ts
- frontend/src/main.tsx
- frontend/src/nav/navConfig.ts
- frontend/src/pages/Dashboard.tsx
- frontend/src/pages/OrgOpportunitiesCard.tsx
- frontend/src/pages/ProjectBoard.tsx
- frontend/src/pages/ProjectDetail.tsx
- frontend/src/pages/billing/BillingLayout.tsx
- frontend/src/pages/billing/CreditMemos.tsx
- frontend/src/pages/billing/Invoices.tsx
- frontend/src/pages/billing/LateFees.tsx
- frontend/src/pages/billing/Payments.tsx
- frontend/src/pages/billing/Receivables.tsx
- frontend/src/pages/billing/Reminders.tsx
- frontend/src/pages/billing/Runs.tsx
- frontend/src/pages/billing/StatementActions.tsx
- frontend/src/pages/crm/OpportunityPage.tsx
- frontend/src/pages/crm/Pipeline.tsx
- frontend/src/pages/quotes/QuotesList.tsx
- frontend/src/pages/reports/AgingReport.tsx
- frontend/src/portal/PortalAttachments.tsx
- frontend/src/ui.tsx
- scripts/e2e.sh
- ui.tsx

## Archive Location
.planning/archive/milestone-5/
Archived on 2026-12-17
