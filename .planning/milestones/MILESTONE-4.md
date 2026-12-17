# Milestone 4: Redesign, billing, mail and deployment — Summary

## Completed
2026-12-17

## Goal
New navigation and layout, agreement billing and profitability, accounting mail and audit log, Azure deployment and onboarding.

## Metrics
| Metric | Value |
|--------|-------|
| Phases | 4 |
| Plans completed | 16/16 |
| Requirements satisfied | n/a |
| Key files | 75 created/modified |

## Phase Outcomes
| Phase | Name | Plans | Key Deliverable |
|-------|------|-------|-----------------|
| 16 | Front-end redesign (navigation and layout) | 4/4 | Icon rail with bookmarks, Admin sub-pages, command palette and a manager role |
| 17 | Agreement billing and profitability | 4/4 | Agreement-based billing (all-inclusive and block rollover) with profitability by agreement |
| 18 | Accounting mail and readable audit log | 4/4 | Accounting sender mailbox and a readable, filterable audit log |
| 19 | Azure deployment and onboarding wizard | 4/4 | Azure Bicep deployment and a setup wizard with Key Vault and consent flow |

## Key Decisions
- Keep one tax rate per client
- Permissions split with a manager role

## Files Created
- backend/alembic/versions/0040_user_nav_bookmarks.py
- backend/alembic/versions/0041_agreement_attachment_and_rollover.py
- backend/alembic/versions/0042_accounting_mailbox.py
- backend/alembic/versions/0043_onboarding_tokens.py
- backend/app/audit_text.py
- backend/app/billing.py
- backend/app/billing_repo.py
- backend/app/bootstrap_admin.py
- backend/app/config.py
- backend/app/keyvault.py
- backend/app/mail/graph.py
- backend/app/mail/ingest.py
- backend/app/main.py
- backend/app/models.py
- backend/app/notices.py
- backend/app/onboarding.py
- backend/app/onboarding_auth.py
- backend/app/repositories.py
- backend/app/routers/auth.py
- backend/app/routers/billing.py
- backend/app/routers/config.py
- backend/app/routers/onboarding.py
- backend/app/routers/tickets.py
- backend/app/routers/users.py
- backend/app/schemas.py
- backend/app/ticket_services.py
- backend/tests/mailfakes.py
- backend/tests/test_agreement_attachment.py
- backend/tests/test_agreement_billing.py
- backend/tests/test_audit.py
- backend/tests/test_audit_text.py
- backend/tests/test_bootstrap_admin.py
- backend/tests/test_graph_client.py
- backend/tests/test_keyvault.py
- backend/tests/test_mail_ingest.py
- backend/tests/test_nav_bookmarks.py
- backend/tests/test_notices.py
- backend/tests/test_onboarding.py
- backend/tests/test_onboarding_auth.py
- backend/tests/test_seed_and_migrations.py
- deploy/azure/deploy.sh
- deploy/azure/main.bicep
- deploy/azure/main.parameters.example.json
- docs/AZURE_DEPLOY.md
- docs/BILLING.md
- docs/ENTRA_SETUP.md
- docs/MAIL_SETUP.md
- docs/api/openapi.json
- frontend/src/AgreementAttachment.test.tsx
- frontend/src/App.tsx
- frontend/src/Bookmarks.test.tsx
- frontend/src/CommandPalette.test.tsx
- frontend/src/Navigation.test.tsx
- frontend/src/SettingsSplit.test.tsx
- frontend/src/api.ts
- frontend/src/nav/AdminLayout.tsx
- frontend/src/nav/AllPages.tsx
- frontend/src/nav/CommandPalette.tsx
- frontend/src/nav/Rail.tsx
- frontend/src/nav/navConfig.ts
- frontend/src/nav/useBookmarks.ts
- frontend/src/pages/Audit.test.tsx
- frontend/src/pages/Audit.tsx
- frontend/src/pages/Settings.tsx
- frontend/src/pages/TicketDetail.tsx
- frontend/src/pages/admin/settings/BillingSettings.tsx
- frontend/src/pages/admin/settings/GeneralSettings.tsx
- frontend/src/pages/admin/settings/MailCalendarSettings.test.tsx
- frontend/src/pages/admin/settings/MailCalendarSettings.tsx
- frontend/src/pages/admin/settings/PortalSettings.tsx
- frontend/src/pages/admin/settings/SalesSettings.tsx
- frontend/src/pages/admin/settings/SchedulingSettings.tsx
- frontend/src/pages/admin/settings/TicketSettings.tsx
- frontend/src/pages/billing/Agreements.tsx
- frontend/src/pages/reports/ProfitabilityReport.tsx

## Archive Location
.planning/archive/milestone-4/
Archived on 2026-12-17
