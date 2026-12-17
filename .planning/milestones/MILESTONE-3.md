# Milestone 3: Knowledge, portal and owner verification — Summary

## Completed
2026-12-17

## Goal
Knowledge base, client portal polish and the owner's manual test pass.

## Metrics
| Metric | Value |
|--------|-------|
| Phases | 3 |
| Plans completed | 6/6 |
| Requirements satisfied | n/a |
| Key files | 36 created/modified |

## Phase Outcomes
| Phase | Name | Plans | Key Deliverable |
|-------|------|-------|-----------------|
| 13 | Knowledge base | 2/2 | Knowledge base for staff and portal, with article suggestions on tickets |
| 14 | Portal polish | 3/3 | Portal Microsoft sign-in, attachments, contact self-service and CSV export |
| 15 | Verify (owner manual testing) | 1/1 | Owner verification runbook (.planning/VERIFY.md) |

## Key Decisions
- No payment processor; portal payments stay manual
- Owner manual testing deferred to a final Verify phase

## Files Created
- .env.example
- .planning/memory/PREFERENCES.md
- README.md
- backend/alembic/versions/0035_portal_polish.py
- backend/app/auth/oidc.py
- backend/app/config.py
- backend/app/models.py
- backend/app/portal.py
- backend/app/portal_files.py
- backend/app/portal_schemas.py
- backend/app/repositories.py
- backend/app/routers/organizations.py
- backend/app/routers/portal.py
- backend/app/schemas.py
- backend/app/services.py
- backend/tests/test_organizations.py
- backend/tests/test_portal_polish.py
- backend/tests/test_portal_sso.py
- backend/tests/test_seed_and_migrations.py
- backend/tests/test_tickets.py
- backend/tests/test_zz_api_contract.py
- docs/PORTAL.md
- docs/PORTAL_SSO.md
- docs/api/openapi.json
- docs/verify/RUNBOOK.md
- docs/verify/kb.md
- frontend/src/App.tsx
- frontend/src/KnowledgeBase.test.tsx
- frontend/src/api.ts
- frontend/src/pages/KbSuggestionsCard.tsx
- frontend/src/pages/TicketDetail.tsx
- frontend/src/pages/kb/ArticlePage.tsx
- frontend/src/pages/kb/KnowledgeBase.tsx
- frontend/src/portal/KbPages.tsx
- frontend/src/portal/PortalApp.tsx
- test_seed_and_migrations.py

## Archive Location
.planning/archive/milestone-3/
Archived on 2026-12-17
