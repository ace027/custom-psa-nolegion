# Phase 24: UI review: client portal -- Context

## Phase Goal
Capture every client-portal page at 1280 and 390 px and write findings and proposals for the owner session in .planning/designs/ui-review/24-portal.md. Build plans follow after the owner agrees each page.

## Requirements Covered
- Owner request 2026-12-13: page-by-page UI review, group by group
- Pages: portal sign-in, tickets list, ticket detail, appointments, invoices list, invoice detail, devices, my details

## What Already Exists (from prior phases)
- Capture spec frontend/e2e/ui-review.spec.ts and groups in frontend/e2e/ui-review-groups.ts (phases 20-23); it signs in with the staff 'Dev login' only
- scripts/e2e.sh runs a throwaway database, API and Vite on free ports with DEV_LOGIN_ENABLED=true and ENVIRONMENT=development
- Portal sign-in is an emailed one-time link: app.auth.portal_sessions.issue_link_token(db, contact, ip) and /portal/verify#token=...; portal needs settings.portal_enabled and contact.portal_access
- Seed contacts: Dana Contoso (primary, billing contact) and Sam Frontdesk (not billing) at Contoso Dental; devices show only when org.assets_published and contact.portal_assets
- Agreed conventions C1-C9, B1-B6, S1-S3, A1-A2 in .planning/designs/ui-review/README.md; format of 23-admin-reports.md

## Key Design Decisions
- Two plans like phases 22-23: 24-01 capture, 24-02 findings; no app UI or seed changes until the owner agrees
- Portal sign-in for captures: new dev-only CLI `python -m app.dev_portal_link <email> [--devices]` that refuses unless ENVIRONMENT is development and DEV_LOGIN_ENABLED is true, connects with MIGRATION_DATABASE_URL, turns the portal on, grants the contact portal access (and with --devices publishes the org's devices and sets portal_assets), and prints one link token. It is a command, not an HTTP route, so it adds no remote way to sign in; only someone holding the database owner credentials can run it
- scripts/e2e.sh exports E2E_BACKEND_DIR, E2E_DATABASE_URL and E2E_MIGRATION_DATABASE_URL to the Playwright process so the spec can run that CLI
- Groups: 'portal' as dana@contoso-dental.example.com (billing, devices) and 'portal-limited' as sam@contoso-dental.example.com (no billing, no devices); the sign-in page is captured before signing in
- Captures never click send, reply, save, pay, book, cancel, sign out or export

## Plan Structure
- **Plan 24-01 (Wave 1)**: Portal capture groups -- Let the UI review capture sign in to the client portal on the throwaway e2e stack and capture every portal page for a billing contact and a limited contact.
- **Plan 24-02 (Wave 2)**: Findings and proposals for the client portal -- Write .planning/designs/ui-review/24-portal.md with per-page issues and A/B/C proposals, each ending with a pending Agreed line, ready for the owner session.
