# Design Exploration — RMM tab in the PSA (custom RMM integration)

## Initial Ask
"rmm is ready to integrate with the psa." The owner clarified: the PSA gets a separate **RMM tab**, like Breeze RMM's combined PSA+RMM app, so technicians operate the custom RMM (`ace027/custom-rmm`, milestone 2 "PSA-ready API" shipped 2026-12-18) from inside the PSA.

## Research Summary

### Facts
PSA (this repo):
- Integration framework: `Adapter`/`AlertAdapter` contract (`backend/app/integrations/base.py:69-78`), registry (`registry.py:9-24`), `integrations` table with Fernet-encrypted credentials (`models.py:1646-1664`, `crypto.py:19-33`), client maps (`models.py:1667-1680`), sync runs and a single worker loop (`asset_sync.py:200-244`, `worker.py:116-170, 267-292`). Adapters are read-only by design (`base.py:1`, `docs/INTEGRATIONS.md:97-106`).
- NinjaOne is hard-coded in several places: `asset_schemas.py:8` (kind Literal), `asset_sync.py:123`, `rmm_alerts.py:84` (alert polling only for ninjaone), `integration_services.py:55,200`, `billing_repo.py:509-520`, `frontend/src/pages/Integrations.tsx:46,216`.
- RMM hooks from Phase 12 exist but are unused: `organizations.rmm_client_id` (`models.py:54`), `assets.source`/`external_id`, ticket source `rmm` + `external_ref`, `entry_type` automation, `author_type` system, rule triggers `rmm_alert.opened/cleared` (`events.py:16-28`).
- No inbound webhook receiver (`routers/webhooks.py` is outbound only). No on-behalf-of code; staff login scope is `openid profile email` (`auth/oidc.py:28`); app-only tokens exist for Graph (`mail/graph.py:180-200`).
- Bridge report (`.planning/codebase/integration-rmm.md`): the PSA calls 0 of the RMM's 42 endpoints.

RMM (`/home/user/custom-rmm`):
- PSA app tokens need `RMM.Integration` + an allowlisted `azp` (`crates/rmm-api/src/auth.rs:380-409`). Client/site PUT and offboard are Integration-only, keyed by PSA ids (`integration.rs:187,268,350`).
- Devices, metrics, audit, action-run list are readable by the app token, scoped to linked clients (`caller.rs:63-77`). Actions, bulk (cap 50), inventory scan and `get_action_run` need a user token with Admin or Technician (`actions.rs:582,673`, `bulk.rs:199`, `scan.rs:185`); OBO is recorded as `via=azp` (`caller.rs:92`). Webhook admin, catalog, trust and rollout are Admin-only.
- Webhooks: 8 event types (`rmm-db/src/webhooks.rs:11-20`), thin body `{id,type,data:{id,url}}`, Standard Webhooks HMAC-SHA256 headers (`notify/worker.rs:181-194`), retries up to 24 h, dead letters, replay, secret rotation with 24 h overlap.
- Shell: co-signature checked against the manifest's `console_rp_id`/`console_origins`; cross-origin rejected (`attestation.rs:337-350`, `shell.rs:403-404`, `rmm-agent-core/src/shell_verify.rs:214`). `open` returns a single-use 60 s ticket; the browser connects `wss://<rmm>/api/v1/shell-sessions/{id}/ws?ticket=…` with no bearer (`shell.rs:47,321-323,539`).
- No patching, monitors/policies or script library; `script.run` was a deliberate non-goal; the RMM repo has no web UI.

### Inferences
- The PSA's origin must be in the RMM's signed manifest and the RP ID must be the PSA host or a parent domain; keys registered under another RP ID must be re-registered.
- `get_action_run` being user-only breaks "webhook, then fetch" for action events unless the RMM allows app reads for linked clients.
- `msp.technician_client` has no writer, so technician scoping must be built before the tab is useful to non-admins.

### Assumptions
- Breeze RMM is a combined PSA+RMM (monitoring, alerts, patching, scripts, tickets, billing in one app) per third-party listings (capterra.com/p/10291330/Breeze-RMM, softwareadvice.com/product/798650-Breeze-RMM); only its "one app, RMM section" shape is used here, not its feature set.
- Technician browsers can reach the RMM API host for the shell WebSocket.

## Product Definition
- **Target users:** MSP technicians and admins who already work in the PSA.
- **Primary outcome:** run the RMM entirely from the PSA: see devices, act on them, enroll them, open a shell, and get RMM alerts as tickets, without switching tools.
- **Value proposition:** one app, one login and one audit trail; RMM work lands on tickets and assets automatically.
- **Non-goals:** new RMM capabilities (patching, monitors, script library, `script.run`); a separate RMM web UI; removing NinjaOne; replacing the hardware-key co-signature; writing back to NinjaOne.

## Recommended Approach
**Approach B, in two milestones.** The PSA backend proxies every RMM call. It uses the PSA's app identity (`RMM.Integration`) for sync and reads, and the signed-in technician's on-behalf-of token for user actions. The browser never holds an RMM token; the only RMM credential it sees is the 60 s single-use shell ticket. The RMM's roles stay the final check; new PSA permissions (`rmm.view`, `rmm.act`, `rmm.admin`) hide the UI and reject proxy calls early. The PSA pushes technician-to-client scoping to the RMM, the same way it already owns clients and sites. Refresh tokens are stored Fernet-encrypted and cleared on sign-out or deactivation.

- **Milestone A (sync and alerts):** RMM prerequisites, generalize the integration kind, client/site sync, devices to assets, webhook receiver and alerts to tickets.
- **Milestone B (operate):** OBO identity (start with a short prototype against `auth.rs`), RMM tab with proxy, actions/bulk/scans, enrollment and approve/reject/revoke, shell, admin pages.

## Alternatives Considered
| Approach | Strengths | Tradeoffs | Decision |
|---|---|---|---|
| A: sync + read-only tab, app token only | No identity changes, smallest security surface, fast | Doesn't let technicians operate the RMM; tool switching stays | Rejected (folded into milestone A of B) |
| B: backend proxy with OBO, shell WebSocket direct | Tokens stay server-side; one audit trail; RMM roles enforce writes; reuses PSA patterns | Largest identity change; PSA stores staff refresh tokens; RMM host must be browser-reachable | **Chosen, two milestones** |
| C: browser calls the RMM directly (MSAL in SPA) | No proxy or token cache; lowest latency | RMM tokens in the browser, so a PSA XSS gives RMM control; broad CORS; PSA can't gate calls | Rejected |

## Feature Scope

### MVP — Milestone A (sync and alerts)
- [ ] RMM prerequisites: app read for `get_action_run` on linked clients; Integration-only endpoint for technician-to-client scoping; settle Entra `idtyp`/token version/`azp` allowlist with a test
- [ ] Generalize the integration framework: new kind `rmm`, remove hard-coded `ninjaone` checks (alerts, sync source, billing device counts, Integrations UI)
- [ ] Push clients and sites (and offboard) from the PSA, using `organizations.rmm_client_id`
- [ ] Pull RMM devices into assets (`source='rmm'`, `external_id`), with serial/hostname de-duplication across both RMMs
- [ ] Signed webhook receiver (Standard Webhooks verification, replay window, idempotency on event id), then fetch details
- [ ] RMM alerts to tickets (and clear), via the existing `source='rmm'` path and rule triggers
- [ ] Push technician-to-client scoping

### MVP — Milestone B (operate the RMM from the PSA)
- [ ] Entra: expose the RMM API scope, consent on the PSA staff app, keep tokens at login, jwt-bearer exchange, encrypted token cache
- [ ] PSA permissions `rmm.view`, `rmm.act`, `rmm.admin` and the proxy router
- [ ] RMM tab: device list, device page (inventory, metrics, events, audit, action runs)
- [ ] Actions, bulk actions (preview, cap 50), on-demand inventory scan, with results on the ticket/asset
- [ ] Enrollment tokens per client/site; approve, reject, revoke agents
- [ ] Remote shell: PSA origin and RP ID in the signed manifest, hardware-key registration page, xterm over the direct WebSocket
- [ ] Admin pages: webhooks (rotate, replay, dead letters), catalog

### Later
- [ ] Breeze-like features that need new RMM capabilities: patching, monitors/policies, script library (reopens the `script.run` decision)
- [ ] PSA-side shell relay (one origin) if technician browsers can't reach the RMM host
- [ ] Billing: separate device counts per RMM in agreements

## Experience / Workflow
- New top-level **RMM** nav section: Devices (filter by client/site/status), Enrollment, Action runs, Admin (webhooks, catalog) for `rmm.admin`.
- Device page: summary, inventory, metrics, events, linked asset and open tickets; buttons for actions, scan, shell (shown only with `rmm.act`).
- From a ticket or asset: "Run action" and "Open shell" jump to the device with the ticket linked; automation time is logged as `entry_type=automation`.
- Alerts arrive as `[RMM]` tickets and clear themselves the way NinjaOne alerts do today.
- First RMM action: if the technician has no stored token, they are sent through consent/sign-in once.

## Technical Direction
- **PSA backend:** a new adapter `integrations/rmm.py` (implements the Adapter/AlertAdapter contract plus write calls), `routers/rmm.py` (proxy, permission-gated), `routers/rmm_webhooks.py` (public, signature-verified), and a token service for OBO with an encrypted cache. Worker jobs for sync and scoping push.
- **PSA frontend:** `frontend/src/pages/rmm/` with an xterm-based shell component and WebAuthn registration and signing.
- **RMM:** phase-0 changes only (action-run read, scoping endpoint, Entra test, manifest origins, CORS/WS origin for the shell). No new features.
- **Contract:** RMM `docs/openapi.json` is the source; re-run `/triad:map --bridge rmm --repo psa` after each milestone to confirm coverage.
- **Constraints:** reversible migrations; PSA tests on real PostgreSQL including `test_isolation` and `test_zz_api_contract`; RMM rules (no server signing key, OpenAPI drift check, `.sqlx` prepare).

## Open Questions
1. **PSA and RMM hostnames, shared parent domain?** Sets the WebAuthn RP ID. *Resolve:* owner gives both production hosts before milestone B planning.
2. **Re-register existing hardware keys?** *Resolve:* owner decides once the RP ID is chosen; plan a key registration page in the PSA either way.
3. **Can technician browsers reach the RMM host for the shell WebSocket?** *Resolve:* check the deployment network; if not, move the shell relay from Later into milestone B.
4. **Asset source when both NinjaOne and the custom RMM cover a client.** *Resolve:* owner picks a precedence rule during milestone A planning (`assets.py:72-73` holds today's rules).
5. **Admin pages for PSA admins only, or also require the RMM Admin role?** *Resolve:* recommend both (PSA `rmm.admin` and RMM Admin); confirm at milestone B planning.
6. **Entra token details (`idtyp`, v1/v2 tokens) for OBO.** *Resolve:* prototype in milestone A phase 0 with a test in the RMM.
7. **Unchecked RMM ROADMAP success criteria.** *Resolve:* review the ones the integration depends on during phase 0.

## Start Input
Integrate the custom RMM (`ace027/custom-rmm`, milestone 2 PSA-ready API) into this PSA as an **RMM tab**, approach B from `.planning/explorations/2026-12-18-rmm-tab-integration-design.md`. Two milestones. **A:** RMM prerequisites (app read for action runs, technician-scoping endpoint, Entra test), generalize integrations so NinjaOne and the custom RMM coexist, client/site sync, devices to assets, signed webhook receiver, alerts to tickets, scoping push. **B:** on-behalf-of identity with encrypted token cache, `rmm.view/act/admin` permissions and backend proxy, RMM tab (devices, device page, actions, bulk, scans, enrollment, approve/reject/revoke), remote shell with hardware-key co-sign (PSA origin in the RMM manifest), webhook/catalog admin pages. Non-goals: new RMM features (patching, monitors, scripts), a separate RMM UI, removing NinjaOne. RMM-side work is limited to phase 0 and lives in the RMM repo.
