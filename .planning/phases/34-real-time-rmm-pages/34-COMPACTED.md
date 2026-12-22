---
phase: 34-real-time-rmm-pages
compacted: 2026-12-22
original_summaries: [34-01-SUMMARY.md, 34-02-SUMMARY.md]
requirements_satisfied: [REQ-24]
---

# Phase 34: Real-time RMM pages — Compacted Summary

## Deliverables
- 34-01 Event stream backend: fan-out, scoped SSE endpoint and proxy config (Complete): backend/Dockerfile, backend/app/live.py, backend/app/main.py, backend/app/rmm_webhooks.py, backend/app/routers/rmm_events.py, backend/tests/test_permissions.py, backend/tests/test_rmm_events.py, backend/tests/test_rmm_webhooks.py, deploy/Caddyfile, docs/INTEGRATIONS.md, docs/api/openapi.json
- 34-02 Live updates on the devices list and device page (Complete): frontend/src/pages/rmm/RmmDevice.test.tsx, frontend/src/pages/rmm/RmmDevice.tsx, frontend/src/pages/rmm/RmmDevices.test.tsx, frontend/src/pages/rmm/RmmDevices.tsx, frontend/src/rmm/live.test.tsx, frontend/src/rmm/live.ts, frontend/src/rmm/types.ts

## Decisions
- 34-01: The RMM's body builder puts the resource id in data.id, so there is no fallback to data.url.
- 34-01: Resync is also sent when the listener first connects, because a tab may have loaded its data before LISTEN was active.
- 34-01: Only types matching (device|action_run).[a-z_]{1,40} are published; an oversized type would exceed the NOTIFY limit and make the receiver return 500.
- 34-02: a key still being fetched waits for the next 1 s flush, so an event neither cancels "Load more" nor gets lost behind an older fetch

## Conventions and Open Questions
- 34-01 convention: The first tab on an API process gets {"type":"resync"} right after connecting
- 34-01 convention: treat it as a normal refetch.
- 34-01 convention: Refusals (401/403/429) and server restarts can close EventSource for good, so the page must reopen it with backoff.
- 34-02 convention: the client expects `GET /api/v1/rmm/events` to send `data:` messages with `{type, kind: "device"|"action_run", id}` or `{type: "resync"}`

## Files Modified
| File | Change |
|------|--------|
| `backend/Dockerfile` | 34-01: Event stream backend: fan-out, scoped SSE endpoint and proxy config |
| `backend/app/live.py` | 34-01: Event stream backend: fan-out, scoped SSE endpoint and proxy config |
| `backend/app/main.py` | 34-01: Event stream backend: fan-out, scoped SSE endpoint and proxy config |
| `backend/app/rmm_webhooks.py` | 34-01: Event stream backend: fan-out, scoped SSE endpoint and proxy config |
| `backend/app/routers/rmm_events.py` | 34-01: Event stream backend: fan-out, scoped SSE endpoint and proxy config |
| `backend/tests/test_permissions.py` | 34-01: Event stream backend: fan-out, scoped SSE endpoint and proxy config |
| `backend/tests/test_rmm_events.py` | 34-01: Event stream backend: fan-out, scoped SSE endpoint and proxy config |
| `backend/tests/test_rmm_webhooks.py` | 34-01: Event stream backend: fan-out, scoped SSE endpoint and proxy config |
| `deploy/Caddyfile` | 34-01: Event stream backend: fan-out, scoped SSE endpoint and proxy config |
| `docs/INTEGRATIONS.md` | 34-01: Event stream backend: fan-out, scoped SSE endpoint and proxy config |
| `docs/api/openapi.json` | 34-01: Event stream backend: fan-out, scoped SSE endpoint and proxy config |
| `frontend/src/pages/rmm/RmmDevice.test.tsx` | 34-02: Live updates on the devices list and device page |
| `frontend/src/pages/rmm/RmmDevice.tsx` | 34-02: Live updates on the devices list and device page |
| `frontend/src/pages/rmm/RmmDevices.test.tsx` | 34-02: Live updates on the devices list and device page |
| `frontend/src/pages/rmm/RmmDevices.tsx` | 34-02: Live updates on the devices list and device page |
| `frontend/src/rmm/live.test.tsx` | 34-02: Live updates on the devices list and device page |
| `frontend/src/rmm/live.ts` | 34-02: Live updates on the devices list and device page |
| `frontend/src/rmm/types.ts` | 34-02: Live updates on the devices list and device page |

## Verification
- 34-01 (REQ-24): 8/8 verification commands passed
- 34-02 (REQ-24): 5/5 verification commands passed

## Agents
- 34-01: engineering-backend-architect
- 34-02: engineering-frontend-developer

## Also Covered
- frontend/src/pages/rmm/RmmWebhooks.test.tsx
