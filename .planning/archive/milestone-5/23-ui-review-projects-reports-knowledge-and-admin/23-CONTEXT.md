# Phase 23: UI review: projects, reports, knowledge and admin -- Context

## Phase Goal
Capture every projects, reports, knowledge and admin page at 1280 and 390 px, and write findings and proposals for the owner session in .planning/designs/ui-review/23-*.md. Build plans follow after the owner agrees each page.

## Requirements Covered
- Owner request 2026-12-13: page-by-page UI review, group by group
- Pages: Projects and project detail; SLA, utilisation, aging and profitability reports and report schedules; knowledge (Hudu articles card; /kb now redirects); audit log; users; settings and its sub-pages; API keys; webhooks; automation; integrations; setup; profile
- Phase 22 left I4 here: where Procurement and Warranty sit in the menus

## What Already Exists (from prior phases)
- Capture spec frontend/e2e/ui-review.spec.ts and groups in frontend/e2e/ui-review-groups.ts (phase 20-22)
- Agreed conventions C1-C9, B1-B6, S1-S3 in .planning/designs/ui-review/README.md; format of 21-billing.md and 22-clients-sales.md
- Kit components in frontend/src/components (PageHeader with tabs, DataTable, FilterBar, PercentInput, SaveStatus, ConfirmInline, Toast with Undo)

## Key Design Decisions
- Two plans, like phase 22: 23-01 capture groups, 23-02 findings; no app or seed changes in this phase until the owner agrees
- Groups: 'admin-reports' as admin@example.com (every page) and 'admin-reports-tech' as tech@example.com (projects, project detail, the reports a tech can open, profile)
- Captures never click save, send, run, delete, revoke, rotate, test-send or connect
- Knowledge base: /kb/* redirects to /tickets; review where Hudu articles show (ticket and client cards) rather than a KB page

## Plan Structure
- **Plan 23-01 (Wave 1)**: Capture groups for projects, reports, knowledge and admin -- Add capture groups admin-reports and admin-reports-tech and run them clean at both widths.
- **Plan 23-02 (Wave 2)**: Findings and proposals for projects, reports, knowledge and admin -- Write .planning/designs/ui-review/23-admin-reports.md with per-page issues and A/B/C proposals, each ending with a pending Agreed line, ready for the owner session.
