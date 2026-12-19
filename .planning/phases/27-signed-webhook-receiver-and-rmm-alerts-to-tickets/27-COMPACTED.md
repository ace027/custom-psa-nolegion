---
phase: 27-signed-webhook-receiver-and-rmm-alerts-to-tickets
compacted: 2026-12-19
original_summaries: [27-01-SUMMARY.md, 27-02-SUMMARY.md]
requirements_satisfied: [REQ-18]
---

# Phase 27: Signed webhook receiver and RMM alerts to tickets — Compacted Summary

## Deliverables
- 27-01 Signed webhook receiver, replay table and secret rotation (Complete): backend/tests/test_rmm_push.py, backend/tests/test_zz_api_contract.py
- 27-02 RMM offline alerts to tickets, clear re-check and settings UI (Complete): backend/tests/test_integrations.py

## Decisions
- 27-01: the receiver is on the API contract test's PUBLIC list because the signature is its authentication
- 27-02: In test_integrations.py I replaced the stale reject case rather than deleting it, so rmm still has an unknown-alert-key rejection test.

## Conventions and Open Questions
- 27-01 convention: 27-02 replaces rmm_webhooks.handle_event(ctx, integration, event, now) and returns 'ok' or 'ignored'. A VendorError raised there rolls back the event row and re
- 27-02 convention: recheck_due prunes rmm_webhook_events inside a savepoint and only logs if it fails. Without GRANT DELETE ON rmm_webhook_events TO psa_app (escalation #1), the p

## Files Modified
| File | Change |
|------|--------|
| `backend/tests/test_rmm_push.py` | 27-01: Signed webhook receiver, replay table and secret rotation |
| `backend/tests/test_zz_api_contract.py` | 27-01: Signed webhook receiver, replay table and secret rotation |
| `backend/tests/test_integrations.py` | 27-02: RMM offline alerts to tickets, clear re-check and settings UI |

## Verification
- 27-01 (REQ-18): 7/7 verification commands passed
- 27-02 (REQ-18): 6/6 verification commands passed

## Agents
- 27-01: engineering-backend-architect
- 27-02: engineering-backend-architect

## Also Covered
- backend/alembic/versions/0047_rmm_webhook_events.py
- backend/app/models.py
- backend/tests/conftest.py
- backend/tests/test_seed_and_migrations.py
- backend/app/rmm_webhooks.py
- backend/app/routers/rmm_webhooks.py
- backend/app/main.py
- backend/app/integration_services.py
- backend/app/routers/integrations.py
- backend/tests/test_rmm_webhooks.py
- docs/api/openapi.json
- backend/app/rmm_webhooks.py
- backend/app/integrations/custom_rmm.py
- backend/app/integrations/registry.py
- backend/app/integration_services.py
- backend/app/worker.py
- backend/tests/test_rmm_webhook_alerts.py
- backend/tests/test_custom_rmm_adapter.py
- frontend/src/pages/Integrations.tsx
- frontend/src/api.ts
- frontend/src/Integrations.test.tsx
- frontend/src/pages/RmmAlertsCard.tsx
- backend/alembic/versions/0047_rmm_webhook_events.py
