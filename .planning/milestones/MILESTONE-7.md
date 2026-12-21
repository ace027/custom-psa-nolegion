# Milestone 7: Operate the RMM from the PSA — Summary

## Completed
2026-12-21

## Goal
On-behalf-of technician authority and an RMM tab: devices, enrollment, actions, bulk actions, scans, remote shell and admin pages.

## Metrics
| Metric | Value |
|--------|-------|
| Phases | 5 |
| Plans completed | 14/14 |
| Requirements satisfied | n/a |
| Key files | 51 created/modified |

## Phase Outcomes
| Phase | Name | Plans | Key Deliverable |
|-------|------|-------|-----------------|
| 28 | Technician sign-in to the RMM and backend proxy | 3/3 | Per-technician RMM connect (consent plus encrypted refresh token) and a permission-gated proxy with a route allowlist |
| 29 | RMM tab: devices and enrollment | 3/3 | RMM tab: device list and page, enrollment tokens, and device approve/reject/revoke |
| 30 | Actions, bulk actions, scans and action runs | 3/3 | Device and bulk actions (50-device cap), inventory scans, action runs, and ticket-linked runs logging automation time |
| 31 | Remote shell and hardware-key registration | 3/3 | Remote shell over xterm with hardware-key (WebAuthn) grants, key registration and session recordings |
| 32 | RMM admin pages | 2/2 | Admin pages for RMM webhooks (create, rotate, dead letters, replay) and the action catalog upload |

## Key Decisions
- Technician RMM tokens: one-time consent plus refresh-token redemption instead of a jwt-bearer on-behalf-of exchange (owner, 2026-12-19)
- Browser shell connects straight to the RMM relay with a one-time ticket; every other call goes through the PSA proxy
- Shell grants require a user-verified hardware key (PIN required)
- Follow-ups carried to the next milestone: PSA #40 with RMM #16 (shell rejection reason), PSA #45 with RMM #18 (keys on the profile page), backlog FR-1 to FR-6

## Files Created
- RmmWebhook.client_ids
- backend/alembic/versions/0049_site_rmm_site_id.py
- backend/alembic/versions/0050_ticket_rmm_runs.py
- backend/app/auth/oidc.py
- backend/app/integrations/custom_rmm.py
- backend/app/main.py
- backend/app/models.py
- backend/app/rmm_push.py
- backend/app/rmm_runs.py
- backend/app/rmm_webhooks.py
- backend/app/routers/auth.py
- backend/app/routers/rmm.py
- backend/tests/conftest.py
- backend/tests/test_rmm_connect.py
- backend/tests/test_rmm_context.py
- backend/tests/test_rmm_proxy.py
- backend/tests/test_rmm_push.py
- backend/tests/test_rmm_runs.py
- backend/tests/test_rmm_webhook_alerts.py
- backend/tests/test_seed_and_migrations.py
- backend/tests/test_zz_api_contract.py
- docker-compose.yml
- docs/INTEGRATIONS.md
- docs/api/openapi.json
- docs/dev-server.md
- frontend/package-lock.json
- frontend/package.json
- frontend/src/App.tsx
- frontend/src/Navigation.test.tsx
- frontend/src/nav/navConfig.ts
- frontend/src/pages/rmm/RmmCatalog.test.tsx
- frontend/src/pages/rmm/RmmCatalog.tsx
- frontend/src/pages/rmm/RmmDevice.test.tsx
- frontend/src/pages/rmm/RmmDevice.tsx
- frontend/src/pages/rmm/RmmDevices.test.tsx
- frontend/src/pages/rmm/RmmDevices.tsx
- frontend/src/pages/rmm/RmmEnrollment.test.tsx
- frontend/src/pages/rmm/RmmEnrollment.tsx
- frontend/src/pages/rmm/RmmWebhooks.test.tsx
- frontend/src/pages/rmm/RmmWebhooks.tsx
- frontend/src/rmm/ActionDialog.test.tsx
- frontend/src/rmm/ActionDialog.tsx
- frontend/src/rmm/RmmErrorBanner.tsx
- frontend/src/rmm/RmmShell.test.tsx
- frontend/src/rmm/RmmShell.tsx
- frontend/src/rmm/ShellDialog.test.tsx
- frontend/src/rmm/ShellDialog.tsx
- frontend/src/rmm/Sparkline.tsx
- frontend/src/rmm/api.ts
- frontend/src/rmm/types.ts
- rmm_runs.py

## Archive Location
.planning/archive/milestone-7/
Archived on 2026-12-21
