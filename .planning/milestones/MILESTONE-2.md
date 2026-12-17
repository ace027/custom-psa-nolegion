# Milestone 2: Automation, projects, sales and operations — Summary

## Completed
2026-12-17

## Goal
RMM alerts to tickets, automation and API, projects and project billing, CRM and renewals, procurement, reporting and integration readiness.

## Metrics
| Metric | Value |
|--------|-------|
| Phases | 7 |
| Plans completed | 24/24 |
| Requirements satisfied | n/a |
| Key files | 238 created/modified |

## Phase Outcomes
| Phase | Name | Plans | Key Deliverable |
|-------|------|-------|-----------------|
| 6 | RMM alerts to tickets | 3/3 | NinjaOne alerts polled into tickets with a device chip |
| 7 | Automation & API | 4/4 | Hashed scoped API keys, signed outbound webhooks and a rules engine with dry run |
| 8 | Projects & project billing | 4/4 | Projects with phases, tasks, budget vs actual, fixed-fee and capped T&M billing |
| 9 | CRM & renewals | 3/3 | Sales pipeline, forecast, quote links and renewal reminders |
| 10 | Procurement & inventory | 3/3 | Vendors, purchase orders, receiving, inventory and delivery billing with markup |
| 11 | Reporting & dashboards | 3/3 | SLA, utilisation, aging and profitability reports, role dashboards and scheduled report emails |
| 12 | Integration readiness | 4/4 | Ticket sources, automation time kept out of billing, /api/v1 and a committed OpenAPI spec |

## Key Decisions
- Ticket sources: manual, email, portal, rmm, api, rule
- API moves to /api/v1 with no /api alias
- Automation time is reported as its own column, outside utilisation % and labour cost
- No data import from another PSA

## Files Created
- .planning/memory/PREFERENCES.md
- DeliverIn.quantity
- Ticket.asset
- Ticket.asset_id
- audit.snapshot
- backend/alembic/versions/0027_rmm_alerts.py
- backend/alembic/versions/0028_automation_api.py
- backend/alembic/versions/0029_projects.py
- backend/alembic/versions/0030_crm.py
- backend/alembic/versions/0031_procurement.py
- backend/alembic/versions/0032_reporting.py
- backend/app/api_keys.py
- backend/app/asset_schemas.py
- backend/app/audit.py
- backend/app/billing_repo.py
- backend/app/config.py
- backend/app/context.py
- backend/app/dashboards.py
- backend/app/deps.py
- backend/app/events.py
- backend/app/integration_services.py
- backend/app/integrations/base.py
- backend/app/integrations/ninjaone.py
- backend/app/main.py
- backend/app/models.py
- backend/app/notifications.py
- backend/app/openapi_export.py
- backend/app/permissions.py
- backend/app/procurement.py
- backend/app/procurement_schemas.py
- backend/app/project_schemas.py
- backend/app/projects.py
- backend/app/report_metrics.py
- backend/app/report_schedules.py
- backend/app/report_schemas.py
- backend/app/reports.py
- backend/app/rmm_alerts.py
- backend/app/routers/api_keys.py
- backend/app/routers/auth.py
- backend/app/routers/dashboards.py
- backend/app/routers/integrations.py
- backend/app/routers/procurement.py
- backend/app/routers/projects.py
- backend/app/routers/reports.py
- backend/app/routers/users.py
- backend/app/routers/webhooks.py
- backend/app/schemas.py
- backend/app/ticket_services.py
- backend/app/ticket_views.py
- backend/app/webhooks.py
- backend/app/worker.py
- backend/tests/conftest.py
- backend/tests/test_api_keys.py
- backend/tests/test_api_v1_and_openapi.py
- backend/tests/test_asset_sync.py
- backend/tests/test_assets_api.py
- backend/tests/test_audit.py
- backend/tests/test_auth.py
- backend/tests/test_automation_api.py
- backend/tests/test_automation_schema.py
- backend/tests/test_automation_time.py
- backend/tests/test_billing_config.py
- backend/tests/test_billing_db_guards.py
- backend/tests/test_billing_permissions_audit.py
- backend/tests/test_billing_runs.py
- backend/tests/test_block_agreements.py
- backend/tests/test_block_billing.py
- backend/tests/test_calendar_sync.py
- backend/tests/test_calendar_sync_api.py
- backend/tests/test_client_notices.py
- backend/tests/test_config.py
- backend/tests/test_credit_memos.py
- backend/tests/test_crm_api.py
- backend/tests/test_crm_schema.py
- backend/tests/test_csat.py
- backend/tests/test_dashboards.py
- backend/tests/test_events.py
- backend/tests/test_expenses.py
- backend/tests/test_integrations.py
- backend/tests/test_invoice_emails.py
- backend/tests/test_invoicing.py
- backend/tests/test_isolation.py
- backend/tests/test_late_fees.py
- backend/tests/test_mail_ingest.py
- backend/tests/test_notice_permissions_audit.py
- backend/tests/test_notices.py
- backend/tests/test_notifications.py
- backend/tests/test_oncall_api.py
- backend/tests/test_organizations.py
- backend/tests/test_payment_db_guards.py
- backend/tests/test_payment_permissions_audit.py
- backend/tests/test_payments.py
- backend/tests/test_permissions.py
- backend/tests/test_portal.py
- backend/tests/test_portal_appointments.py
- backend/tests/test_procurement.py
- backend/tests/test_procurement_api.py
- backend/tests/test_procurement_schema.py
- backend/tests/test_project_billing.py
- backend/tests/test_projects.py
- backend/tests/test_projects_api.py
- backend/tests/test_projects_schema.py
- backend/tests/test_proration.py
- backend/tests/test_quoting.py
- backend/tests/test_report_metrics.py
- backend/tests/test_report_schedules.py
- backend/tests/test_reports.py
- backend/tests/test_reports_api.py
- backend/tests/test_rmm_alerts.py
- backend/tests/test_rmm_alerts_api.py
- backend/tests/test_rmm_alerts_schema.py
- backend/tests/test_scheduling_api.py
- backend/tests/test_seed_and_migrations.py
- backend/tests/test_sites_contacts.py
- backend/tests/test_statements.py
- backend/tests/test_ticket_links.py
- backend/tests/test_ticket_statuses.py
- backend/tests/test_ticket_types_fields.py
- backend/tests/test_tickets_phase1a.py
- backend/tests/test_tickets_phase1b.py
- backend/tests/test_timekeeping.py
- backend/tests/test_timesheet_approval.py
- backend/tests/test_triage_attachments.py
- backend/tests/test_users.py
- backend/tests/test_vendor_adapters.py
- backend/tests/test_webhooks.py
- backend/tests/test_webhooks_api.py
- backend/tests/test_zz_api_contract.py
- backend/tests/vendorfakes.py
- config_services.py
- dashboards.py
- docs/API.md
- docs/API_KEYS.md
- docs/AUTOMATION.md
- docs/BILLING.md
- docs/CRM.md
- docs/DEVELOPMENT.md
- docs/ENTRA_SETUP.md
- docs/PORTAL.md
- docs/PROCUREMENT.md
- docs/REPORTS.md
- docs/SCHEDULING.md
- docs/WEBHOOKS.md
- docs/api/openapi.json
- docs/verify/automation-api.md
- docs/verify/crm.md
- docs/verify/dispatch-board.md
- docs/verify/phase-1.md
- docs/verify/portal.md
- docs/verify/procurement.md
- docs/verify/reports.md
- docs/verify/rmm-alerts.md
- docs/verify/tickets-phase1c.md
- docs/verify/time-phase2a.md
- frontend/e2e/dispatch.spec.ts
- frontend/src/ApiKeys.test.tsx
- frontend/src/App.test.tsx
- frontend/src/App.tsx
- frontend/src/Automation.test.tsx
- frontend/src/Billing.test.tsx
- frontend/src/Block.test.tsx
- frontend/src/Crm.test.tsx
- frontend/src/Dashboards.test.tsx
- frontend/src/Dispatch.test.tsx
- frontend/src/IntegrationReadiness.test.tsx
- frontend/src/Integrations.test.tsx
- frontend/src/OnCall.test.tsx
- frontend/src/OutlookSync.test.tsx
- frontend/src/Payments.test.tsx
- frontend/src/Phase1A.test.tsx
- frontend/src/Phase1C.test.tsx
- frontend/src/Phase2A.test.tsx
- frontend/src/Phase3A.test.tsx
- frontend/src/Phase3B.test.tsx
- frontend/src/Phase3C.test.tsx
- frontend/src/Portal.test.tsx
- frontend/src/PortalAppointments.test.tsx
- frontend/src/Procurement.test.tsx
- frontend/src/Profile.test.tsx
- frontend/src/Projects.test.tsx
- frontend/src/Quotes.test.tsx
- frontend/src/Reminders.test.tsx
- frontend/src/Reports.test.tsx
- frontend/src/RmmAlerts.test.tsx
- frontend/src/TicketAppointments.test.tsx
- frontend/src/Tickets.test.tsx
- frontend/src/Webhooks.test.tsx
- frontend/src/api.test.ts
- frontend/src/api.ts
- frontend/src/branding.ts
- frontend/src/clientScope.ts
- frontend/src/main.tsx
- frontend/src/pages/ApiKeys.tsx
- frontend/src/pages/Automation.tsx
- frontend/src/pages/Dashboard.tsx
- frontend/src/pages/Expenses.tsx
- frontend/src/pages/Integrations.tsx
- frontend/src/pages/Login.tsx
- frontend/src/pages/OrgAssetsCard.tsx
- frontend/src/pages/OrgBillingCard.tsx
- frontend/src/pages/OrgInventoryCard.tsx
- frontend/src/pages/OrgOpportunitiesCard.tsx
- frontend/src/pages/OrganizationDetail.tsx
- frontend/src/pages/Organizations.tsx
- frontend/src/pages/ProjectDetail.tsx
- frontend/src/pages/RmmAlertsCard.tsx
- frontend/src/pages/Search.tsx
- frontend/src/pages/Settings.tsx
- frontend/src/pages/TicketDetail.tsx
- frontend/src/pages/Timesheet.tsx
- frontend/src/pages/Users.tsx
- frontend/src/pages/WarrantyReport.tsx
- frontend/src/pages/Webhooks.tsx
- frontend/src/pages/billing/Invoices.tsx
- frontend/src/pages/billing/Reports.tsx
- frontend/src/pages/billing/StatementActions.tsx
- frontend/src/pages/crm/Forecast.tsx
- frontend/src/pages/crm/Leads.tsx
- frontend/src/pages/crm/OpportunityPage.tsx
- frontend/src/pages/crm/Pipeline.tsx
- frontend/src/pages/crm/Renewals.tsx
- frontend/src/pages/crm/Sales.tsx
- frontend/src/pages/procurement/Inventory.tsx
- frontend/src/pages/procurement/MarkupRules.tsx
- frontend/src/pages/procurement/PurchaseOrderPage.tsx
- frontend/src/pages/procurement/PurchaseOrders.tsx
- frontend/src/pages/procurement/Vendors.tsx
- frontend/src/pages/quotes/QuotePage.tsx
- frontend/src/pages/quotes/QuotesList.tsx
- frontend/src/pages/quotes/SurveyPage.tsx
- frontend/src/pages/reports/AgingReport.tsx
- frontend/src/pages/reports/ProfitabilityReport.tsx
- frontend/src/pages/reports/ReportSchedules.tsx
- frontend/src/pages/reports/SlaReport.tsx
- frontend/src/pages/reports/UtilisationReport.tsx
- frontend/src/portal/PortalApp.tsx
- frontend/src/vite-env.d.ts
- purchase_orders.number

## Archive Location
.planning/archive/milestone-2/
Archived on 2026-12-17
