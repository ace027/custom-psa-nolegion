# Plan 28-01 Summary: Permissions, encrypted token store and token service

## Result
**Status**: Partial
**Wave**: 1
**Agent**: engineering-security-engineer
**Completed**: 2026-12-19
**Failure Class**: BLOCKER — $ cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests (exit 1)

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-security-engineer | — | 8 | 1 | 9 | mandatory |
| engineering-senior-developer | — | 20 | 1.93 | 21.93 | heuristic |
| engineering-backend-architect | — | 18 | 2.24 | 20.240000000000002 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Permissions and token table (done)
- [x] Task 2: Token service (done)
- [x] Task 3: Clear hooks and tests (done)

## Files Modified
- `backend/alembic/versions/0048_user_rmm_tokens.py`
- `backend/app/auth/oidc.py`
- `backend/app/models.py`
- `backend/app/permissions.py`
- `backend/app/rekey.py`
- `backend/app/rmm_tokens.py`
- `backend/app/routers/auth.py`
- `backend/app/services.py`
- `backend/tests/conftest.py`
- `backend/tests/test_permissions.py`
- `backend/tests/test_rmm_tokens.py`
- `backend/tests/test_seed_and_migrations.py`

## Verification Results
6/7 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_tokens.py tests/test_permissions.py tests/test_seed_and_migrations.py tests/test_auth.py tests/test_users.py` | 0 | PASS |
| `cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests` | 1 | FAIL |
| `grep -q "rmm:act" backend/app/permissions.py` | 0 | PASS |
| `grep -q "0048" backend/tests/test_seed_and_migrations.py` | 0 | PASS |
| `grep -q user_rmm_tokens backend/app/rekey.py` | 0 | PASS |
| `cd backend && .venv/bin/python -c "import app.rmm_tokens as t; assert t.RmmConsentRequired and callable(t.access_token)"` | 0 | PASS |
| `service postgresql start >/dev/null 2>&1; cd backend && .venv/bin/python -m pytest -q tests/test_rmm_tokens.py tests/test_permissions.py tests/test_seed_and_migrations.py` | 0 | PASS |

## Key Decisions
- Tests mock Entra by replacing `rmm_tokens._client()` with an httpx.Client on a MockTransport, the same way the adapter tests do. Entra is reached with httpx's default trust store and a 15 s timeout, as RmmClient's login client does.
- VendorError messages contain only the HTTP status or the exception type name, never the response body or the tokens.
- A 400 with an error other than invalid_grant or interaction_required (for example invalid_client) is treated as an outage: VendorError, and the row is kept.
- Any token_enc that cannot be decrypted or parsed deletes the row and raises RmmConsentRequired, so it fails closed.
- `access_token()` takes the row lock with SELECT ... FOR UPDATE on user_rmm_tokens; store() is an upsert using Postgres ON CONFLICT.

## Issues Encountered
- `app/rmm_webhooks.py:72` was already too long (115 characters) before this plan and is outside my write list, so the ruff step of the verification cannot pass yet. Running `ruff format` on that file fixes it.
- .planning/STATE.md was already modified before I started; I did not touch it.
- BLOCKER: $ cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests (exit 1)

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | warning | out-of-scope-file / quality-gate | Who reformats backend/app/rmm_webhooks.py line 72, which already failed ruff before this plan? It is not in this plan's files. | approved | Auto run default: approved. Format-only fix: wrap the long condition at backend/app/rmm_webhooks.py:72 (from the Phase 27 review) with no behavior change. The file was added to files_modified. |
| 2 | blocker | quality | Resolve: $ cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests (exit 1) | approved | Auto run default: approved. Resolved by #1; resume the build. |

- #1 context: This one line makes `ruff check app tests && ruff format --check app tests` fail. All files this plan touched are clean. Running `.venv/bin/ruff format app/rmm_webhooks.py` fixes it with no change in behaviour.
- #2 context: Verification failed (cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests); a BLOCKER is not auto-fixed.

## Handoff Context
- **Key outputs**: backend/alembic/versions/0048_user_rmm_tokens.py; backend/app/auth/oidc.py; backend/app/models.py; backend/app/permissions.py; backend/app/rekey.py; backend/app/rmm_tokens.py; backend/app/routers/auth.py; backend/app/services.py; backend/tests/conftest.py; backend/tests/test_permissions.py; backend/tests/test_rmm_tokens.py; backend/tests/test_seed_and_migrations.py
- **Decisions made**: Tests mock Entra by replacing `rmm_tokens._client()` with an httpx.Client on a MockTransport, the same way the adapter tests do. Entra is reached with httpx's default trust store and a 15 s timeout, as RmmClient's login client does.; VendorError messages contain only the HTTP status or the exception type name, never the response body or the tokens.; A 400 with an error other than invalid_grant or interaction_required (for example invalid_client) is treated as an outage: VendorError, and the row is kept.; Any token_enc that cannot be decrypted or parsed deletes the row and raises RmmConsentRequired, so it fails closed.; `access_token()` takes the row lock with SELECT ... FOR UPDATE on user_rmm_tokens; store() is an upsert using Postgres ON CONFLICT.
- **Open questions**: (none)
- **Conventions established**: Callers own the transaction. The app's deps roll back when a request raises, so the delete done before RmmConsentRequired is lost unless the caller commits. 28-03 must commit before returning 409. A rotated refresh token is stored the same way and must also be committed even if the later RMM call fails, or the old refresh token stays stored.; `rmm_tokens.access_token()` raises RmmConsentRequired without touching the database when the user has no row.; For 28-02's consent callback: call `rmm_tokens.store(db, user, integration, entra_json, now)`; the JSON must contain access_token, refresh_token and expires_in, otherwise store raises VendorError.; Build the scope with SCOPE_TEMPLATE.format(app_id_uri=rmm_tokens.app_id_uri(integration)), which strips the trailing slash.; `now` must be a timezone-aware datetime.

## Requirements Covered
- REQ-19

### Failed verification output
`cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests`
```
E501 Line too long (115 > 100)
  --> app/rmm_webhooks.py:72:101
   |
70 |         raise BadSignature
71 |     # len cap: int() raises ValueError on 4301+ digits, which would surface as a 500
72 |     if not (ts.isascii() and ts.isdigit() and len(ts) <= 12) or abs(now.timestamp() - int(ts)) > TOLERANCE_SECONDS:
   |                                                                                                     ^^^^^^^^^^^^^^^
73 |         raise BadSignature
74 |     content = f"{msg_id}.{ts}.".encode() + body
   |

Found 1 error.

```

## Token Usage
21 requests, 1238394 input tokens (1161242 cached), 19923 output tokens, $1.0164
