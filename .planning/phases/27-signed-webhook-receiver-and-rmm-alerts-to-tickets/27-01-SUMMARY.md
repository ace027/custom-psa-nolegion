# Plan 27-01 Summary: Signed webhook receiver, replay table and secret rotation

## Result
**Status**: Partial
**Wave**: 1
**Agent**: engineering-backend-architect
**Completed**: 2026-12-19
**Failure Class**: BLOCKER — $ cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests (exit 1)

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-backend-architect | — | 18 | 2.13 | 20.13 | mandatory |
| engineering-senior-developer | — | 20 | 1.93 | 21.93 | heuristic |
| testing-api-tester | — | 18 | 2.13 | 20.13 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Replay table (done)
- [x] Task 2: Verification, secret storage and receive (done)
- [x] Task 3: Public route and tests (done)

## Files Modified
- `backend/alembic/versions/0047_rmm_webhook_events.py`
- `backend/app/integration_services.py`
- `backend/app/main.py`
- `backend/app/models.py`
- `backend/app/rmm_webhooks.py`
- `backend/app/routers/integrations.py`
- `backend/app/routers/rmm_webhooks.py`
- `backend/tests/conftest.py`
- `backend/tests/test_rmm_webhooks.py`
- `backend/tests/test_seed_and_migrations.py`
- `docs/api/openapi.json`

## Verification Results
6/7 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_webhooks.py tests/test_seed_and_migrations.py tests/test_integrations.py tests/test_rmm_push.py tests/test_api_v1_and_openapi.py` | 0 | PASS |
| `cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests` | 1 | FAIL |
| `grep -q "0047" backend/tests/test_seed_and_migrations.py` | 0 | PASS |
| `grep -q rmm_webhook_events backend/tests/conftest.py` | 0 | PASS |
| `grep -q "class RmmWebhookEvent" backend/app/models.py` | 0 | PASS |
| `cd backend && .venv/bin/python -c "import app.rmm_webhooks as w; assert callable(w.verify) and callable(w.receive)"` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_webhooks.py tests/test_seed_and_migrations.py` | 0 | PASS |

## Key Decisions
- The replay key is the signed webhook-id header, not the id in the body.

## Issues Encountered
- Making the new route public requires adding ("POST", "/api/v1/rmm/webhooks/{integration_id}") to PUBLIC in tests/test_zz_api_contract.py, which is not in files_modified.
- BLOCKER: $ cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests (exit 1)

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | warning | out-of-scope-file | Add ("POST", "/api/v1/rmm/webhooks/{integration_id}") to PUBLIC in backend/tests/test_zz_api_contract.py so the full suite passes. The plan makes this route deliberately unauthenticated. | approved | Auto run default: approved. Add the receiver route to PUBLIC in test_zz_api_contract.py; the file was added to the plan's files_modified. |
| 2 | info | quality-gate | Run ruff format on backend/tests/test_rmm_push.py (whitespace only), or accept that `ruff format --check` stays red. | approved | Auto run default: approved. Whitespace-only ruff format of test_rmm_push.py; the file was added to the plan's files_modified. |
| 3 | blocker | api | Resolve: $ cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests (exit 1) | approved | Auto run default: approved. The ruff gate is fixed by #2; resume the build. |

- #1 context: test_every_non_public_route_declares_a_permission fails without it. The file is not in files_modified. It is a one-line change.
- #2 context: The file was already unformatted before this plan (line 170 is a long admin.patch call). It is outside files_modified, so I reverted my automatic reformat of it.
- #3 context: Verification failed (cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests); a BLOCKER is not auto-fixed.

## Handoff Context
- **Key outputs**: backend/alembic/versions/0047_rmm_webhook_events.py; backend/app/integration_services.py; backend/app/main.py; backend/app/models.py; backend/app/rmm_webhooks.py; backend/app/routers/integrations.py; backend/app/routers/rmm_webhooks.py; backend/tests/conftest.py; backend/tests/test_rmm_webhooks.py; backend/tests/test_seed_and_migrations.py; docs/api/openapi.json
- **Decisions made**: The replay key is the signed webhook-id header, not the id in the body.
- **Open questions**: (none)
- **Conventions established**: 27-02 replaces `rmm_webhooks.handle_event(ctx, integration, event, now) -> str`. ctx is Ctx(db, user=None, scope=Scope.all()) with org scope already 'all'. Raise VendorError for a 503 plus rollback; return 'ok' or 'ignored'.

## Requirements Covered
- REQ-18

### Failed verification output
`cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests`
```
All checks passed!
unformatted: File would be reformatted
   --> tests/test_rmm_push.py:170:21
    |
169 |     assert r.status_code == 200, r.text
    -     r = admin.patch(url, json={"config": {"app_id_uri": "api://other"}, "credentials": RMM["credentials"]})
170 +     r = admin.patch(
171 +         url, json={"config": {"app_id_uri": "api://other"}, "credentials": RMM["credentials"]}
172 +     )
173 |     assert r.status_code == 200, r.text
    |

1 file would be reformatted, 252 files already formatted

```

## Token Usage
31 requests, 2292293 input tokens (2190568 cached), 32745 output tokens, $1.6016
