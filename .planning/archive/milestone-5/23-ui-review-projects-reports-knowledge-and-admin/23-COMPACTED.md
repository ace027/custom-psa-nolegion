---
phase: 23-ui-review-projects-reports-knowledge-and-admin
compacted: 2026-12-17
original_summaries: [23-01-SUMMARY.md, 23-02-SUMMARY.md, 23-03-SUMMARY.md, 23-04-SUMMARY.md, 23-05-SUMMARY.md, 23-06-SUMMARY.md, 23-07-SUMMARY.md, 23-08-SUMMARY.md, 23-09-SUMMARY.md, 23-10-SUMMARY.md, 23-11-SUMMARY.md]
requirements_satisfied: [Owner request 2026-12-13, Phase 22 I4 carry-over]
---

# Phase 23: UI review: projects, reports, knowledge and admin — Compacted Summary

## Deliverables
- 23-01 Capture groups for projects, reports, knowledge and admin (Complete): frontend/e2e/ui-review-groups.ts
- 23-02 Findings and proposals for projects, reports, knowledge and admin (Complete with Warnings): .planning/designs/ui-review/23-admin-reports.md, .planning/designs/ui-review/README.md
- 23-03 Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles (Complete): backend/app/hudu_articles.py, backend/app/integrations/hudu.py, backend/app/notices.py, backend/app/permissions.py, backend/app/project_schemas.py, backend/app/projects.py, backend/app/routers/auth.py, backend/app/routers/organizations.py, backend/app/routers/users.py, backend/app/schemas.py, backend/app/webhooks.py, backend/tests/test_api_keys.py, backend/tests/test_auth.py, backend/tests/test_hudu_articles.py, backend/tests/test_notices.py, backend/tests/test_permissions.py, backend/tests/test_projects_api.py, backend/tests/test_webhooks_api.py, docs/API_KEYS.md, docs/INTEGRATIONS.md, docs/PERMISSIONS.md, docs/WEBHOOKS.md, docs/api/openapi.json
- 23-04 Shell: admin URLs and side list, menus, reports tabs, shared settings list, api types (Complete): frontend/src/pages/ProjectDetail.tsx
- 23-05 Projects list, project detail, board and budget (Complete): frontend/src/pages/ProjectBoard.tsx
- 23-06 Report pages, report schedules and audit log (A2) (Complete)
- 23-07 Users, API keys, webhooks and automation (Complete)
- 23-08 Integrations, setup, profile and Hudu articles (Complete)
- 23-09 Settings: Tickets, Scheduling and General (Complete)
- 23-10 Settings: Mail and calendar, Billing, Portal, Sales (Complete)
- 23-11 Full suite and recapture (Complete): frontend/e2e/ui-review-groups.ts, frontend/src/AgreementAttachment.test.tsx, frontend/src/Dashboards.test.tsx, frontend/src/IntegrationReadiness.test.tsx, frontend/src/OnCall.test.tsx, frontend/src/RmmAlerts.test.tsx

## Decisions
- 23-01: Dropped reports-sla from admin-reports-tech. The /reports/* routes need report:read, which techs lack (permissions.py says revenue is not for techs), so the cap
- 23-01: Left admin-reports unchanged. Every slug stayed on its own URL for admin, and the project-detail link resolved to /projects/2.
- 23-02: Menus recommendations: Procurement becomes one Finance entry (only admin and billing hold procurement:read). Warranty moves to Clients & sales. All admin pages 
- 23-03: Money writes were already refused by the existing billing:write check (_require_billing, 403), which is stricter than the plan's invoice:read rule, so I kept it
- 23-03: Money visibility uses the key-aware _can helper, so an API key only sees money if it effectively holds invoice:read.
- 23-03: GET /users hides cost_rate_cents from API-key callers as well as from roles without user:manage.
- 23-07: Left the existing implementation as is, since it meets the plan and passes verification.
- 23-07: Automation Undo after archive re-creates the rule through createRule, because the API has no restore endpoint. The new rule gets a new id and its fired count st
- 23-11: The tab captures use /projects/2 instead of clicking through from the list. The capture spec took the tab count before the new page had rendered, so the tab cli

## Conventions and Open Questions
- 23-01 convention: Screenshots and findings are in .triad/ui/review/admin-reports/ and .triad/ui/review/admin-reports-tech/.
- 23-01 convention: The owner session should look at the api-keys and setup 404s. Both are app behaviour (no app files were changed).
- 23-01 convention: All other admin pages show no console errors, failed requests or horizontal overflow at either width.
- 23-02 convention: The owner session should agree A1-A2 first, then each page's Agreed line. The 10 Out of scope items include profitability figures that look wrong (Revenue $0.00
- 23-03 convention: Frontend: BudgetOut money fields, ProjectOut budget_cents and fixed_fee_cents, and GET /users cost_rate_cents can now be null
- 23-03 convention: MeOut has onboarding_enabled and staff_emails_enabled
- 23-03 convention: GET /organizations/{id}/hudu-articles and the hudu_url field are new.
- 23-04 convention: Report pages (wave 2) pass `reportTabs` from `pages/reports/ReportsTabs.tsx` to PageHeader's `tabs` prop.
- 23-04 convention: `SettingsList` is in `components/SettingsList.tsx`
- 23-04 convention: the settings sub-pages in 23-0x should use it.
- 23-06 convention: ReportLayout exports the helpers (PRESETS, presetDates, periodLabel, useReportRange, RANGE_ERROR). Its `tabs` prop defaults to true. ReportSchedules exports `ne
- 23-07 convention: permissionLabels.ts exports KEY_FORBIDDEN, PERMISSION_LABELS, PERMISSION_GROUPS and summarizePermissions.
- 23-07 convention: Users.tsx still exports ROLE_LABEL.
- 23-07 convention: These pages reuse RowMenu and itemCls from ./procurement/Vendors.
- 23-08 convention: HuduArticlesCard takes `ticketId` or `organizationId` plus `isAdmin`
- 23-08 convention: TicketDetail and OrganizationDetail both use it.
- 23-10 convention: TemplateField.tsx exports TemplateField, renderPreview, ClientEmailSwitch, useSettingsPatch and saveState, which other settings pages can reuse.
- 23-11 convention: Project id 2 is hard-coded in the capture groups. It is the first project in the dev seed, so update it if the seed order changes.

## Files Modified
| File | Change |
|------|--------|
| `frontend/e2e/ui-review-groups.ts` | 23-01: Capture groups for projects, reports, knowledge and admin |
| `.planning/designs/ui-review/23-admin-reports.md` | 23-02: Findings and proposals for projects, reports, knowledge and admin |
| `.planning/designs/ui-review/README.md` | 23-02: Findings and proposals for projects, reports, knowledge and admin |
| `backend/app/hudu_articles.py` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `backend/app/integrations/hudu.py` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `backend/app/notices.py` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `backend/app/permissions.py` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `backend/app/project_schemas.py` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `backend/app/projects.py` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `backend/app/routers/auth.py` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `backend/app/routers/organizations.py` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `backend/app/routers/users.py` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `backend/app/schemas.py` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `backend/app/webhooks.py` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `backend/tests/test_api_keys.py` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `backend/tests/test_auth.py` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `backend/tests/test_hudu_articles.py` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `backend/tests/test_notices.py` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `backend/tests/test_permissions.py` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `backend/tests/test_projects_api.py` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `backend/tests/test_webhooks_api.py` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `docs/API_KEYS.md` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `docs/INTEGRATIONS.md` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `docs/PERMISSIONS.md` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `docs/WEBHOOKS.md` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `docs/api/openapi.json` | 23-03: Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles |
| `frontend/src/pages/ProjectDetail.tsx` | 23-04: Shell: admin URLs and side list, menus, reports tabs, shared settings list, api types |
| `frontend/src/pages/ProjectBoard.tsx` | 23-05: Projects list, project detail, board and budget |
| `frontend/e2e/ui-review-groups.ts` | 23-11: Full suite and recapture |
| `frontend/src/AgreementAttachment.test.tsx` | 23-11: Full suite and recapture |
| `frontend/src/Dashboards.test.tsx` | 23-11: Full suite and recapture |
| `frontend/src/IntegrationReadiness.test.tsx` | 23-11: Full suite and recapture |
| `frontend/src/OnCall.test.tsx` | 23-11: Full suite and recapture |
| `frontend/src/RmmAlerts.test.tsx` | 23-11: Full suite and recapture |

## Verification
- 23-01 (Owner request 2026-12-13): 4/4 verification commands passed
- 23-02 (Owner request 2026-12-13, Phase 22 I4 carry-over): 4/4 verification commands passed
- 23-03: 5/5 verification commands passed
- 23-04: 4/4 verification commands passed
- 23-05: 2/2 verification commands passed
- 23-06: 2/2 verification commands passed
- 23-07: 2/2 verification commands passed
- 23-08: 2/2 verification commands passed
- 23-09: 2/2 verification commands passed
- 23-10: 2/2 verification commands passed
- 23-11: 6/6 verification commands passed

## Agents
- 23-01: engineering-frontend-developer
- 23-02: design-ui-designer
- 23-03: engineering-backend-architect
- 23-04: engineering-frontend-developer
- 23-05: engineering-frontend-developer
- 23-06: engineering-frontend-developer
- 23-07: engineering-frontend-developer
- 23-08: engineering-frontend-developer
- 23-09: engineering-frontend-developer
- 23-10: engineering-frontend-developer
- 23-11: engineering-frontend-developer

## Also Covered
- backend/app/routers/projects.py
- backend/tests/test_webhooks.py
- backend/tests/test_zz_api_contract.py
- frontend/src/App.tsx
- frontend/src/nav/navConfig.ts
- frontend/src/nav/AdminLayout.tsx
- frontend/src/nav/AllPages.tsx
- frontend/src/nav/CommandPalette.tsx
- frontend/src/nav/Rail.tsx
- frontend/src/pages/Settings.tsx
- frontend/src/pages/reports/ReportsTabs.tsx
- frontend/src/components/SettingsList.tsx
- frontend/src/api.ts
- frontend/src/Navigation.test.tsx
- frontend/src/Bookmarks.test.tsx
- frontend/src/SettingsSplit.test.tsx
- frontend/src/CommandPalette.test.tsx
- frontend/src/App.test.tsx
- frontend/src/components/Kit.test.tsx
- frontend/src/pages/Projects.tsx
- frontend/src/Projects.test.tsx
- frontend/src/pages/reports/SlaReport.tsx
- frontend/src/pages/reports/UtilisationReport.tsx
- frontend/src/pages/reports/AgingReport.tsx
- frontend/src/pages/reports/ProfitabilityReport.tsx
- frontend/src/pages/reports/ReportSchedules.tsx
- frontend/src/pages/reports/ReportLayout.tsx
- frontend/src/pages/billing/Reports.tsx
- frontend/src/pages/Audit.tsx
- frontend/src/pages/auditLabels.ts
- frontend/src/Reports.test.tsx
- frontend/src/pages/Audit.test.tsx
- frontend/src/Billing.test.tsx
- frontend/src/pages/Users.tsx
- frontend/src/pages/ApiKeys.tsx
- frontend/src/pages/permissionLabels.ts
- frontend/src/pages/Webhooks.tsx
- frontend/src/pages/Automation.tsx
- frontend/src/ApiKeys.test.tsx
- frontend/src/Webhooks.test.tsx
- frontend/src/Automation.test.tsx
- frontend/src/Phase1A.test.tsx
- frontend/src/pages/Integrations.tsx
- frontend/src/pages/admin/Setup.tsx
- frontend/src/pages/Profile.tsx
- frontend/src/pages/HuduArticlesCard.tsx
- frontend/src/pages/OrganizationDetail.tsx
- frontend/src/Integrations.test.tsx
- frontend/src/pages/admin/Setup.test.tsx
- frontend/src/Profile.test.tsx
- frontend/src/HuduArticles.test.tsx
- frontend/src/Clients.test.tsx
- frontend/src/pages/admin/settings/TicketSettings.tsx
- frontend/src/pages/admin/settings/SchedulingSettings.tsx
- frontend/src/pages/admin/settings/GeneralSettings.tsx
- frontend/src/Phase2A.test.tsx
- frontend/src/Phase3A.test.tsx
- frontend/src/SettingsTickets.test.tsx
- frontend/src/pages/admin/settings/MailCalendarSettings.tsx
- frontend/src/pages/admin/settings/BillingSettings.tsx
- frontend/src/pages/admin/settings/PortalSettings.tsx
- frontend/src/pages/admin/settings/SalesSettings.tsx
- frontend/src/pages/admin/settings/TemplateField.tsx
- frontend/src/pages/LateFeesCard.tsx
- frontend/src/pages/RemindersCard.tsx
- frontend/src/pages/admin/settings/MailCalendarSettings.test.tsx
- frontend/src/BillingSetup.test.tsx
- frontend/src/Reminders.test.tsx
- frontend/src/PortalPolish.test.tsx
- frontend/src/Crm.test.tsx
- frontend/src/OutlookSync.test.tsx
- frontend/src/vite-env.d.ts
