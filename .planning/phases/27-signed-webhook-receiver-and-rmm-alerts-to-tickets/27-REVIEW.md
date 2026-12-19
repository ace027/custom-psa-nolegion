# Phase 27: Signed webhook receiver and RMM alerts to tickets — Review Summary

## Result: PASSED

**Cycles Used**: 3
**Reviewers**: testing-qa-verification-specialist, engineering-backend-architect
**Completed**: 2026-12-19

## Findings Summary
- Must-fix (blocker, critical, major) found: 2; fixed: 2; unresolved: 0
- Suggestions (minor, advisory): 1
- Deferred (confidence 50-79%): 3
- Hot spots (flagged by 2+ reviewers): `backend/app/rmm_webhooks.py`

## Findings Detail
| ID | Severity | Location | Issue | Reviewers | Confidence | Status |
|----|----------|----------|-------|-----------|------------|--------|
| F-001 | major | `backend/app/rmm_webhooks.py:71` | `int(ts)` runs on the unauthenticated `webhook-timestamp` header before any signature check. A header of 4301 or more ASCII digits passes `isdigit()`, and `int()` then raises `ValueError` (confirmed on this interpreter). `ValueError` is not `BadSignature`, so the request returns 500. This path is reached only when the integration exists, is enabled, and has a secret. An unknown id or a missing secret still returns 401. | testing-qa-verification-specialist, engineering-backend-architect | 90% | fixed |
| F-002 | minor | `backend/app/rmm_alerts.py (called from backend/app/rmm_webhooks.py 177):309-321` | `_clear` hardcodes "Alert cleared in NinjaOne at ..." in the system note. `recheck_due` now calls it for custom-RMM alerts, so those tickets get a note naming the wrong vendor. | testing-qa-verification-specialist | 80% | deferred |
| F-003 | major | `backend/app/rmm_webhooks.py:80-83` | F-001 is fixed. The timestamp is now capped at 12 digits, and `isdigit()` is checked together with `isascii()`. A neighbouring unauthenticated header, `webhook-signature`, has the same flaw. `base64.b64decode(b64, validate=True)` raises a plain `ValueError`, not `binascii.Error`, when the string has a non-ASCII character. The `except binascii.Error` therefore misses it. I ran `verify` with `webhook-signature: "v1,\xe9"`, a valid timestamp and a valid-looking id. It raised `ValueError`, so the receiver would answer 500 instead of 401. This is reachable by anyone for an integration that is enabled and has a secret. No test covers it. | testing-qa-verification-specialist | 95% | fixed |

## Reviewer Verdicts
- Cycle 1, testing-qa-verification-specialist: **NEEDS WORK**
- Cycle 1, engineering-backend-architect: **NEEDS WORK**
- Cycle 2, testing-qa-verification-specialist: **NEEDS WORK**
- Cycle 2, engineering-backend-architect: **PASS**
- Cycle 3, testing-qa-verification-specialist: **PASS**

## Suggestions (Not Required)
- F-002 `backend/app/rmm_alerts.py (called from backend/app/rmm_webhooks.py 177)`: `_clear` hardcodes "Alert cleared in NinjaOne at ..." in the system note. `recheck_due` now calls it for custom-RMM alerts, so those tickets get a note naming the wrong vendor. (fix: Take the vendor name from the integration kind (for example a `vendor` parameter on `_clear`, passed as "the RMM" or the integration name), or use neutral wording.)

## Deferred (Medium Confidence)
- `backend/app/rmm_webhooks.py` [major, 65%]: `recheck_due` loops over all enabled rmm integrations in one session and one commit. The `except` catches only `VendorError`. Any other exception rolls back the whole worker transaction. Examples are `build_adapter` raising on a bad stored config, `datetime.fromisoformat(checked)` failing on a malformed `rmm_alerts_checked_at`, or a failure inside `_clear` or `tsvc.resolve_by_system`. The worker logs it and retries on the next tick.
- `backend/app/rmm_webhooks.py` [minor, 55%]: `secrets_for` can raise `ValueError` from `decode_secret`, or `ValueError`/`TypeError` from `datetime.fromisoformat(until)`, if the stored credential or config value is malformed. This runs in the public path with no handler. A bad stored value gives a 500 on every delivery for that integration, not a 401. I found no code path that writes a malformed value, because the setter validates the secret and writes `until` itself. This is defensive only.
- `backend/app/rmm_alerts.py` [minor, 75%]: `_clear` always writes "Alert cleared in NinjaOne at …" to the ticket. The new `recheck_due` in `rmm_webhooks.py` also calls it for custom-RMM alerts, so those ticket notes name the wrong vendor.

## Fixes Applied
- cycle 1: engineering-backend-architect on F-001 (done); checks 10/12 passed
- cycle 2: engineering-backend-architect on F-003 (done); checks 11/12 passed
- minor findings: engineering-backend-architect on F-002, F-004 (done); checks failed (1/12), changes undone

## Cycle Delta
- cycle 1: 1 must-fix, 1 suggestions, 3 deferred, 0 dropped (low confidence)
- cycle 2: 1 must-fix (resolved 1, new 1, unchanged 0), 0 suggestions, 0 deferred, 0 dropped (low confidence)
- cycle 2: every earlier finding resolved; closing round for 1 new finding(s): one fix round, then a check of those only
- cycle 3: 0 must-fix (resolved 1, new 0, unchanged 0), 0 suggestions, 0 deferred, 0 dropped (low confidence)

## Coverage
No coverage data found (looked for coverage/coverage-summary.json, coverage-summary.json, coverage/lcov.info, lcov.info, coverage.xml, coverage/cobertura-coverage.xml, coverage/coverage.xml, coverage.txt, coverage/coverage.txt). Advisory only: run the test suite with coverage to check review.coverage_thresholds.
