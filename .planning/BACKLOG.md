# Backlog

Items for a future milestone. Planning reads this when a new milestone is defined.

## FR-1: Real-time RMM pages (PSA side)

**Scheduled:** milestone 8, phase 34.

**Requested:** 2026-12-20 by the owner. Cross-repo: the RMM side is FR-1 in the RMM's `.planning/BACKLOG.md`, built first (it is the event source).

**Problem:** The RMM devices list and device page load once and never refresh, so status (online/offline), last seen, new devices and action-run progress are stale until a reload. The owner wants updates on these pages in real time.

**Decision (long-term direction):** one live channel, push not polling, reusable by later pages (alerts, tickets, shell session state).
1. Receive the RMM's change webhooks (existing signed webhook receiver) and fan them out to open browser tabs over Server-Sent Events (one stream per tab, through Caddy, same permission and client scoping as the RMM proxy routes).
2. Pages update their cached data in place from events; after a dropped stream they refetch once.
3. Fallback: refetch on tab focus.

**Acceptance (draft):**
- With the RMM side done, a device going offline or online shows on the devices list and device page within about 10 s without a reload.
- Action-run status on the device page updates live.
- A user only receives events for clients they may see; API keys and roles without `rmm:view` get none.
- The stream survives proxy idle timeouts (heartbeat) and reconnects.

## FR-2: Duplicate RMM devices (PSA side)

**Scheduled:** milestone 8, phase 36.

**Requested:** 2026-12-20 by the owner. The RMM side is FR-2 in the RMM's `.planning/BACKLOG.md`.

**Problem:** A re-enrolled machine shows twice on the RMM devices list. The owner wants duplicates merged or removed.

**Acceptance (draft):** the device page offers merging a held duplicate into the original, or removing a stale one, behind `rmm:admin`. Afterwards the list and the assets show one entry.

## FR-3: In-app shell recording playback

**Scheduled:** milestone 8, phase 35.

**Requested:** 2026-12-20 by the owner.

**Problem:** The device page only downloads a recording as a `.cast` (asciicast) file. Opened in a browser, it's raw JSON with escape codes, which isn't readable.

**Acceptance (draft):**
- A Play button on each recorded session opens a terminal player in the PSA, using the existing xterm.js setup or an asciicast player, with play, pause, seek and speed controls.
- The recording is fetched through the existing proxy route.
- Download stays available.

## FR-4: Live Windows management pages

**Requested:** 2026-12-20 by the owner. RMM side: FR-3 in the RMM's `.planning/BACKLOG.md`.

**Want:** Services, Processes and Registry tabs on the RMM device page, driven live through the RMM. Gated by `rmm:act` plus a hardware-key prompt like the shell; every change shows in the device history.

## FR-5: Action builder

**Requested:** 2026-12-20 by the owner. RMM side: FR-4.

**Want:** build a catalog action in the PSA (script editor, parameters, platform, rollback), then submit it for signing and publishing, instead of uploading a pre-built file. This depends on the RMM's signing design.

## FR-6: Patching pages

**Requested:** 2026-12-20 by the owner. RMM side: FR-6.

**Want:**
- Patch status per device and per client, covering OS updates and winget apps.
- Approve or defer updates, and set policies and maintenance windows per client or site.
- A compliance report.
- Tickets opened from patch failures.

Shell as SYSTEM (RMM FR-5) only needs a shell-type choice in the Open shell dialog.

## Smaller items

- **Scheduled: milestone 8, phase 33.** **Remove the deprecated NinjaOne integration:** deprecated 2026-12-20; the UI no longer offers it. Removal covers the adapter (`backend/app/integrations/ninjaone.py`), the registry kinds, alert polling, URL checks, the `ninjaone_devices` billing field, the `IntegrationKind` literal, the seed data and the tests that use it as a fake vendor (`tests/vendorfakes.py`). Existing `ninjaone` rows need a migration or a cleanup step. Plan it as a phase.

- **Fixed 2026-12-21 (PR #44):** issues #39, #41, #42, #43.

- **Scheduled: milestone 8, phase 33.** **Existing sites are not pushed when a client is linked:** in `backend/app/rmm_push.py`, when a client job first sets `org.rmm_client_id`, only technicians are re-queued. The client's existing sites wait for the 24 h reconcile. Queue the org's sites at that point too. Found 2026-12-20 (worked around by clearing `rmm_reconciled_at`).
- **Scheduled: milestone 8, phase 35 (partly fixed in PR #44).** **Shell shows Connected after an agent rejection (issue #40):** surface the rejection reason (e.g. `unknown_tech`); may need the RMM relay to forward it. For the next coding session.
