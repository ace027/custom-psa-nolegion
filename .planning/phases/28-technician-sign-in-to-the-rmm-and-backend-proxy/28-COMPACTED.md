---
phase: 28-technician-sign-in-to-the-rmm-and-backend-proxy
compacted: 2026-12-19
original_summaries: [28-01-SUMMARY.md, 28-02-SUMMARY.md, 28-03-SUMMARY.md]
requirements_satisfied: [REQ-19]
---

# Phase 28: Technician sign-in to the RMM and backend proxy — Compacted Summary

## Deliverables
- 28-01 Permissions, encrypted token store and token service (Complete): backend/app/rmm_webhooks.py
- 28-02 Connect-to-RMM consent flow (Complete with Warnings): backend/app/auth/oidc.py, backend/app/routers/auth.py, backend/tests/test_rmm_connect.py, docs/INTEGRATIONS.md
- 28-03 Permission-gated RMM proxy (Complete): backend/app/integrations/custom_rmm.py, backend/app/main.py, backend/app/routers/rmm.py, backend/tests/test_rmm_proxy.py, backend/tests/test_zz_api_contract.py, docs/api/openapi.json

## Decisions
- 28-01: The Entra refresh client uses httpx's default trust store with no extra RMM CA, the same as RmmClient's Entra login client
- 28-02: Error bodies follow the existing `HTTPException` style used in `tickets.py`, so the 409 body is `{"detail": {"code": "rmm_not_configured"}}`. 28-03 should use t
- 28-03: All four proxy handlers depend on `require(P.RMM_VIEW)`, which satisfies the contract test's permission marker and refuses API keys through `KEY_FORBIDDEN`. The
- 28-03: The rule "403 on a denied route" comes after the 404 path checks, so a route outside the allowlist is 404 for every role.
- 28-03: The handler commits after every `access_token` call, including when `RmmConsentRequired` is raised, so the deleted stale row and any rotated refresh token are s

## Conventions and Open Questions
- 28-01 convention: rmm_tokens functions do not commit
- 28-01 convention: the caller owns the transaction, so a delete before RmmConsentRequired or a rotated refresh token is only saved when the caller commits. 28-02 and 28-03 must co
- 28-02 convention: `routers/auth.py` exports `RMM_CONNECT_URL = "/api/v1/auth/rmm/connect"`
- 28-02 convention: 28-03 should use it for `connect_url` in the `rmm_consent_required` response.
- 28-03 convention: The 28-03 proxy lives in `backend/app/routers/rmm.py`. Phases 29-32 add routes by appending to `ROUTES` as `(method, compiled pattern, permission)`.
- 28-03 convention: Error codes the frontend should handle: `rmm_consent_required` (carries `connect_url`), `rmm_forbidden` (carries `rmm`), `rmm_unavailable` and `rmm_not_configur

## Files Modified
| File | Change |
|------|--------|
| `backend/app/rmm_webhooks.py` | 28-01: Permissions, encrypted token store and token service |
| `backend/app/auth/oidc.py` | 28-02: Connect-to-RMM consent flow |
| `backend/app/routers/auth.py` | 28-02: Connect-to-RMM consent flow |
| `backend/tests/test_rmm_connect.py` | 28-02: Connect-to-RMM consent flow |
| `docs/INTEGRATIONS.md` | 28-02: Connect-to-RMM consent flow |
| `backend/app/integrations/custom_rmm.py` | 28-03: Permission-gated RMM proxy |
| `backend/app/main.py` | 28-03: Permission-gated RMM proxy |
| `backend/app/routers/rmm.py` | 28-03: Permission-gated RMM proxy |
| `backend/tests/test_rmm_proxy.py` | 28-03: Permission-gated RMM proxy |
| `backend/tests/test_zz_api_contract.py` | 28-03: Permission-gated RMM proxy |
| `docs/api/openapi.json` | 28-03: Permission-gated RMM proxy |

## Verification
- 28-01 (REQ-19): 7/7 verification commands passed
- 28-02 (REQ-19): 6/6 verification commands passed
- 28-03 (REQ-19): 4/4 verification commands passed

## Agents
- 28-01: engineering-security-engineer
- 28-02: engineering-security-engineer
- 28-03: engineering-backend-architect

## Also Covered
- backend/app/permissions.py
- backend/alembic/versions/0048_user_rmm_tokens.py
- backend/app/models.py
- backend/tests/conftest.py
- backend/tests/test_seed_and_migrations.py
- backend/app/rmm_tokens.py
- backend/app/rekey.py
- backend/app/services.py
- backend/tests/test_rmm_tokens.py
- backend/tests/test_permissions.py
