# Phase 28: Technician sign-in to the RMM and backend proxy — Review Summary

## Result: PASSED (owner accepted F-008, F-010, F-011 on 2026-12-19)

**Cycles Used**: 3
**Reviewers**: testing-qa-verification-specialist, engineering-senior-developer, engineering-laravel-specialist
**Evaluators**: code-quality, integration, business-logic
**Completed**: 2026-12-19

## Findings Summary
- Must-fix (blocker, critical, major) found: 8; fixed: 5; unresolved: 3
- Suggestions (minor, advisory): 3
- Deferred (confidence 50-79%): 14
- Hot spots (flagged by 2+ reviewers): `backend/app/routers/rmm.py`, `backend/app/rmm_tokens.py`, `backend/app/services.py`, `backend/app/rmm_tokens.py (also backend/app/routers/auth.py, backend/app/auth/oidc.py)`, `backend/tests/test_integrations.py`

## Findings Detail
| ID | Severity | Location | Issue | Reviewers | Confidence | Status |
|----|----------|----------|-------|-----------|------------|--------|
| F-001 | major | `backend/app/routers/rmm.py:155-173` | `_map` checks `if not r.content` before it checks for 403. An RMM 403 with an empty body goes back as a bare `Response(403)`, with no `rmm_forbidden` code and no explanation. An RMM 403 with a non-JSON body (for example a plain-text "forbidden" from a gateway) hits the `json.loads` failure and comes back as 502 `rmm_unavailable`. The test at `tests/test_rmm_proxy.py:155` only covers a JSON body. | testing-qa-verification-specialist, engineering-senior-developer, evaluator:code-quality, evaluator:integration, evaluator:business-logic | 85% | fixed |
| F-002 | major | `backend/app/rmm_tokens.py:82-140` | The success criterion says the backend performs an OAuth on-behalf-of (jwt-bearer) exchange. The implementation uses a one-time consent plus the `refresh_token` grant, and there is no `jwt-bearer` or `requested_token_use` code anywhere in `backend/app`. `docs/INTEGRATIONS.md` has no mention of the deviation. The tests cover the refresh flow only. | testing-qa-verification-specialist, engineering-laravel-specialist | 80% | fixed |
| F-003 | minor | `backend/app/routers/rmm.py:19` | `rmm.py` imports the private helper `_enabled_rmm` (and `RMM_CONNECT_URL`) from `routers/auth.py`. `_enabled_rmm` is a database lookup for the enabled RMM integration, and it sits in an HTTP router. `_enabled_rmm` is used in `auth.py` at lines 217 and 296 and in `rmm.py` at line 115. | engineering-senior-developer | 85% | deferred |
| F-004 | minor | `backend/app/routers/rmm.py:24-31` | `SEGMENT` is defined at line 24, but `_route` repeats the same regex literal `[A-Za-z0-9_-]{1,64}` at line 29 for `{id}`. The pattern lives in two places. | engineering-senior-developer | 80% | deferred |
| F-005 | major | `backend/app/rmm_tokens.py (also backend/app/routers/auth.py, backend/app/auth/oidc.py):1-12` | Criterion 1 asks for the staff app to request the RMM API scope and for the backend to run an OAuth on-behalf-of (jwt-bearer) exchange. The code does neither. Staff sign-in still uses the scope `openid profile email` (oidc.py:31). The RMM token comes from a separate "connect" consent flow (`rmmconsent`) that stores a refresh token and redeems it with `grant_type=refresh_token`. No `urn:ietf:params:oauth:grant-type:jwt-bearer` call exists in the codebase, and the tests mock only the refresh grant. No test or doc shows the RMM accepting a token from this flow, so "verified against the RMM's auth rules" is unevidenced. | evaluator:code-quality, evaluator:integration, evaluator:business-logic | 85% | fixed |
| F-006 | major | `backend/tests/test_integrations.py (rekey test); backend/app/rekey.py:224-236` | The new `UserRmmToken` loop in `rekey.py` has no test. The existing rekey test never references `user_rmm_tokens`, and no other test does either. This is not in the stated criteria, but it is an untested new code path. | evaluator:code-quality | 80% | fixed |
| F-007 | major | `backend/tests/test_integrations.py (the rekey path in backend/app/rekey.py):24-26` | `rekey.main()` now re-encrypts `user_rmm_tokens.token_enc`, but the only rekey test inserts an integration credential and never creates a token row. A bug in this new loop would not be caught. Also, `crypto.reencrypt` on one undecryptable token row aborts the whole job and rolls back every row. | evaluator:integration | 80% | fixed |
| F-008 | major | `backend/tests/test_integrations.py:224-252` | Nothing in the listed tests shows that the RMM accepts the token the PSA obtains. The tests only seed encrypted token rows, check rekey, and check how the RMM integration config is stored. `test_rmm_tokens.py:123` asserts only the `refresh_token` grant against a mocked Entra. Item 4 in the owner setup (the RMM allowlist) is a manual step that nothing checks. | testing-qa-verification-specialist, engineering-laravel-specialist | 85% | accepted (owner 2026-12-19) |
| F-009 | advisory | `backend/app/rmm_tokens.py:72` | `has_token(db, user_id)` has no type annotation on `user_id`, while `clear` uses `int`. | evaluator:code-quality | 80% | deferred |
| F-010 | major | `backend/app/rmm_tokens.py:24-26` | F-010 is not fixed. Criterion 1 asks for the OAuth on-behalf-of exchange with `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer`. The code only does a one-time consent and then redeems a refresh token with `grant_type=refresh_token`. A grep of the whole repo, excluding .md files, finds no `jwt-bearer` or `on_behalf_of`. The tests cover only the refresh grant. Nothing checks that the RMM accepts the resulting token, because `request_as_user` is mocked. The design change is written up only in docs/INTEGRATIONS.md. | evaluator:integration | 85% | accepted (owner 2026-12-19) |
| F-011 | major | `backend/app/rmm_tokens.py:106-118` | F-010 is still open. Criterion 1 requires an OAuth on-behalf-of (`jwt-bearer`) exchange. The code only redeems a stored refresh token with `grant_type=refresh_token`, and no jwt-bearer call exists anywhere. The deviation is recorded only as an "(assumed)" decision in `28-CONTEXT.md:19` and in `docs/INTEGRATIONS.md:115-122`. The doc says it "amends the original criterion", but `.planning/ROADMAP.md:334` is unchanged and I found no owner sign-off. | evaluator:integration | 90% | accepted (owner 2026-12-19) |

## Unresolved Findings
| ID | Severity | Location | Issue | Reviewers | Confidence | Status |
|----|----------|----------|-------|-----------|------------|--------|
| F-008 | major | `backend/tests/test_integrations.py:224-252` | Nothing in the listed tests shows that the RMM accepts the token the PSA obtains. The tests only seed encrypted token rows, check rekey, and check how the RMM integration config is stored. `test_rmm_tokens.py:123` asserts only the `refresh_token` grant against a mocked Entra. Item 4 in the owner setup (the RMM allowlist) is a manual step that nothing checks. | testing-qa-verification-specialist, engineering-laravel-specialist | 85% | accepted (owner 2026-12-19) |
| F-010 | major | `backend/app/rmm_tokens.py:24-26` | F-010 is not fixed. Criterion 1 asks for the OAuth on-behalf-of exchange with `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer`. The code only does a one-time consent and then redeems a refresh token with `grant_type=refresh_token`. A grep of the whole repo, excluding .md files, finds no `jwt-bearer` or `on_behalf_of`. The tests cover only the refresh grant. Nothing checks that the RMM accepts the resulting token, because `request_as_user` is mocked. The design change is written up only in docs/INTEGRATIONS.md. | evaluator:integration | 85% | accepted (owner 2026-12-19) |
| F-011 | major | `backend/app/rmm_tokens.py:106-118` | F-010 is still open. Criterion 1 requires an OAuth on-behalf-of (`jwt-bearer`) exchange. The code only redeems a stored refresh token with `grant_type=refresh_token`, and no jwt-bearer call exists anywhere. The deviation is recorded only as an "(assumed)" decision in `28-CONTEXT.md:19` and in `docs/INTEGRATIONS.md:115-122`. The doc says it "amends the original criterion", but `.planning/ROADMAP.md:334` is unchanged and I found no owner sign-off. | evaluator:integration | 90% | accepted (owner 2026-12-19) |

## Resolved Findings
| ID | Severity | Location | Issue | Reviewers | Confidence | Status |
|----|----------|----------|-------|-----------|------------|--------|
| F-001 | major | `backend/app/routers/rmm.py:155-173` | `_map` checks `if not r.content` before it checks for 403. An RMM 403 with an empty body goes back as a bare `Response(403)`, with no `rmm_forbidden` code and no explanation. An RMM 403 with a non-JSON body (for example a plain-text "forbidden" from a gateway) hits the `json.loads` failure and comes back as 502 `rmm_unavailable`. The test at `tests/test_rmm_proxy.py:155` only covers a JSON body. | testing-qa-verification-specialist, engineering-senior-developer, evaluator:code-quality, evaluator:integration, evaluator:business-logic | 85% | fixed |
| F-002 | major | `backend/app/rmm_tokens.py:82-140` | The success criterion says the backend performs an OAuth on-behalf-of (jwt-bearer) exchange. The implementation uses a one-time consent plus the `refresh_token` grant, and there is no `jwt-bearer` or `requested_token_use` code anywhere in `backend/app`. `docs/INTEGRATIONS.md` has no mention of the deviation. The tests cover the refresh flow only. | testing-qa-verification-specialist, engineering-laravel-specialist | 80% | fixed |
| F-003 | minor | `backend/app/routers/rmm.py:19` | `rmm.py` imports the private helper `_enabled_rmm` (and `RMM_CONNECT_URL`) from `routers/auth.py`. `_enabled_rmm` is a database lookup for the enabled RMM integration, and it sits in an HTTP router. `_enabled_rmm` is used in `auth.py` at lines 217 and 296 and in `rmm.py` at line 115. | engineering-senior-developer | 85% | deferred |
| F-004 | minor | `backend/app/routers/rmm.py:24-31` | `SEGMENT` is defined at line 24, but `_route` repeats the same regex literal `[A-Za-z0-9_-]{1,64}` at line 29 for `{id}`. The pattern lives in two places. | engineering-senior-developer | 80% | deferred |
| F-005 | major | `backend/app/rmm_tokens.py (also backend/app/routers/auth.py, backend/app/auth/oidc.py):1-12` | Criterion 1 asks for the staff app to request the RMM API scope and for the backend to run an OAuth on-behalf-of (jwt-bearer) exchange. The code does neither. Staff sign-in still uses the scope `openid profile email` (oidc.py:31). The RMM token comes from a separate "connect" consent flow (`rmmconsent`) that stores a refresh token and redeems it with `grant_type=refresh_token`. No `urn:ietf:params:oauth:grant-type:jwt-bearer` call exists in the codebase, and the tests mock only the refresh grant. No test or doc shows the RMM accepting a token from this flow, so "verified against the RMM's auth rules" is unevidenced. | evaluator:code-quality, evaluator:integration, evaluator:business-logic | 85% | fixed |
| F-006 | major | `backend/tests/test_integrations.py (rekey test); backend/app/rekey.py:224-236` | The new `UserRmmToken` loop in `rekey.py` has no test. The existing rekey test never references `user_rmm_tokens`, and no other test does either. This is not in the stated criteria, but it is an untested new code path. | evaluator:code-quality | 80% | fixed |
| F-007 | major | `backend/tests/test_integrations.py (the rekey path in backend/app/rekey.py):24-26` | `rekey.main()` now re-encrypts `user_rmm_tokens.token_enc`, but the only rekey test inserts an integration credential and never creates a token row. A bug in this new loop would not be caught. Also, `crypto.reencrypt` on one undecryptable token row aborts the whole job and rolls back every row. | evaluator:integration | 80% | fixed |
| F-009 | advisory | `backend/app/rmm_tokens.py:72` | `has_token(db, user_id)` has no type annotation on `user_id`, while `clear` uses `int`. | evaluator:code-quality | 80% | deferred |

## Recommendation
Owner decision 2026-12-19: accept the refresh-token approach (one-time consent with the staff client, refresh token redeemed for RMM-audience tokens; azp is the PSA app, the same as on-behalf-of). ROADMAP criterion 1 was reworded to match. F-008 (live acceptance by the RMM) is checked by the owner on the dev server, following docs/INTEGRATIONS.md.

## Reviewer Verdicts
- Cycle 1, testing-qa-verification-specialist: **NEEDS WORK**
- Cycle 1, engineering-senior-developer: **NEEDS WORK**
- Cycle 1, engineering-laravel-specialist: **PASS**
- Cycle 1, evaluator:code-quality: **NEEDS WORK**
- Cycle 1, evaluator:integration: **NEEDS WORK**
- Cycle 1, evaluator:business-logic: **NEEDS WORK**
- Cycle 2, testing-qa-verification-specialist: **NEEDS WORK**
- Cycle 2, engineering-senior-developer: **PASS**
- Cycle 2, engineering-laravel-specialist: **PASS**
- Cycle 2, evaluator:code-quality: **PASS**
- Cycle 2, evaluator:integration: **NEEDS WORK**
- Cycle 3, testing-qa-verification-specialist: **NEEDS WORK**
- Cycle 3, engineering-senior-developer: **NEEDS WORK**
- Cycle 3, engineering-laravel-specialist: **NEEDS WORK**
- Cycle 3, evaluator:integration: **NEEDS WORK**

## Suggestions (Not Required)
- F-003 `backend/app/routers/rmm.py`: `rmm.py` imports the private helper `_enabled_rmm` (and `RMM_CONNECT_URL`) from `routers/auth.py`. `_enabled_rmm` is a database lookup for the enabled RMM integration, and it sits in an HTTP router. `_enabled_rmm` is used in `auth.py` at lines 217 and 296 and in `rmm.py` at line 115. (fix: Move `_enabled_rmm` into `app/rmm_tokens.py` or `services.py` as a public `enabled_rmm(db)`. Put `RMM_CONNECT_URL` in `rmm_tokens.py` next to `SCOPE_TEMPLATE`. Import both from there in both routers.)
- F-004 `backend/app/routers/rmm.py`: `SEGMENT` is defined at line 24, but `_route` repeats the same regex literal `[A-Za-z0-9_-]{1,64}` at line 29 for `{id}`. The pattern lives in two places. (fix: Build the `{id}` replacement from `SEGMENT.pattern`.)
- F-009 `backend/app/rmm_tokens.py`: `has_token(db, user_id)` has no type annotation on `user_id`, while `clear` uses `int`. (fix: Annotate `user_id: int`.)

## Deferred (Medium Confidence)
- `backend/app/routers/rmm.py` [major, 70%]: When the RMM still returns 401 after one forced refresh, `_map` raises `rmm_consent_required` but does not delete the token row. Entra can issue a token that the RMM rejects, for example when the RMM audience or app registration is misconfigured, or the user has no RMM role mapping. `/rmm/status` then keeps reporting `connected: true`. The user is sent through consent, which succeeds and stores a fresh token, and the next call fails with 401 again.
- `backend/app/rekey.py` [minor, 65%]: `crypto.reencrypt(t.token_enc)` raises `InvalidToken` for a single undecryptable `user_rmm_tokens` row, for example one written under a key that has since been removed. Nothing catches it, so the whole job aborts before `db.commit()`. The vendor credentials rotated earlier in the same run are rolled back too.
- `backend/app/services.py` [minor, 60%]: The check `data.get("role") in ("billing", "read_only")` hard-codes which roles lack RMM access. The permission matrix in `permissions.py` already says this.
- `backend/app/rmm_tokens.py` [minor, 70%]: The module docstring says refresh is serialized with `SELECT ... FOR UPDATE` on the user's row. The code locks the `user_rmm_tokens` row. When no row exists nothing is locked, which is harmless.
- `backend/app/rmm_tokens.py` [advisory, 60%]: The `now` parameter is untyped in `store` and `access_token`. `has_token(db, user_id)` has no type on `user_id` and no return type. `access_token` also holds the row lock across the 15 s Entra call.
- `backend/app/rmm_tokens.py` [advisory, 50%]: The Entra login host is defined twice, as `LOGIN_URL` in rmm_tokens.py and `LOGIN_BASE` in oidc.py. There is no check that `entra_tenant_id` is set before the refresh URL is built. An unconfigured tenant produces a request to `/oauth2/v2.0/token` with an empty tenant segment, which fails as a generic 502.
- `backend/app/routers/auth.py` [minor, 55%]: `rmm_status.connected` is true whenever any `user_rmm_tokens` row exists. It does not check that the row belongs to the current enabled integration, can be decrypted, or has a usable refresh token.
- `backend/app/rmm_tokens.py (and docs/INTEGRATIONS.md:115-122)` [major, 75%]: Criterion 1 requires the OBO (jwt-bearer) exchange and says the RMM accepts the resulting token, "verified against the RMM's auth rules". The code still uses only the refresh-token grant. The docs now record this as a deliberate deviation (F-002 is addressed in docs). But nothing in the tests or docs shows that the RMM accepts a token from this flow. The doc setup steps (allowlist the staff `client_id`, which sets `azp`) are claims, not evidence. The 28-CONTEXT note also says "(assumed)".
- `backend/tests/test_integrations.py (and backend/app/rekey.py)` [minor, 70%]: The rekey test now covers a good `user_rmm_tokens` row. The `except InvalidToken` branch in `rekey.py` is still untested. That branch skips a corrupt row, prints "skipped N", and keeps the other rows. No test inserts an undecryptable token row, so removing the `try/except` would not fail any test.
- `backend/app/rmm_tokens.py (with docs/INTEGRATIONS.md 117)` [advisory, 60%]: Success criterion 1 asks for an OAuth on-behalf-of (jwt-bearer) exchange. The code uses a one-time consent plus the `refresh_token` grant. No jwt-bearer exchange exists. The docs explain the design, but the plan was not formally changed.
- `backend/tests/test_rmm_proxy.py` [minor, 70%]: The assertion `rmm.calls[0][4] == b'{"secret":"xyz"}' or b"xyz" in rmm.calls[0][4]` is nearly vacuous, because the second branch alone passes. It does not pin that the body is forwarded unchanged.
- `backend/tests/test_rmm_proxy.py` [minor, 60%]: `_forward` writes an audit row with `status=None` when the RMM is unreachable, and with a 5xx status when it fails. For non-view routes, no test checks that audit row on failure paths. The PUT and DELETE verbs and the chunked (no Content-Length) body path are also untested.
- `backend/tests/test_rmm_tokens.py` [minor, 55%]: The rekey test only checks that the good row still works. It does not assert that the corrupt row is left untouched or that the "skipped 1 undecryptable" message is printed. It also does not check that `rekey.main()` still returns 0 after a skip.
- `backend/app/rekey.py` [minor, 55%]: Integration credentials are re-encrypted with no `InvalidToken` handling. One undecryptable integration row still aborts the whole job and rolls back everything, including the token rows. This differs from the tolerant handling of token rows.

## Fixes Applied
- cycle 1: engineering-backend-architect on F-001, F-002, F-006 (done); engineering-senior-developer on F-005, F-007 (partial); checks 14/15 passed
- cycle 2: engineering-backend-architect on F-008, F-010 (partial); checks 14/15 passed

## Cycle Delta
- cycle 1: 5 must-fix, 2 suggestions, 7 deferred, 0 dropped (low confidence)
- cycle 2: 2 must-fix (resolved 5, new 2, unchanged 0), 1 suggestions, 7 deferred, 0 dropped (low confidence)
- cycle 3: 3 must-fix (resolved 0, new 1, unchanged 2), 0 suggestions, 0 deferred, 0 dropped (low confidence)

## Coverage
No coverage data found (looked for coverage/coverage-summary.json, coverage-summary.json, coverage/lcov.info, lcov.info, coverage.xml, coverage/cobertura-coverage.xml, coverage/coverage.xml, coverage.txt, coverage/coverage.txt). Advisory only: run the test suite with coverage to check review.coverage_thresholds.
