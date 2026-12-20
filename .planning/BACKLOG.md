# Backlog

Items for a future milestone. Planning reads this when a new milestone is defined.

## FR-1: Real-time RMM pages (PSA side)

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

## Smaller items

- **Existing sites are not pushed when a client is linked:** in `backend/app/rmm_push.py`, when a client job first sets `org.rmm_client_id`, only technicians are re-queued. The client's existing sites wait for the 24 h reconcile. Queue the org's sites at that point too. Found 2026-12-20 (worked around by clearing `rmm_reconciled_at`).
- **Shell starts at 80x24 (issue #39):** the first resize is sent before the agent listens; re-send the size on the first output frame in `RmmShell.tsx`. For the next coding session.
- **Shell shows Connected after an agent rejection (issue #40):** surface the rejection reason (e.g. `unknown_tech`); may need the RMM relay to forward it. For the next coding session.
