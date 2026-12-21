# Phase 28: Technician sign-in to the RMM and backend proxy — Review Fixes

Fixes applied by the review loop, one section per cycle. Re-review decides whether each one holds.

## Cycle 1

**Date**: 2026-12-19
**Checks**: 14/15 passed
**Files changed**: `backend/app/rekey.py`, `backend/app/routers/rmm.py`, `backend/tests/test_integrations.py`, `backend/tests/test_rmm_proxy.py`, `backend/tests/test_rmm_tokens.py`, `docs/INTEGRATIONS.md`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-001 | major | `backend/app/routers/rmm.py` | engineering-backend-architect | fix applied | F-001, F-002 and F-006 are fixed. The proxy now returns 403 `rmm_forbidden` for any RMM 403, whatever the body. - The `rmm` field holds the parsed JSON, the first 500 characters of text, or None for an empty body. - Other empty bodies still pass through, and other non-JSON bodies are still 502. - F-002: I recorded the refresh-token design in `docs/INTEGRATIONS.md` as a decision that replaces OBO, with the reason. I did not implement OBO. The plan file does not appear to be in the files I may edit, so it still needs the same amendment. - The shared `psa_test` DB was being used by other agents' pytest runs at the same time, so my runs there errored. I verified in a throwaway DB, `psa_test_f1`, and dropped it afterwards. |
| F-002 | major | `backend/app/rmm_tokens.py` | engineering-backend-architect | fix applied | F-001, F-002 and F-006 are fixed. The proxy now returns 403 `rmm_forbidden` for any RMM 403, whatever the body. - The `rmm` field holds the parsed JSON, the first 500 characters of text, or None for an empty body. - Other empty bodies still pass through, and other non-JSON bodies are still 502. - F-002: I recorded the refresh-token design in `docs/INTEGRATIONS.md` as a decision that replaces OBO, with the reason. I did not implement OBO. The plan file does not appear to be in the files I may edit, so it still needs the same amendment. - The shared `psa_test` DB was being used by other agents' pytest runs at the same time, so my runs there errored. I verified in a throwaway DB, `psa_test_f1`, and dropped it afterwards. |
| F-006 | major | `backend/tests/test_integrations.py (rekey test); backend/app/rekey.py` | engineering-backend-architect | fix applied | F-001, F-002 and F-006 are fixed. The proxy now returns 403 `rmm_forbidden` for any RMM 403, whatever the body. - The `rmm` field holds the parsed JSON, the first 500 characters of text, or None for an empty body. - Other empty bodies still pass through, and other non-JSON bodies are still 502. - F-002: I recorded the refresh-token design in `docs/INTEGRATIONS.md` as a decision that replaces OBO, with the reason. I did not implement OBO. The plan file does not appear to be in the files I may edit, so it still needs the same amendment. - The shared `psa_test` DB was being used by other agents' pytest runs at the same time, so my runs there errored. I verified in a throwaway DB, `psa_test_f1`, and dropped it afterwards. |
| F-005 | major | `backend/app/rmm_tokens.py (also backend/app/routers/auth.py, backend/app/auth/oidc.py)` | engineering-senior-developer | not fixed | partial |
| F-007 | major | `backend/tests/test_integrations.py (the rekey path in backend/app/rekey.py)` | engineering-senior-developer | not fixed | partial |

## Cycle 2

**Date**: 2026-12-19
**Checks**: 14/15 passed
**Files changed**: `backend/tests/test_integrations.py`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-008 | major | `backend/tests/test_integrations.py` | engineering-backend-architect | not fixed | partial |
| F-010 | major | `backend/app/rmm_tokens.py` | engineering-backend-architect | not fixed | partial |
