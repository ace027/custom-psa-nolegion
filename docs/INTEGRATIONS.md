# Vendor integrations and asset warranty (vCISO Phase 1)

> NinjaOne support was removed (phase 33). The custom RMM replaces it.

Status: **built.** Plan and later phases: [VCISO_PLAN.md](VCISO_PLAN.md). Step-by-step check: [verify/vciso-phase1.md](verify/vciso-phase1.md).

The PSA pulls device inventory and warranty dates from the **custom RMM** (computers, servers) and **Hudu**
(network gear and anything else you document there), merges them into one asset list per client,
and reports on warranties. It is **read-only toward the vendors**: it never changes anything in them.

Hudu is documented from its public REST API (`/api/v1/companies`, `/asset_layouts`, `/assets`, `x-api-key`).

## What you get
- **Settings > Integrations** (admin): connect a vendor, test it, sync now, see status, history and errors.
- **Client mapping:** vendor clients are listed, never guessed. A name match is *suggested*; you click to accept. Unmapped clients are a to-do; "ignore" skips one.
- **Organization page > Devices and warranty:** the merged device list with warranty status, a "Correct date" action, and (admin) a switch to publish to the portal.
- **Warranty** (admin, billing): all clients, soonest expiry first, filter by client, window and status, CSV download (audited).
- **Client portal > Devices** (optional): see below.

## Hudu articles
Ticket pages (`GET /tickets/{id}/hudu-articles`) and client pages (`GET /organizations/{id}/hudu-articles`, `ticket:read`) show article titles and links only, never content, up to 5, cached for 5 minutes. The client list is the mapped company's newest articles. Both answers carry `hudu_url` (the connected Hudu address) whenever Hudu is connected: `configured` is false when it is not, and a client with no Hudu mapping gets `configured: true` and no articles.

## Connecting Hudu
1. In Hudu: Admin > API Keys > New. Use a key limited to read access if your plan allows it.
2. Address is your Hudu URL, for example `https://yourcompany.huducloud.com`.
3. Hudu has no built-in warranty field. In the connect form, list **which asset layouts to import** and what kind each is, and name the field that holds the warranty end date:
```json
{"layouts": {"Switches": "network", "Firewalls": "network"},
 "warranty_end_field": "Warranty Expiration"}
```
Layouts not listed are never imported (Hudu also holds documents and applications). Dates may be `YYYY-MM-DD` or `MM/DD/YYYY`. An asset with no date shows **unknown**, never a guess.

## How the data is merged
- **De-duplication:** by normalized serial number within a client. Placeholder serials ("To Be Filled By O.E.M.", "0", "Default string") are ignored. If a serial is missing on either side, the hostname is used instead, but only when it cannot be a different device. The same serial under two clients stays two assets.
- **Precedence per field:** a tech's correction, then the system that owns that class of device (the RMM for computers and servers, Hudu for network gear), then the other. A device reported as network by either system is treated as network.
- **Disagreements:** if two systems give different warranty end dates, the owner's value is used and the device shows **sources disagree** so a tech can look.
- **Warranty status** is derived when you look: expired, expiring within 30 / 60 / 90 days, in warranty, or unknown. It is never stored.
- **Retired, not deleted:** a device the vendor stops reporting is marked retired after 30 days (`retire_after_days` in the integration's config). It comes back automatically if it reappears. The database does not let the app delete assets.
- **New devices:** a `device.created` event from the RMM starts a sync on the next worker cycle.
- **Merged, rejected, revoked or removed in the RMM:** the RMM decides. The asset is retired at once and stays retired while Hudu still lists it, until the RMM reports the device live again. When a duplicate is merged, its Hudu record moves to the original device's asset, unless the original already has one. Tickets and history stay on the duplicate's asset.
- **Corrections survive syncs.** A tech's corrected warranty date (with a reason) is kept separately and always wins; "Undo" returns to the vendor's value. Changes are audited, as are vendor warranty-date changes.
- **A failed sync changes nothing.** If the vendor is down, credentials are bad, or one client's fetch fails, existing data is untouched and the run shows the error. Other clients still sync.

## Sync schedule
The worker (`python -m app.worker`) syncs each enabled integration every 6 hours (`sync_hours` in its config, default 6). **Sync now** asks the worker, which picks it up within about a minute. A failing integration retries on the same interval, not in a tight loop.

## Credentials and the encryption key
- Vendor credentials are entered in the UI and stored **encrypted (Fernet)** in the database. The key is `CREDENTIALS_KEY` in `.env`, never in the database or repo.
- Credentials are **write-only**: the API and UI never return them, they are redacted from audit snapshots and never logged. The UI shows only "set" and the date.
- **Backups contain only ciphertext.** Restoring a backup without the key yields no usable secrets (you re-enter them). Keep the key in your secret store, **separate from database backups**, and back it up there: if you lose it, you must re-enter every vendor credential.
- Generate a key once: `docker compose run --rm api python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`, put it in `.env` as `CREDENTIALS_KEY=...`, and restart `api` and `worker`.
- **Rotate the key:** set `CREDENTIALS_KEY=<new>,<old>` (new first), restart, run `docker compose exec api python -m app.rekey`, then remove `<old>` and restart again.
- **Rotate a vendor credential:** Integrations > Replace credentials. The old value is overwritten.
- Use a **dedicated read-only** vendor account per system. One per vendor for the whole MSP.

## Client portal "Devices and warranty" (default off)
Two switches must both be on, both admin-only:
1. **Publish to portal** on the client's page (per client).
2. **Show devices** on the contact (per contact; the contact needs portal access first).

The contact then sees a Devices tab: totals, how many expire within 90 days, and a list of name, type, make/model, warranty end and status. **No serial numbers, vendor ids or internal notes.** Withdrawing the publish switch removes access immediately. Denied attempts are logged.

## Permissions
| Action | Who |
|---|---|
| Connect, edit, test, sync, map clients, see credentials status | admin (`integration:manage`) |
| View a client's devices | admin, tech, billing, read-only (`org:read`) |
| Correct a warranty date | admin, tech (`org:write`) |
| Warranty report and CSV | admin, billing (`report:read`) |
| Publish to the portal / flag a contact | admin (`portal:manage`) |

## Integration fields
Hooks for the future custom RMM and other modules. They are columns and API fields only: **the RMM connector itself is future work** and nothing reads or writes these from outside yet.

| Field | Values | Who writes it |
|---|---|---|
| `uuid` on clients, sites, contacts | UUID, always present, never changes | The database, at creation. Not client-writable. The integer `id` and all routes stay. |
| `rmm_client_id` on a client | UUID or null; unique across clients | Staff with `org:write` (PATCH a client). A second client with the same value gets 409 "rmm_client_id already linked to another client". |
| `source` on an asset | `manual`, `rmm`, `import` | The system. Assets created by a RMM sync are `rmm`, other syncs `import`, hand-entered ones `manual`. A sync never changes a manual asset's source. |
| `external_id` on an asset | text or null; unique per `source` when set | Read-only; reserved for the RMM's own device id. |
| `source` on a ticket | `manual`, `email`, `portal`, `rmm`, `api`, `rule` (and `project` for project tasks) | The system: `manual` for a staff session, `api` for an API-key request. The old `ui` value became `manual`, including in stored automation rule conditions. |
| `external_ref` on a ticket | up to 200 characters or null; unique per `source` when set | Sent when creating a ticket (trimmed; blank means none). A duplicate returns 409 with the existing `ticket_id` when the caller can see it. Cannot be changed afterwards. |
| `author_type` on a note | `human`, `system`, `ai` | `system` for notes the app writes itself (for example escalation notes), `human` for everything else including email replies. `ai` is reserved. |
| `entry_type` on a time entry | `labour`, `automation` | Sent when logging time (default `labour`). Automation time is always non-billable: sending `billable: true` returns 422, and the database refuses a billable or invoiced automation row. |
| `entra_tenant_id` on a user | Entra tenant id or null | Set at every successful Entra sign-in. Read-only. |

## Technician sign-in to the custom RMM
Technicians act in the RMM on their own authority: the PSA holds a delegated RMM token for each
technician (encrypted, like vendor credentials) and calls the RMM with it, so the RMM's audit shows
the real technician (and `via` = the PSA staff app).

### Owner setup (once)
1. **Staff app registration** (the PSA's Entra sign-in app): add the redirect URI
   `{PUBLIC_URL}/api/v1/auth/rmm/callback` (Web platform).
2. Same app, **API permissions**: add the delegated permission `{app_id_uri}/access_as_user` of the
   RMM's API app (the `app_id_uri` in the RMM integration's config, e.g. `api://custom-rmm`), and
   grant admin consent if your tenant does not let users consent themselves.
3. **RMM app roles:** in Entra, Enterprise applications > the RMM API > Users and groups, assign each
   technician the RMM role **Technician** or **Admin**. The RMM decides what a technician may do
   there; the PSA permissions below only decide who may try.
4. **RMM allowlist:** add the PSA staff app's client id (`ENTRA_CLIENT_ID`) to the RMM's
   integration-app allowlist, so the RMM accepts tokens issued to the PSA and records `via`.
5. The RMM integration must be enabled in the PSA with `app_id_uri` in its config.

### Decision: refresh-token flow instead of OBO
The plan called for an OAuth on-behalf-of (`jwt-bearer`) exchange. It is replaced by a one-time
consent plus the `refresh_token` grant, so the PSA's sign-in session needs no RMM-audience token.
Reason: the staff sign-in does not keep an Entra access token for the PSA's API to exchange, and
the refresh token lets the PSA call the RMM later, from the background. Effects: each technician
consents once (see below); if Entra refuses the refresh token (`invalid_grant`,
`interaction_required`) the stored token is deleted and they connect again. This amends the
original criterion.

### Connecting (each technician, once)
- A staff user with `rmm:view` (admin, manager, tech; never billing or read-only, never an API key)
  opens `GET /api/v1/auth/rmm/connect?return_to=/some/page`. Microsoft asks for consent and returns
  to `/api/v1/auth/rmm/callback`, which goes back to `return_to` (only a local path; anything else
  becomes `/`), or to `/?rmm_connect=failed` if consent was refused or anything went wrong.
- The callback stores the token **only if the consenting Microsoft account is the signed-in user**
  (same Entra object id and the staff tenant). Otherwise nothing is stored and the audit log gets
  `rmm.connect_rejected`. A successful connect is audited as `rmm.connected` (never with token values).
- `GET /api/v1/auth/rmm/status` returns `{connected, configured, connect_url, ws_base}`. `ws_base` is
  the RMM WebSocket origin (`wss://host[:port]` from the integration's base URL, `ws://` for an
  `http` one), or null when no RMM is configured.
- The token is deleted on sign-out, deactivation, a change of the user's Entra identity, and a role
  change to billing or read-only. Then the technician connects again.

### Proxy error codes
RMM calls through the PSA proxy answer with these codes in the JSON body:

| Code | Status | Meaning |
|---|---|---|
| `rmm_forbidden` | 403 | The RMM refused the action for your RMM role (the RMM's answer is included). |
| `rmm_consent_required` | 409 | No usable RMM token (never connected, or Entra refused the stored one). Open `connect_url`. |
| `rmm_unavailable` | 502 | The RMM could not be reached or failed (5xx), or its answer was over 50 MiB. |
| `rmm_not_configured` | 409 | No enabled RMM integration (also returned by `/auth/rmm/connect`). |

### Writing RMM actions
Admins (`rmm:admin`) write catalog actions under RMM > Action catalog > Drafts. The RMM keeps the
drafts, checks them and assigns versions. The PSA stores nothing and never handles a signing key.

1. **New action**, or **New version** on a signed one. The blocks, groups and limits in the form come
   from the RMM (`GET catalog/blocks`). Do not put secrets in an action: parameter values and output
   are kept with each run, where every technician can read them.
2. **Submit for signing** freezes the action and its version.
3. **Download request**, then run the command shown (`rmm-sign review ...`) on your own computer with
   your hardware key. Setup and warnings: `docs/runbooks/action-signing.md` in the RMM repository.
4. **Publish** the signed file on the same page. The RMM checks the signature.

An action lists the platforms it runs on and the oldest agent it needs, both limited by what the RMM
allows for new actions. The RMM refuses to run it on any other device, and a bulk preview lists the
devices left out and why. The form asks for platforms only when the RMM offers them, so it also works
with an RMM older than that.

An action can say what it does: what it deletes, stops or resets. The run dialog shows that text, or
"No description". It is part of what you sign, so changing it takes a new version. The first version
of the print spooler action was signed without one, so the PSA has its own text for that version.

A submitted draft can be taken back or rejected with a reason; it must then be submitted and signed
again. All calls go through the PSA proxy and are audited as `rmm.proxy`, without bodies. An RMM
older than its draft API answers 404 on these pages; uploading a signed file still works.

**Script actions** (capability `script`) run any PowerShell text with the agent's full rights, so
running one also needs `rmm:shell_system`, as a full-access shell does. Managers don't hold it. For
someone without it, the PSA first looks the action up in the RMM catalog and refuses a script, an
unknown action, or any run while the catalog can't be read. One check (`rmm_runs.allowed_item`)
covers single runs, bulk previews, bulk runs and runs from a ticket. Nothing in the PSA starts an
action by itself.

The run dialog shows the full text of every script first (`GET catalog/{id}`, `rmm:shell_system`) and
can't run the action until it has loaded. Hidden characters are spelled out, such as `«U+202E»`. In
the form, script text is typed in the action itself and can't come from a parameter; its first line,
size and oldest agent come from the RMM's limits. A device with an older agent is refused with the
version it needs, and a bulk preview lists it as left out.

### Windows updates
RMM > Updates shows which Windows and app updates devices are missing, what is approved and when it
may be installed. The RMM keeps all of it; the PSA stores nothing.

- **Devices** (`GET patch-status`, `rmm:view`): counts per device. A device without a scan is shown as
  not scanned, never as up to date. The device page lists the updates and can ask for a new check.
- **Approvals** (`GET clients/{id}/updates`, `rmm:view`; `PUT clients/{id}/update-decisions`,
  `rmm:act`): approve, decline or defer for a whole client, up to 200 updates at once.
- **Schedules** (`clients/{id}/patch-policies`, read `rmm:view`, change `rmm:admin`): days, time,
  restarts and what is approved without a person. A site's schedule replaces the client's there.
  App updates have their own switch. It is off by default and unproven, because Microsoft does not
  support winget under the account the agent runs as.
- **History** (`GET clients/{id}/patch-runs`, `GET patch-runs/{id}`, `rmm:view`): what was installed on
  each device, and what failed.

A schedule installs nothing until an admin presses "Start installing on this schedule"
(`confirm_install`). That button appears once the RMM reports `install_ready`; until then the page says
that installing isn't available and why. Switching a schedule off ends the confirmation, and a site's
schedule needs its own. Actions in the RMM's `patch` group are left out of the run dialogs, because the
RMM only runs them from a schedule.

### Remote shell and hardware keys (Phase 31)
Technicians open a shell on a device from the PSA. Each shell is co-signed with the technician's
hardware key (WebAuthn) on the PSA page, so the RMM must trust the PSA as its console.

A shell with full access (SYSTEM on Windows, and every shell on other systems) needs
`rmm:shell_system`, which only admins and techs hold. Managers can open a Windows shell as the
signed-in user only. The PSA proxy enforces this. The RMM doesn't know PSA roles: it accepts either
account from anyone holding `RMM.Technician` or `RMM.Admin`.

What goes through the PSA proxy (all `rmm:act`, each call audited as `rmm.proxy`, never with
bodies or tokens): `POST agents/{id}/shell` (grant), `POST shell-sessions/{id}/open` (signed
open), `GET shell-sessions/{id}/recording` (asciicast, passed through as a download, 50 MiB cap),
`POST technicians/me/credentials/register/begin` and `.../finish` (key registration; only the
signed-in technician's own `me` path). The terminal itself connects from the browser straight to
the RMM at `ws_base` + the `ws_url` from the open step. The only RMM credential the browser ever
holds is that 60 s single-use `ws_ticket`; the RMM bearer token stays in the PSA.

**Live tools** (services, processes and registry of a Windows device) use the same key, grant and
socket with `"shell": "tools"`. They always run with full access, so they need `rmm:shell_system`.
They have no recording: the RMM's audit log keeps each change with the content before and after,
registry values included, so treat it as sensitive. They need an RMM and agent with this feature;
an older agent ends the session and the page shows its reason.

#### Owner setup (once)
1. **RMM manifest:** sign an RMM manifest whose `console_rp_id` is the PSA's host (the host of
   `PUBLIC_URL`, e.g. `psa.example.com`) and whose `console_origins` includes the PSA's public
   origin (e.g. `https://psa.example.com`). The RMM checks every key registration and shell
   signature against these.
2. **Re-register keys:** WebAuthn binds a key registration to its RP ID. Keys registered under the
   RMM's own console (another RP ID) cannot sign for the PSA; each technician registers their key
   again on the PSA's Hardware keys page.
3. **CSP:** set `RMM_WS_ORIGIN` in `.env` to the RMM's WebSocket origin, e.g.
   `wss://rmm.example.com:8443` (one origin, scheme included). docker-compose passes it to Caddy,
   which adds it to `connect-src`. Empty (the default) allows only `'self'` and the shell cannot
   connect.
4. **Browser reach and trust:** technician browsers must reach the RMM host and port directly and
   trust its TLS certificate (for a private CA, install the CA on technician machines; the
   `RMM_CA_FILE` setting only covers the PSA server's own calls).

## Webhook from the custom RMM
The RMM sends signed events to `POST /api/v1/rmm/webhooks/{integration id}`. They open and close
tickets and refresh open RMM pages (`GET /api/v1/rmm/events`, a Server-Sent Events stream for staff
with `rmm:view`). A page only updates live for RMM clients that are linked to a PSA client.

The webhook on the RMM needs these event types:

- `device.created`, `device.updated`, `device.online`, `device.offline`
- `action_run.queued`, `action_run.updated`, `action_run.finished`
- `patch_run.finished` (an RMM that installs updates)
- `ticket.requested`

With alerts turned on for the integration, `ticket.requested` and `patch_run.finished` open a ticket
for:

- **A device offline for 5 minutes.** It clears when the device is back.
- **A failed action** (failed or rolled back), one ticket per device and action. A repeat failure
  counts on the open ticket. At most 25 of these open per hour, so a bulk action that fails
  everywhere does not flood the queue. An action started from a ticket is reported on that ticket.
- **Updates that failed to install**, one ticket per device, also at most 25 per hour. It clears when a
  later window installs everything. Updates skipped because the window ended open no ticket.

The RMM cannot change the event types of an existing webhook. If yours was created earlier with
fewer types, delete it, create it again with all of the above, and save the **new secret** in the
RMM integration in the PSA. Until then, deliveries signed with the new secret are refused (401) and
the RMM retries them.

## Not in Phase 1
Vulnerabilities, compliance scores, scoring, PTA reports, tickets from findings, warranty-expiry emails, write-back to any vendor. See [VCISO_PLAN.md](VCISO_PLAN.md).

## Decisions taken when building (change them if wrong)
These were assumptions in the plan (section 8). Building went ahead on them being right:
1. The RMM and Hudu are single MSP-level accounts with clients inside. If Hudu is per-client instances, the mapping screen needs rework.
2. Hudu warranty lives in a named field on a layout (configured above). Hudu *Expiration* entries are **not** read yet.
3. Where a device is in both systems, the RMM wins for computers/servers and Hudu for network gear.
4. Read-only everywhere; no write-back.
5. Warranty data reaches clients only when published per client and flagged per contact.
6. Syncing every 6 hours.

See [API.md](API.md) for the `/api/v1` base path, versioning policy and the committed OpenAPI spec.
