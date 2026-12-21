# Phase 28: Technician sign-in to the RMM and backend proxy -- Context

## Phase Goal
Signed-in technicians act in the RMM on their own authority: the PSA obtains a delegated RMM token for each technician, keeps it encrypted, and proxies RMM calls behind new PSA permissions.

## Requirements Covered
- REQ-19: delegated technician tokens for the RMM, encrypted per-user token storage cleared on sign-out and deactivation, consent once, rmm:view / rmm:act / rmm:admin permissions gating an allowlisted proxy, RMM refusals passed through clearly, the RMM audit shows the real technician

## What Already Exists (from prior phases)
- Staff sign-in: authlib server-side code flow with PKCE, client 'entra_staff' (settings entra_tenant_id/entra_client_id/entra_client_secret, scope 'openid profile email') in backend/app/auth/oidc.py; client names must not be prefixes of each other (shared state cookie)
- POST /auth/logout in backend/app/routers/auth.py:149; users.entra_oid; services.update_user
- backend/app/crypto.py: MultiFernet encrypt_credentials/decrypt_credentials/reencrypt; backend/app/rekey.py re-encrypts stored secrets on key rotation
- backend/app/permissions.py: 'area:verb' constants, MATRIX per role (admin, manager, tech, billing, read_only), KEY_FORBIDDEN for API keys; require(P.X) dependency
- Phase 25-27: RmmClient (app token, base URL, extra CA, RmmHttpError with .status), integration kind 'rmm' with config app_id_uri, migration head 0047
- RMM auth rules (ace027/custom-rmm crates/rmm-api/src/auth.rs, caller.rs): a user token has non-empty scp (delegated scope 'access_as_user') and idtyp absent or 'user'; roles Admin / Technician come from the token's roles claim; tech_id is the user's oid; when azp is an allowlisted integration app the RMM records via=azp in its audit, alongside the technician
- RMM OpenAPI (custom-rmm docs/openapi.json) lists every route used in the proxy table below

## Key Design Decisions
- Delegated token by refresh-token redemption, not jwt-bearer OBO (assumed): the staff login is a server-side code flow, so the PSA never holds a PSA-audience access token to exchange. A one-time 'connect to RMM' authorize with the same staff client (scope 'openid offline_access {app_id_uri}/access_as_user') yields a refresh token; the backend redeems it at the tenant token endpoint for RMM-audience tokens. The RMM sees azp = the PSA staff client id, exactly as with OBO.
- Owner setup, documented in docs/INTEGRATIONS.md: add redirect URI {PUBLIC_URL}/api/v1/auth/rmm/callback and the delegated permission {app_id_uri}/access_as_user to the staff app registration; assign technicians the RMM app roles; add the PSA staff client id to the RMM's integration-app allowlist.
- Storage: table user_rmm_tokens (user_id PK FK users ON DELETE CASCADE, integration_id FK integrations ON DELETE CASCADE, token_enc Text holding Fernet JSON {refresh_token, access_token, expires_at}, updated_at). Staff-internal, no RLS; the app role gets SELECT, INSERT, UPDATE, DELETE. rekey.py re-encrypts token_enc. Cleared on logout, on deactivation, on entra_oid change and on role change to billing or read_only.
- Refresh is serialized per user with SELECT ... FOR UPDATE on the user's row; the access token is reused until 120 s before expires_at; Entra's rotated refresh token replaces the stored one. invalid_grant or interaction_required deletes the row and raises RmmConsentRequired.
- Permissions: rmm:view, rmm:act, rmm:admin. admin gets all three; manager and tech get view and act; billing and read_only get none. All three are in KEY_FORBIDDEN (the proxy always uses a person's delegated token).
- Proxy: /api/v1/rmm/proxy/{path:path} for GET, POST, PUT, DELETE, driven by a fixed table of (method, RMM path pattern, permission). Path segments are matched as [A-Za-z0-9_-]{1,64}; anything else, or a route not in the table, is 404. Query strings are forwarded; request bodies are JSON up to 1 MiB; httpx timeout 15 s.
- Proxy table: rmm:view = GET devices, devices/{id}, devices/{id}/events, devices/{id}/metrics, action-runs, action-runs/{id}, audit, enrollment-tokens. rmm:act = POST agents/{id}/actions, bulk-actions/preview, bulk-actions, devices/{id}/inventory-scan, devices/{id}/approve, devices/{id}/reject, enrollment-tokens, enrollment-tokens/{id}/revoke. rmm:admin = POST agents/{id}/revoke, GET/POST webhooks, DELETE webhooks/{id}, GET webhooks/{id}/dead-letters, POST webhooks/{id}/rotate, POST webhooks/deliveries/{id}/replay, GET/PUT catalog, GET admin/agents, GET admin/rollout. Not proxied: integration/*, shell-sessions/*, technicians/me/*, agents/{id}/shell (Phase 31 adds the shell ones), trust, admin/artifacts, admin/techlist-draft.
- Error mapping: RMM 2xx/4xx other than 401/403 pass through with the RMM's JSON body and status; RMM 403 -> 403 {code:'rmm_forbidden', detail:'The RMM refused this action for your RMM role', rmm: <RMM body>}; RMM 401 -> one forced refresh and retry, then 409 {code:'rmm_consent_required', connect_url}; no stored token -> the same 409; network error or RMM 5xx -> 502 {code:'rmm_unavailable'}; no enabled rmm integration -> 409 {code:'rmm_not_configured'}.
- Every proxied rmm:act or rmm:admin call writes a PSA audit row 'rmm.proxy' with method, RMM path and the RMM status (never bodies or tokens).
- Skipped (lean): a live Entra spike (no tenant in CI; token variants are covered with mocked Entra responses), a circuit breaker, any frontend (the RMM tab is Phase 29).

## Plan Structure
- **Plan 28-01 (Wave 1)**: Permissions, encrypted token store and token service -- Add rmm:view/act/admin, the user_rmm_tokens table and app/rmm_tokens.py, which stores, refreshes (serialized per user) and clears each technician's delegated RMM token.
- **Plan 28-02 (Wave 2)**: Connect-to-RMM consent flow -- A signed-in staff user with RMM permission connects their Entra account to the RMM once; the callback checks it is the same person and stores the delegated token.
- **Plan 28-03 (Wave 3)**: Permission-gated RMM proxy -- An allowlisted proxy forwards RMM calls with the technician's own delegated token, gated by rmm:view/act/admin, with clear error mapping and PSA audit rows for act and admin calls.
