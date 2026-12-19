# Phase 32: RMM admin pages -- Context

## Phase Goal
RMM admins manage webhooks and the action catalog from the PSA.

## Requirements Covered
- REQ-23: webhook subscriptions listed, created, deleted, secrets rotated; dead letters viewed and replayed
- REQ-23: action catalog viewed and updated (signed definition upload)
- REQ-23: only PSA rmm:admin users see the pages; the RMM Admin role is the final check (RMM 403 shows as rmm_forbidden)

## What Already Exists (from prior phases)
- Phase 28 proxy backend/app/routers/rmm.py: ROUTES allowlist already has GET/POST webhooks, DELETE webhooks/{id}, GET webhooks/{id}/dead-letters, POST webhooks/{id}/rotate, POST webhooks/deliveries/{id}/replay, PUT catalog (all rmm:admin) and GET catalog (rmm:act)
- _read_body accepts application/json only (415 otherwise); CustomRmmClient.request_as_user sets Content-Type application/json
- Frontend: frontend/src/rmm/api.ts (rmmGet, rmmPost over api()), types.ts (CatalogItem used by ActionDialog), RmmErrorBanner, isRmmError; pages under frontend/src/pages/rmm; nav entries in frontend/src/nav/navConfig.ts with permission strings
- RMM shapes (custom-rmm crates/rmm-api/src/webhooks.rs): CreateWebhookRequest {url, event_types[], client_ids?}; CreateWebhookResponse {id,url,event_types,client_ids,secret}; RotateWebhookResponse {secret}; WebhookItem {id,url,event_types,client_ids,status,created_at,created_by,updated_at,has_prev_secret,prev_expires_at}; dead letters GET ?before&limit -> {items:[{delivery_id,event_id,event_type,resource_type,resource_id,attempts,last_status,last_error,created_at}], next_before}; replay POST deliveries/{delivery_id}/replay. Event types: device.created, device.updated, device.offline, action_run.queued, action_run.finished, enrollment_token.used, client.offboarded, ticket.requested
- RMM PUT /api/v1/catalog takes application/octet-stream (a catalog-signed envelope) and returns CatalogEntry {content_id,id,version,capability,new} with 201 new / 200 already stored / 422 invalid

## Key Design Decisions
- Both checks, as the design recommends: PSA rmm:admin gates nav, routes and proxy; the RMM Admin role is enforced by the RMM and shown through RmmErrorBanner
- The proxy accepts application/octet-stream only for PUT catalog; every other route stays JSON-only; same MAX_BODY cap
- Webhook create form has no client scope picker (all linked clients); assumed, lean
- Secrets from create and rotate are shown once, never stored in the PSA
- Routes /rmm/admin/webhooks and /rmm/admin/catalog, nav section rmm, permission rmm:admin

## Plan Structure
- **Plan 32-01 (Wave 1)**: Binary catalog upload through the proxy, and admin API helpers -- Let PUT catalog carry a signed binary envelope through the PSA proxy, and add the frontend helpers and types the admin pages need.
- **Plan 32-02 (Wave 2)**: Webhook and catalog admin pages -- Add the RMM Webhooks and Catalog admin pages for rmm:admin users.
