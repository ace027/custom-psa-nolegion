---
phase: 29-rmm-tab-devices-and-enrollment
compacted: 2026-12-19
original_summaries: [29-01-SUMMARY.md, 29-02-SUMMARY.md, 29-03-SUMMARY.md]
requirements_satisfied: [REQ-20]
---

# Phase 29: RMM tab: devices and enrollment — Compacted Summary

## Deliverables
- 29-01 RMM site ids, context and device-to-PSA endpoints (Complete): backend/alembic/versions/0049_site_rmm_site_id.py, backend/app/models.py, backend/app/rmm_push.py, backend/app/routers/rmm.py, backend/tests/test_rmm_context.py, backend/tests/test_rmm_proxy.py, backend/tests/test_rmm_push.py, backend/tests/test_seed_and_migrations.py, docs/api/openapi.json
- 29-02 RMM nav, device list and device page (Complete): frontend/src/App.tsx, frontend/src/Navigation.test.tsx, frontend/src/nav/navConfig.ts, frontend/src/pages/rmm/RmmDevice.test.tsx, frontend/src/pages/rmm/RmmDevice.tsx, frontend/src/pages/rmm/RmmDevices.test.tsx, frontend/src/pages/rmm/RmmDevices.tsx, frontend/src/rmm/RmmErrorBanner.tsx, frontend/src/rmm/Sparkline.tsx, frontend/src/rmm/api.ts, frontend/src/rmm/types.ts
- 29-03 Enrollment page and device approve, reject and revoke (Complete): frontend/src/App.tsx, frontend/src/pages/rmm/RmmDevice.test.tsx, frontend/src/pages/rmm/RmmDevice.tsx, frontend/src/pages/rmm/RmmEnrollment.test.tsx, frontend/src/pages/rmm/RmmEnrollment.tsx

## Decisions
- 29-01: Changed the router prefix from /rmm/proxy to /rmm so the new endpoints can share the router; the proxy paths are now "/proxy/{path:path}", so URLs and generated
- 29-02: Metrics shown are cpu.usage_pct and mem.used_bytes, from rmm-proto telemetry.rs. disk.free_bytes:<mount> is not queryable because the metrics API only accepts [
- 29-02: Device page sections are Cards on one page; PageHeader tabs are path-based and don't fit the single route.
- 29-02: The Offline filter is applied on the page (offline_since set) with no status sent to the RMM, as the context says.
- 29-03: The create dialog is a hand-rolled modal that copies NewTicketDialog's focus trap, because there is no shared dialog component.
- 29-03: Revoke confirms with the existing ConfirmInline, placed above the table.
- 29-03: The token interfaces live in RmmEnrollment.tsx because `types.ts` is not in my file list.

## Conventions and Open Questions
- 29-01 convention: GET /api/v1/rmm/context returns {clients:[{organization_id,name,rmm_client_id,sites:[{site_id,name,rmm_site_id|null}]}]}, orgs and sites sorted by name, archive
- 29-02 convention: Plan 29-03 replaces RmmEnrollmentPlaceholder in App.tsx with RmmEnrollment
- 29-02 convention: the route /rmm/enrollment is already there.
- 29-02 convention: Reuse rmmPost, RmmErrorBanner and the ["rmm","context"] query key. After device actions, invalidate ["rmm","device", id].
- 29-03 convention: The mock server with enrollment and pending-device routes is /tmp/claude-0/s/278658274820/scratchpad/mock2.cjs, on port 4181.
- 29-03 convention: The ui-debug steps file is /home/user/custom-psa-nolegion/.triad/ui/steps29-03.json.
- 29-03 convention: The ["rmm","enrollment-tokens"] query key is invalidated after revoke and after the create dialog closes.

## Files Modified
| File | Change |
|------|--------|
| `backend/alembic/versions/0049_site_rmm_site_id.py` | 29-01: RMM site ids, context and device-to-PSA endpoints |
| `backend/app/models.py` | 29-01: RMM site ids, context and device-to-PSA endpoints |
| `backend/app/rmm_push.py` | 29-01: RMM site ids, context and device-to-PSA endpoints |
| `backend/app/routers/rmm.py` | 29-01: RMM site ids, context and device-to-PSA endpoints |
| `backend/tests/test_rmm_context.py` | 29-01: RMM site ids, context and device-to-PSA endpoints |
| `backend/tests/test_rmm_proxy.py` | 29-01: RMM site ids, context and device-to-PSA endpoints |
| `backend/tests/test_rmm_push.py` | 29-01: RMM site ids, context and device-to-PSA endpoints |
| `backend/tests/test_seed_and_migrations.py` | 29-01: RMM site ids, context and device-to-PSA endpoints |
| `docs/api/openapi.json` | 29-01: RMM site ids, context and device-to-PSA endpoints |
| `frontend/src/App.tsx` | 29-02: RMM nav, device list and device page |
| `frontend/src/Navigation.test.tsx` | 29-02: RMM nav, device list and device page |
| `frontend/src/nav/navConfig.ts` | 29-02: RMM nav, device list and device page |
| `frontend/src/pages/rmm/RmmDevice.test.tsx` | 29-02: RMM nav, device list and device page |
| `frontend/src/pages/rmm/RmmDevice.tsx` | 29-02: RMM nav, device list and device page |
| `frontend/src/pages/rmm/RmmDevices.test.tsx` | 29-02: RMM nav, device list and device page |
| `frontend/src/pages/rmm/RmmDevices.tsx` | 29-02: RMM nav, device list and device page |
| `frontend/src/rmm/RmmErrorBanner.tsx` | 29-02: RMM nav, device list and device page |
| `frontend/src/rmm/Sparkline.tsx` | 29-02: RMM nav, device list and device page |
| `frontend/src/rmm/api.ts` | 29-02: RMM nav, device list and device page |
| `frontend/src/rmm/types.ts` | 29-02: RMM nav, device list and device page |
| `frontend/src/App.tsx` | 29-03: Enrollment page and device approve, reject and revoke |
| `frontend/src/pages/rmm/RmmDevice.test.tsx` | 29-03: Enrollment page and device approve, reject and revoke |
| `frontend/src/pages/rmm/RmmDevice.tsx` | 29-03: Enrollment page and device approve, reject and revoke |
| `frontend/src/pages/rmm/RmmEnrollment.test.tsx` | 29-03: Enrollment page and device approve, reject and revoke |
| `frontend/src/pages/rmm/RmmEnrollment.tsx` | 29-03: Enrollment page and device approve, reject and revoke |

## Verification
- 29-01 (REQ-20): 4/4 verification commands passed
- 29-02 (REQ-20): 5/5 verification commands passed
- 29-03 (REQ-20): 4/4 verification commands passed

## Agents
- 29-01: engineering-backend-architect
- 29-02: engineering-frontend-developer
- 29-03: engineering-frontend-developer
