# Plan 34-01 Summary: Event stream backend: fan-out, scoped SSE endpoint and proxy config

## Result
**Status**: Complete
**Wave**: 1
**Agent**: engineering-backend-architect
**Completed**: 2026-12-22

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-backend-architect | — | 17 | 2.33 | 19.33 | mandatory |
| engineering-senior-developer | — | 20 | 2.13 | 22.13 | heuristic |
| engineering-infrastructure-devops | — | 16 | 2.45 | 18.45 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Publish and fan out (done)
- [x] Task 2: SSE endpoint and deployment config (done)
- [x] Task 3: Tests (done)

## Files Modified
- `backend/Dockerfile`
- `backend/app/live.py`
- `backend/app/main.py`
- `backend/app/rmm_webhooks.py`
- `backend/app/routers/rmm_events.py`
- `backend/tests/test_permissions.py`
- `backend/tests/test_rmm_events.py`
- `backend/tests/test_rmm_webhooks.py`
- `deploy/Caddyfile`
- `docs/INTEGRATIONS.md`
- `docs/api/openapi.json`

## Verification Results
8/8 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests` | 0 | PASS |
| `service postgresql status >/dev/null \|\| service postgresql start; cd backend && .venv/bin/python -m pytest -q -x` | 0 | PASS |
| `cd backend && .venv/bin/ruff check app` | 0 | PASS |
| `cd backend && .venv/bin/python -c 'import app.live'` | 0 | PASS |
| `grep -q 'timeout-graceful-shutdown' backend/Dockerfile` | 0 | PASS |
| `grep -q 'rmm/events' deploy/Caddyfile` | 0 | PASS |
| `grep -rq 'action_run.updated' docs` | 0 | PASS |
| `service postgresql status >/dev/null \|\| service postgresql start; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_events.py tests/test_rmm_webhooks.py tests/test_rmm_webhook_alerts.py tests/test_permissions.py` | 0 | PASS |

## Key Decisions
- The RMM's body builder puts the resource id in data.id, so there is no fallback to data.url.
- Resync is also sent when the listener first connects, because a tab may have loaded its data before LISTEN was active.
- Only types matching (device|action_run).[a-z_]{1,40} are published; an oversized type would exceed the NOTIFY limit and make the receiver return 500.
- If the 30 s re-check cannot reach the database, the stream ends (fail closed) and the page must reconnect.
- The subscription exists only while the response is being sent, so an aborted request cannot leak a slot.

## Issues Encountered
- The full suite takes about 19 minutes here, longer than a 10-minute command limit.
- openapi.json lists the stream's 401/403/429 bodies as text/event-stream; the real responses are JSON.

## Escalations
(none)

## Handoff Context
- **Key outputs**: backend/Dockerfile; backend/app/live.py; backend/app/main.py; backend/app/rmm_webhooks.py; backend/app/routers/rmm_events.py; backend/tests/test_permissions.py; backend/tests/test_rmm_events.py; backend/tests/test_rmm_webhooks.py; deploy/Caddyfile; docs/INTEGRATIONS.md; docs/api/openapi.json
- **Decisions made**: The RMM's body builder puts the resource id in data.id, so there is no fallback to data.url.; Resync is also sent when the listener first connects, because a tab may have loaded its data before LISTEN was active.; Only types matching (device|action_run).[a-z_]{1,40} are published; an oversized type would exceed the NOTIFY limit and make the receiver return 500.; If the 30 s re-check cannot reach the database, the stream ends (fail closed) and the page must reconnect.; The subscription exists only while the response is being sent, so an aborted request cannot leak a slot.
- **Open questions**: (none)
- **Conventions established**: The first tab on an API process gets {"type":"resync"} right after connecting; treat it as a normal refetch.; Refusals (401/403/429) and server restarts can close EventSource for good, so the page must reopen it with backoff.; Without HTTPS (HTTP/1.1), each open stream uses one of the browser's roughly 6 connections per host.; After deploy, the owner must delete and recreate any RMM webhook that lacks the new event types and save its new secret in the PSA.

## Requirements Covered
- REQ-24

## Token Usage
13 requests, 1235995 input tokens (843223 cached), 27971 output tokens, $2.6919
