---
phase: 32-rmm-admin-pages
compacted: 2026-12-19
original_summaries: [32-01-SUMMARY.md, 32-02-SUMMARY.md]
requirements_satisfied: [REQ-23]
---

# Phase 32: RMM admin pages — Compacted Summary

## Deliverables
- 32-01 Binary catalog upload through the proxy, and admin API helpers (Complete): backend/app/integrations/custom_rmm.py, backend/app/routers/rmm.py, backend/tests/test_rmm_proxy.py, frontend/src/rmm/api.ts, frontend/src/rmm/types.ts
- 32-02 Webhook and catalog admin pages (Complete): frontend/src/App.tsx, frontend/src/Navigation.test.tsx, frontend/src/nav/navConfig.ts, frontend/src/pages/rmm/RmmCatalog.test.tsx, frontend/src/pages/rmm/RmmCatalog.tsx, frontend/src/pages/rmm/RmmWebhooks.test.tsx, frontend/src/pages/rmm/RmmWebhooks.tsx

## Decisions
- 32-01: Empty-body and 413 rules are unchanged. The media type is matched with parameters stripped, so `application/octet-stream; charset=x` is accepted.
- 32-01: `rmm_runs.py` keeps calling `request_as_user` without `content_type`, so it uses the JSON default.
- 32-01: `RmmWebhook.client_ids` is typed `string[] | null` and `RmmDeadLetter.last_status` is `number | null`. Plan 32-02 should confirm both against the RMM.
- 32-02: I used lazy imports for the two routes, as the plan says. The existing RMM routes are eager imports.
- 32-02: The delete "confirm dialog" is the existing ConfirmInline component.
- 32-02: GET `webhooks` is assumed to return a plain array, like `catalog`. The secret is kept in `useState` and never enters query data.

## Conventions and Open Questions
- 32-01 convention: Plan 32-02 should upload the catalog with `rmmPutBytes<RmmCatalogEntry>("catalog", file)`.
- 32-01 convention: The webhook and dead-letter pages call `rmmGet`, `rmmPost` and `rmmDelete` with paths relative to `/rmm/proxy/`.
- 32-02 convention: The nav ids `rmm-webhooks` and `rmm-catalog` are now stored in users' bookmarks, so they must not be renamed.
- 32-02 convention: The pages use `RmmErrorBanner` plus `ErrorMsg` for non-RMM errors, such as a 422 detail or an already-replayed delivery.

## Files Modified
| File | Change |
|------|--------|
| `backend/app/integrations/custom_rmm.py` | 32-01: Binary catalog upload through the proxy, and admin API helpers |
| `backend/app/routers/rmm.py` | 32-01: Binary catalog upload through the proxy, and admin API helpers |
| `backend/tests/test_rmm_proxy.py` | 32-01: Binary catalog upload through the proxy, and admin API helpers |
| `frontend/src/rmm/api.ts` | 32-01: Binary catalog upload through the proxy, and admin API helpers |
| `frontend/src/rmm/types.ts` | 32-01: Binary catalog upload through the proxy, and admin API helpers |
| `frontend/src/App.tsx` | 32-02: Webhook and catalog admin pages |
| `frontend/src/Navigation.test.tsx` | 32-02: Webhook and catalog admin pages |
| `frontend/src/nav/navConfig.ts` | 32-02: Webhook and catalog admin pages |
| `frontend/src/pages/rmm/RmmCatalog.test.tsx` | 32-02: Webhook and catalog admin pages |
| `frontend/src/pages/rmm/RmmCatalog.tsx` | 32-02: Webhook and catalog admin pages |
| `frontend/src/pages/rmm/RmmWebhooks.test.tsx` | 32-02: Webhook and catalog admin pages |
| `frontend/src/pages/rmm/RmmWebhooks.tsx` | 32-02: Webhook and catalog admin pages |

## Verification
- 32-01 (REQ-23): 4/4 verification commands passed
- 32-02 (REQ-23): 6/6 verification commands passed

## Agents
- 32-01: engineering-backend-architect
- 32-02: engineering-frontend-developer

## Also Covered
- .triad/ui/mock32.cjs
- .triad/ui/steps32.json
