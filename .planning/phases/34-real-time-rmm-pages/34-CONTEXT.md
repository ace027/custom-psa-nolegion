# Phase 34: Real-time RMM pages -- Context

## Phase Goal
RMM device pages update live without a reload.

## Requirements Covered
- REQ-24

## What Already Exists (from prior phases)
- The signed webhook receiver (backend/app/rmm_webhooks.py receive/handle_event, routers/rmm_webhooks.py) verifies, dedupes and handles ticket.requested and action_run.finished, and ignores the rest.
- RMM phase 16 emits device.created, device.updated, device.online, device.offline, action_run.queued, action_run.updated and action_run.finished; the body is {id,type,seq,occurred_at,data:{id,url,client_id}}.
- The RMM proxy reads devices and runs with the technician's own token. Pages use TanStack Query keys starting with rmm.
- Azure runs up to 3 API replicas; compose runs one uvicorn process behind Caddy, which has encode gzip.

## Key Design Decisions
- The stream carries ids only ({type, kind, id}), never device data; the page refetches through the existing scoped proxy. So the stream cannot leak data the RMM would refuse. This replaces the backlog's 'update cached data in place' (assumed, on the board's advice).
- Fan-out uses Postgres LISTEN/NOTIFY, sent in the receiver's transaction, so it works across API replicas with no new dependency.
- Events are mapped to a PSA organization and filtered with Scope; an event for an unlinked client is dropped.
- No database session is held per stream; the session and permission are re-checked every 30 s.
- Last seen refreshes with presence and change events and on tab focus, not with every agent heartbeat, because the RMM emits no event per heartbeat (assumed).
- The existing 5 s run polling stays as a fallback.
- A webhook created on the RMM before this phase must be recreated with the new event types: the RMM has no route to edit one. Documented.
- Architecture proposals and spec: skipped (auto default).

## Plan Structure
- **Plan 34-01 (Wave 1)**: Event stream backend: fan-out, scoped SSE endpoint and proxy config -- Publish RMM device and action-run changes from the webhook receiver to open tabs through GET /api/v1/rmm/events, scoped, authenticated and safe behind Caddy.
- **Plan 34-02 (Wave 1)**: Live updates on the devices list and device page -- Open the event stream on the RMM devices list and device page and refetch the affected queries, with recovery after a dropped stream.
