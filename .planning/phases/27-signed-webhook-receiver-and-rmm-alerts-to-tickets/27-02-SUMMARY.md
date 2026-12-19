# Plan 27-02 Summary: RMM offline alerts to tickets, clear re-check and settings UI

## Result
**Status**: Partial
**Wave**: 2
**Agent**: engineering-backend-architect
**Completed**: 2026-12-19
**Failure Class**: BLOCKER — $ service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_webhook_alerts.py tests/test_rmm_webhooks.py tests/test_rmm_alerts_api.py tests/test_custom_rmm_a

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-backend-architect | — | 14 | 2.17 | 16.17 | mandatory |
| engineering-senior-developer | — | 20 | 1.93 | 21.93 | heuristic |
| testing-api-tester | — | 15 | 2.13 | 17.13 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Event handling and the device fetch (done)
- [x] Task 2: Clear re-check and alert settings for rmm (done)
- [x] Task 3: Tests and UI (done)

## Files Modified
- `backend/app/integrations/custom_rmm.py`
- `backend/app/integrations/registry.py`
- `backend/app/worker.py`
- `backend/tests/test_custom_rmm_adapter.py`
- `backend/tests/test_rmm_webhook_alerts.py`
- `frontend/src/Integrations.test.tsx`
- `frontend/src/api.ts`
- `frontend/src/pages/Integrations.tsx`

## Verification Results
5/6 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_webhook_alerts.py tests/test_rmm_webhooks.py tests/test_rmm_alerts_api.py tests/test_custom_rmm_adapter.py tests/test_integrations.py tests/test_asset_sync.py` | 1 | FAIL |
| `cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests` | 0 | PASS |
| `cd frontend && npx tsc --noEmit && npx vitest run src/Integrations.test.tsx` | 0 | PASS |
| `cd backend && grep -q "def get_device" app/integrations/custom_rmm.py` | 0 | PASS |
| `cd backend && grep -q "ALERT_KINDS" app/integrations/registry.py && grep -q recheck_due app/worker.py` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_webhook_alerts.py` | 0 | PASS |

## Key Decisions
- handle_event returns opened, repeated or ignored as the plan says. receive maps the first two to "ok", because the router's response model (which I may not edit) only allows ok, duplicate or ignored.
- Re-check errors are stored in alerts_last_error, which the UI already shows. The plan said last_error, which is the connection-status field.
- The event prune runs in a savepoint and logs on failure, so a missing DELETE grant (escalation #1) cannot undo the clears.
- Alert keys and rmm_alerts_checked_at are allowed in rmm config validation. rmm_alerts_checked_at is also an internal key that clients can neither set nor drop.

## Issues Encountered
- test_integrations.py::test_rmm_validation_rejects_bad_input[patch3] expects alerts_enabled to be refused on kind rmm. That contradicts this plan, and the file is outside my list.
- RmmAlertsCard.tsx also shows a "Check now" button for rmm, and the poll-now route returns 409 for rmm. Hiding it needs an edit to that file.
- The prune will fail until DELETE on rmm_webhook_events is granted to psa_app (escalation #1); the failure is only logged.
- BLOCKER: $ service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_webhook_alerts.py tests/test_rmm_webhooks.py tests/test_rmm_alerts_api.py tests/test_custom_rmm_a

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | warning | out-of-scope file | Allow edits to backend/tests/test_integrations.py (drop the alerts_enabled-on-rmm case from test_rmm_validation_rejects_bad_input, line about 275) and to frontend/src/pages/RmmAlertsCard.tsx (hide "Check now" for kind rmm) | approved | Auto run default: approved. Alert settings are now allowed for rmm by design, so drop that case from test_integrations.py. Hide Check now for kind rmm in RmmAlertsCard.tsx. Both files were added to files_modified. |
| 2 | info | schema | Escalation #1 stays open. Granting DELETE on rmm_webhook_events to psa_app is still needed for the 7-day prune. | approved | Approved after main-model review: add DELETE to the app-role grant on rmm_webhook_events in migration 0047 (unmerged, staff-internal, no RLS), needed for the 7-day prune. 0047 was added to files_modified. |
| 3 | blocker | api | Resolve: $ service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_webhook_alerts.py tests/test_rmm_webhooks.py tests/test_rmm_alerts_api.py tests/test_custom_rmm_a | approved | Auto run default: approved. Resolved by #1 and #2; resume the build. |

- #1 context: Both files are outside files_modified. The test now fails by design, because alert settings are allowed for rmm. The button would return 409 for rmm.
- #2 context: The prune code is in place and degrades to a logged error without the grant.
- #3 context: Verification failed (service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_webhook_alerts.py tests/test_rmm_webhooks.py tests/test_rmm_alerts_api.py tests/test_custom_rmm_adapter.py tests/test_integrations.py tests/test_asset_sync.py); a BLOCKER is not auto-fixed.

## Handoff Context
- **Key outputs**: backend/app/integrations/custom_rmm.py; backend/app/integrations/registry.py; backend/app/worker.py; backend/tests/test_custom_rmm_adapter.py; backend/tests/test_rmm_webhook_alerts.py; frontend/src/Integrations.test.tsx; frontend/src/api.ts; frontend/src/pages/Integrations.tsx
- **Decisions made**: handle_event returns opened, repeated or ignored as the plan says. receive maps the first two to "ok", because the router's response model (which I may not edit) only allows ok, duplicate or ignored.; Re-check errors are stored in alerts_last_error, which the UI already shows. The plan said last_error, which is the connection-status field.; The event prune runs in a savepoint and logs on failure, so a missing DELETE grant (escalation #1) cannot undo the clears.; Alert keys and rmm_alerts_checked_at are allowed in rmm config validation. rmm_alerts_checked_at is also an internal key that clients can neither set nor drop.
- **Open questions**: (none)
- **Conventions established**: Webhook outcomes: the receiver answers {"status": "ok"} for opened or repeated, "ignored" otherwise, and "duplicate" for a replayed event id.; Open alerts are keyed by condition offline:<device id>. The re-check interval uses alert_poll_minutes and the stamp config.rmm_alerts_checked_at.

## Requirements Covered
- REQ-18

### Failed verification output
`service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_webhook_alerts.py tests/test_rmm_webhooks.py tests/test_rmm_alerts_api.py tests/test_custom_rmm_adapter.py tests/test_integrations.py tests/test_asset_sync.py`
```
ttp://testserver/api/v1/auth/dev-login "HTTP/1.1 200 OK"
----------------------------- Captured stderr call -----------------------------
2026-12-19 17:21:01,468 INFO httpx HTTP Request: POST http://testserver/api/v1/integrations "HTTP/1.1 201 Created"
------------------------------ Captured log call -------------------------------
INFO     httpx:_client.py:1025 HTTP Request: POST http://testserver/api/v1/integrations "HTTP/1.1 201 Created"
=============================== warnings summary ===============================
.venv/lib/python3.12/site-packages/fastapi/testclient.py:1
  /home/user/custom-psa-nolegion/backend/.venv/lib/python3.12/site-packages/fastapi/testclient.py:1: StarletteDeprecationWarning: Using `httpx` with `starlette.testclient` is deprecated; install `httpx2` instead.
    from starlette.testclient import TestClient as TestClient  # noqa

.venv/lib/python3.12/site-packages/authlib/integrations/httpx_client/assertion_client.py:5
  /home/user/custom-psa-nolegion/backend/.venv/lib/python3.12/site-packages/authlib/integrations/httpx_client/assertion_client.py:5: AuthlibDeprecationWarning: The httpx module is deprecated; please use httpx2 instead.
    from ._compat import httpx2

-- Docs: https://docs.pytest.org/en/stable/how-to/capture-warnings.html
=========================== short test summary info ============================
FAILED tests/test_integrations.py::test_rmm_validation_rejects_bad_input[patch3]
1 failed, 140 passed, 2 warnings in 122.30s (0:02:02)

```

## Token Usage
21 requests, 1516652 input tokens (1422601 cached), 18164 output tokens, $0.7013
