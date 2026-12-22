# Phase 36: Duplicate RMM devices -- Context

## Phase Goal
Duplicate devices from re-enrollment can be merged or removed from the PSA.

## Requirements Covered
- REQ-26

## What Already Exists (from prior phases)
- RMM phase 18: POST /api/v1/devices/{id}/merge -> 200 {device_id: <original>}; POST /api/v1/devices/{id}/archive -> 204; both RMM.Admin, 404 unknown, 409 with a plain message, 503 when done but the old agent was not notified (repeat is safe). Devices carry possible_clone_of and merged_into; statuses merged and archived are hidden from the plain list and available with ?status=.
- Asset sync (backend/app/asset_sync.py) retires assets through _gone; phase 34 refreshes open RMM pages on device events.

## Key Design Decisions
- Merge and Remove need rmm:admin, matching the RMM's own rule.
- The duplicate's PSA asset is retired, not deleted, so its tickets and history stay (assumed).
- A successful merge or remove requests an asset sync, so assets settle within a worker cycle.
- Remove is the RMM's archive; the machine can come back only by enrolling again.
- Architecture proposals and spec: skipped (auto default).

## Plan Structure
- **Plan 36-01 (Wave 1)**: Proxy routes and one asset per machine -- Allow merge and archive through the proxy for RMM admins and make the asset sync end with one current asset per physical machine.
- **Plan 36-02 (Wave 1)**: Merge and Remove on the device page -- Offer Merge into the original on a held duplicate and Remove on a stale device, with confirms, and show clearly what a merged or removed device is.
