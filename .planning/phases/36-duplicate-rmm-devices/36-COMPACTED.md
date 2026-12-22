---
phase: 36-duplicate-rmm-devices
compacted: 2026-12-22
original_summaries: [36-01-SUMMARY.md, 36-02-SUMMARY.md]
requirements_satisfied: [REQ-26]
---

# Phase 36: Duplicate RMM devices — Compacted Summary

## Deliverables
- 36-01 Proxy routes and one asset per machine (Complete): backend/app/asset_sync.py, backend/app/integrations/custom_rmm.py, backend/app/rmm_webhooks.py, backend/app/routers/rmm.py, backend/tests/test_custom_rmm_adapter.py, backend/tests/test_rmm_device_sync.py, backend/tests/test_rmm_proxy.py, backend/tests/test_rmm_webhook_alerts.py
- 36-02 Merge and Remove on the device page (Complete): frontend/src/pages/rmm/RmmDevice.test.tsx, frontend/src/pages/rmm/RmmDevice.tsx, frontend/src/pages/rmm/RmmDevices.test.tsx, frontend/src/pages/rmm/RmmDevices.tsx, frontend/src/rmm/types.ts

## Decisions
- 36-01: Records are de-duplicated by device id, and the later (merged or archived) listing wins.
- 36-01: Live records are applied before gone ones, so record order does not matter.
- 36-02: "Remove" shows for active devices only, when offline or without a live agent (revoked counts as not live)
- 36-02: Shell session recordings stay viewable on merged and removed devices, since they are history rather than device actions
- 36-02: When the original's name cannot be loaded, the duplicate line reads "Possible duplicate of another device" with no link; a merged device still links to its targ

## Conventions and Open Questions
- 36-01 convention: The frontend calls `POST /api/v1/rmm/proxy/devices/{id}/merge` and `.../archive`. A 503 from the RMM reaches it as 502 `rmm_unavailable` even though the change 
- 36-01 convention: A 409 body from the RMM passes through unchanged.

## Files Modified
| File | Change |
|------|--------|
| `backend/app/asset_sync.py` | 36-01: Proxy routes and one asset per machine |
| `backend/app/integrations/custom_rmm.py` | 36-01: Proxy routes and one asset per machine |
| `backend/app/rmm_webhooks.py` | 36-01: Proxy routes and one asset per machine |
| `backend/app/routers/rmm.py` | 36-01: Proxy routes and one asset per machine |
| `backend/tests/test_custom_rmm_adapter.py` | 36-01: Proxy routes and one asset per machine |
| `backend/tests/test_rmm_device_sync.py` | 36-01: Proxy routes and one asset per machine |
| `backend/tests/test_rmm_proxy.py` | 36-01: Proxy routes and one asset per machine |
| `backend/tests/test_rmm_webhook_alerts.py` | 36-01: Proxy routes and one asset per machine |
| `frontend/src/pages/rmm/RmmDevice.test.tsx` | 36-02: Merge and Remove on the device page |
| `frontend/src/pages/rmm/RmmDevice.tsx` | 36-02: Merge and Remove on the device page |
| `frontend/src/pages/rmm/RmmDevices.test.tsx` | 36-02: Merge and Remove on the device page |
| `frontend/src/pages/rmm/RmmDevices.tsx` | 36-02: Merge and Remove on the device page |
| `frontend/src/rmm/types.ts` | 36-02: Merge and Remove on the device page |

## Verification
- 36-01 (REQ-26): 4/4 verification commands passed
- 36-02 (REQ-26): 5/5 verification commands passed

## Agents
- 36-01: engineering-backend-architect
- 36-02: engineering-frontend-developer
