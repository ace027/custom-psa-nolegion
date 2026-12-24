# Phase 27: Signed webhook receiver and RMM alerts to tickets — Review Fixes

Fixes applied by the review loop, one section per cycle. Re-review decides whether each one holds.

## Cycle 1

**Date**: 2026-12-19
**Checks**: 10/12 passed
**Files changed**: `backend/app/rmm_webhooks.py`, `backend/tests/test_rmm_webhooks.py`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-001 | major | `backend/app/rmm_webhooks.py` | engineering-backend-architect | fix applied | F-001 fixed. The timestamp guard in verify() now also requires len(ts) <= 12, so a 4301+ digit webhook-timestamp raises BadSignature (401) instead of ValueError (500). I added a 5000-digit timestamp case to test_verify_rejects. That test calls verify() directly, not the HTTP endpoint. |

## Cycle 2

**Date**: 2026-12-19
**Checks**: 11/12 passed
**Files changed**: `backend/app/rmm_webhooks.py`, `backend/tests/test_rmm_webhooks.py`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-003 | major | `backend/app/rmm_webhooks.py` | engineering-backend-architect | fix applied | In `verify`, the signature base64 decode now catches `ValueError` instead of `binascii.Error`. A non-ASCII `webhook-signature` now fails as `BadSignature` (401) instead of raising a 500. I added a `"v1,\xe9"` case to the reject test. `binascii` is still imported because `decode_secret` uses it at line 56. |
