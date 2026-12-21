# Phase 25: Generalize integrations and connect the custom RMM -- Context

## Phase Goal
The custom RMM is a second integration kind ('rmm') next to NinjaOne, connected with an Entra app-only token (RMM.Integration role), and no PSA code path assumes NinjaOne is the only RMM.

## Requirements Covered
- REQ-15: Generalize the integration framework: new kind 'rmm' (base URL + Entra app credentials, Fernet-encrypted), Test connection against the RMM, and remove the hard-coded 'ninjaone' checks (alerts, sync source, billing device counts, Integrations UI) with NinjaOne behaviour unchanged.

## What Already Exists (from prior phases)
- integrations table (models.py:1646) with kind CHECK ck_integrations_kind IN ('ninjaone','hudu') from alembic 0010; Alembic head is 0044_support_contact.py
- Credentials are Fernet-encrypted via app/crypto.py encrypt_credentials/decrypt_credentials; integration_services._store keeps only registry.CREDENTIAL_FIELDS[kind]
- Adapters: app/integrations/base.py (Adapter protocol: test_connection, list_clients, list_assets; AlertAdapter: list_alerts), ninjaone.py (NinjaOneClient with cached client-credentials token, cleared on 401), hudu.py; registry.build_adapter; tests swap registry.build_adapter via tests/vendorfakes.py; adapter tests use httpx.MockTransport (tests/test_vendor_adapters.py)
- Routes in app/routers/integrations.py: POST /integrations/{id}/test calls integration_services.test -> build_adapter(i).test_connection()
- RMM side (custom-rmm Phase 15, merged): Integration callers authenticate with an Entra app token carrying role RMM.Integration; GET /healthz (no auth) and GET /api/v1/devices (scoped caller, Integration sees PSA-linked clients) exist
- Design: .planning/explorations/2026-12-18-rmm-tab-integration-design.md (approach B, Milestone A)

## Key Design Decisions
- New kind id is 'rmm', shown in the UI as 'Custom RMM'. Credentials: tenant_id, client_id, client_secret (all Fernet-encrypted). Config: app_id_uri (required, the RMM API's Entra Application ID URI, must start with 'api://' or 'https://').
- Token: POST https://login.microsoftonline.com/{tenant_id}/oauth2/v2.0/token, grant_type=client_credentials, scope='{app_id_uri}/.default'; cached until 60 s before expires_in; cleared and retried once on a 401 from the RMM. The client secret is only ever sent to login.microsoftonline.com, never to base_url, so the rmm kind needs no host allowlist.
- Test connection for 'rmm': GET {base}/healthz must return 200, then GET {base}/api/v1/devices?limit=1 with the bearer token must return 200. 401/403 -> VendorError naming the RMM.Integration role.
- Owner decision: the 'rmm' kind accepts any https port (NinjaOne and Hudu rules unchanged: NinjaOne host allowlist and port 443). TLS verification always on; an optional extra CA is read from settings.rmm_ca_file (default '/run/rmm-ca.pem'), used only when that file exists and is non-empty, on top of the system CAs. docker-compose.yml mounts ${RMM_CA_FILE:-/dev/null} to /run/rmm-ca.pem:ro in api and worker.
- Owner decision: asset merge precedence is custom RMM, then NinjaOne, then Hudu; Hudu still wins for network gear (network order: hudu, rmm, ninjaone).
- Kind capabilities live in app/integrations/registry.py: RMM_KINDS = ('ninjaone', 'rmm') (assets sourced 'rmm', counted for per-device billing); ALERT_POLL_KINDS = ('ninjaone',) (the custom RMM's alerts arrive by webhook in Phase 27, so it is never polled).
- Client and device sync for 'rmm' arrives in Phase 26: RmmClient.list_clients/list_assets raise VendorError('Client and device sync for the custom RMM is not available yet') so a sync run records that message instead of crashing.
- Billing device count: brepo.ninjaone_device_count becomes rmm_device_count counting distinct active assets that have a source from any RMM_KINDS integration. DeviceCountOut gains rmm_devices; ninjaone_devices stays as a deprecated alias carrying the same value so existing API clients do not break.
- RETRO High item 2 checked: no new table in this phase; the only schema change widens a CHECK constraint (migration 0045), tenancy/RLS unchanged and tests/conftest.py already resets integrations.

## Plan Structure
- **Plan 25-01 (Wave 1)**: 'rmm' integration kind with Entra app-token adapter -- Add the 'rmm' integration kind: schema and migration, an RmmClient adapter that gets an Entra app-only token and tests the connection against the RMM, per-kind URL/config/credential validation and the optional extra CA.
- **Plan 25-02 (Wave 2)**: Generalize NinjaOne-only paths per integration kind -- Make asset sync, asset merge precedence, alert polling and the per-device billing count work per integration kind using registry.RMM_KINDS / ALERT_POLL_KINDS, with NinjaOne behaviour unchanged.
- **Plan 25-03 (Wave 2)**: Integrations UI: Custom RMM and device-count banner -- Show the custom RMM as a third system on the Integrations page with its connect form, and make the agreement device-count banner RMM-neutral.
