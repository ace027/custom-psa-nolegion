# Integration: psa → rmm

Computed in code by `/triad:map --bridge rmm` on 2026-12-21. Calls: the HTTP requests psa makes; routes: what rmm serves (OpenAPI spec).

**Summary:** 0 endpoint(s) matched, 5 missing on rmm, 0 with a method mismatch, 43 rmm endpoint(s) psa does not call. 8 call site(s), 43 route(s).

## Missing on rmm

| Method | Path | Called from |
|---|---|---|
| POST | `/:param/oauth2/v2.0/token` | `backend/app/integrations/custom_rmm.py:73`, `backend/app/mail/graph.py:182`, `backend/app/rmm_tokens.py:110` |
| GET | `/api/:param` | `backend/app/integrations/hudu.py:63`, `frontend/src/api.ts:13` |
| POST | `/ws/oauth/token` | `backend/app/integrations/ninjaone.py:139` |
| POST | `/token` | `backend/app/onboarding_auth.py:119` |
| GET | `/api/v1/rmm/proxy/shell-sessions/:param/recording` | `frontend/src/pages/rmm/RmmDevice.tsx:46` |

## Method mismatch

_None._

## Unused rmm endpoints

| Method | Path | Defined in |
|---|---|---|
| GET | `/api/v1/action-runs` | `docs/openapi.json` |
| GET | `/api/v1/action-runs/:param` | `docs/openapi.json` |
| GET | `/api/v1/admin/agents` | `docs/openapi.json` |
| POST | `/api/v1/admin/artifacts` | `docs/openapi.json` |
| GET | `/api/v1/admin/rollout` | `docs/openapi.json` |
| GET | `/api/v1/admin/techlist-draft` | `docs/openapi.json` |
| POST | `/api/v1/agents/:param/actions` | `docs/openapi.json` |
| POST | `/api/v1/agents/:param/revoke` | `docs/openapi.json` |
| POST | `/api/v1/agents/:param/shell` | `docs/openapi.json` |
| GET | `/api/v1/audit` | `docs/openapi.json` |
| POST | `/api/v1/bulk-actions` | `docs/openapi.json` |
| POST | `/api/v1/bulk-actions/preview` | `docs/openapi.json` |
| GET | `/api/v1/catalog` | `docs/openapi.json` |
| PUT | `/api/v1/catalog` | `docs/openapi.json` |
| GET | `/api/v1/devices` | `docs/openapi.json` |
| GET | `/api/v1/devices/:param` | `docs/openapi.json` |
| POST | `/api/v1/devices/:param/approve` | `docs/openapi.json` |
| GET | `/api/v1/devices/:param/events` | `docs/openapi.json` |
| POST | `/api/v1/devices/:param/inventory-scan` | `docs/openapi.json` |
| GET | `/api/v1/devices/:param/metrics` | `docs/openapi.json` |
| POST | `/api/v1/devices/:param/reject` | `docs/openapi.json` |
| GET | `/api/v1/enrollment-tokens` | `docs/openapi.json` |
| POST | `/api/v1/enrollment-tokens` | `docs/openapi.json` |
| POST | `/api/v1/enrollment-tokens/:param/revoke` | `docs/openapi.json` |
| PUT | `/api/v1/integration/clients/:param` | `docs/openapi.json` |
| POST | `/api/v1/integration/clients/:param/offboard` | `docs/openapi.json` |
| PUT | `/api/v1/integration/clients/:param/sites/:param` | `docs/openapi.json` |
| PUT | `/api/v1/integration/technicians/:param/clients` | `docs/openapi.json` |
| POST | `/api/v1/shell-sessions/:param/open` | `docs/openapi.json` |
| GET | `/api/v1/shell-sessions/:param/recording` | `docs/openapi.json` |
| GET | `/api/v1/shell-sessions/:param/ws` | `docs/openapi.json` |
| POST | `/api/v1/technicians/me/credentials/register/begin` | `docs/openapi.json` |
| POST | `/api/v1/technicians/me/credentials/register/finish` | `docs/openapi.json` |
| PUT | `/api/v1/trust/:param` | `docs/openapi.json` |
| GET | `/api/v1/webhooks` | `docs/openapi.json` |
| POST | `/api/v1/webhooks` | `docs/openapi.json` |
| POST | `/api/v1/webhooks/deliveries/:param/replay` | `docs/openapi.json` |
| DELETE | `/api/v1/webhooks/:param` | `docs/openapi.json` |
| GET | `/api/v1/webhooks/:param/dead-letters` | `docs/openapi.json` |
| POST | `/api/v1/webhooks/:param/rotate` | `docs/openapi.json` |
| GET | `/healthz` | `docs/openapi.json` |
| GET | `/v1/artifacts/:param` | `docs/openapi.json` |
| POST | `/v1/enroll` | `docs/openapi.json` |

## Matched

_None._

## Limits

- Calls are found from URLs written in the code (fetch, axios and other HTTP clients, requests, Go net/http). A URL built elsewhere and passed in a variable is not seen; check the client module that wraps the API by hand.
- Paths are compared with each parameter as `:param`. A prefix only one side has (a mount point, a base URL path) is allowed and shown. Query strings and bodies are not compared.
- Routes come from the server's code where its framework is recognised, and from any OpenAPI or Swagger file. With neither, every call shows as missing.

## Reconciliation (checked by hand, 2026-12-21)

The automated matcher finds no matches, because the PSA builds RMM URLs from a base URL and a path. Checked against `custom-rmm/docs/openapi.json` instead:

- **Proxy allowlist** (`backend/app/routers/rmm.py` `ROUTES`, browser → `/api/v1/rmm/proxy/{path}`): all 29 entries exist in the RMM spec with the same method. That includes the device approve/reject (reject now returns 404 on a repeat and sets status `rejected`, RMM #14), enrollment tokens, actions, bulk actions, the shell grant/open/recording, key registration, webhooks, the catalog and the admin agents/rollout.
- **App-token adapter** (`backend/app/integrations/custom_rmm.py`): `devices`, `devices/{id}`, `action-runs/{id}`, `integration/clients/{id}`, `.../sites/{id}`, `.../offboard` and `integration/technicians/{id}/clients` all exist.
- **"Missing on rmm" rows are not RMM calls:** Entra token endpoints (`/{tenant}/oauth2/v2.0/token`), Hudu, NinjaOne (deprecated), onboarding OAuth, the PSA's own `/api/...` client, and the PSA proxy path for recordings (which maps to `GET /api/v1/shell-sessions/{id}/recording`).
- **RMM endpoints the PSA does not call, by design:** `shell-sessions/{id}/ws` (the browser connects directly with a ticket), `/v1/enroll` and `/v1/artifacts/{id}` (agent only), `admin/techlist-draft`, `admin/artifacts` and `PUT trust/{kind}` (operator signing flow, `rmm-sign`). (`/healthz` is called, by the connection test in `custom_rmm.py`.)

**Known gaps (open issues):**
- RMM #18: no endpoints yet to list or remove a technician's own keys. PSA #45 needs them, plus two new allowlist entries.
- RMM #16: the shell rejection reason is not forwarded to the relay (PSA #40).
- FR-1 (both backlogs): device presence and change events are not pushed yet. The PSA relies on page loads and the 5-minute offline sweep.
