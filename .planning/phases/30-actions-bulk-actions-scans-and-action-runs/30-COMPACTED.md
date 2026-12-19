---
phase: 30-actions-bulk-actions-scans-and-action-runs
compacted: 2026-12-19
original_summaries: [30-01-SUMMARY.md, 30-02-SUMMARY.md, 30-03-SUMMARY.md]
requirements_satisfied: [REQ-21]
---

# Phase 30: Actions, bulk actions, scans and action runs — Compacted Summary

## Deliverables
- 30-01 Ticket-linked action runs, automation time and catalog access (Complete with Warnings): backend/alembic/versions/0050_ticket_rmm_runs.py, backend/app/integrations/custom_rmm.py, backend/app/models.py, backend/app/rmm_runs.py, backend/app/rmm_webhooks.py, backend/app/routers/rmm.py, backend/tests/conftest.py, backend/tests/test_rmm_proxy.py, backend/tests/test_rmm_runs.py, backend/tests/test_rmm_webhook_alerts.py, backend/tests/test_seed_and_migrations.py, docs/api/openapi.json
- 30-02 Device actions, action runs, scans and bulk actions (Complete): frontend/src/pages/rmm/RmmDevice.test.tsx, frontend/src/pages/rmm/RmmDevice.tsx, frontend/src/pages/rmm/RmmDevices.test.tsx, frontend/src/pages/rmm/RmmDevices.tsx, frontend/src/rmm/ActionDialog.test.tsx, frontend/src/rmm/ActionDialog.tsx, frontend/src/rmm/types.ts
- 30-03 Ticket RMM runs card and asset link (Complete with Warnings): frontend/src/api.ts, frontend/src/pages/OrgAssetsCard.tsx, frontend/src/pages/TicketDetail.tsx, frontend/src/pages/TicketRmmRunsCard.test.tsx, frontend/src/pages/TicketRmmRunsCard.tsx

## Decisions
- 30-01: Grants are SELECT, INSERT, UPDATE rather than the same as ticket_links (SELECT, INSERT, DELETE), because finalize has to update the row; runs are never deleted.
- 30-02: Param kinds follow custom-rmm ParamSpec (string, int, bool, enum), not the plan's text/number/boolean/choice. Fields: name, required, enum_values, max_len, min,
- 30-02: The select-all checkbox sits in a toolbar above the table, because DataTable headers are plain strings and I could not edit it. It selects the first client's ro
- 30-02: In bulk mode onDone fires on success but the dialog stays open to show the bulk id and count. The device list keeps a snapshot of the client and ids, so the res
- 30-03: The card needs rmm:view, as the GET list requires. The Run action button also needs rmm:act.
- 30-03: The card's status colors and labels copy the ones in RmmDevice.tsx.
- 30-03: The 409 "no RMM device" message is handled when the card's list call returns 409. The backend GET never does that, so it is only a fallback.

## Conventions and Open Questions
- 30-01 convention: For 30-03: POST /api/v1/tickets/{id}/rmm-runs takes {definition_content_id, params} and returns 201 TicketRmmRunOut {id, ticket_id, cmd_id, device_id, agent_id,
- 30-02 convention: ActionDialog props: `{mode:'device',agentId} | {mode:'bulk',clientId,deviceIds} | {mode:'ticket',ticketId}` plus `onDone(result)` and `onClose`. Ticket mode pos
- 30-02 convention: onDone receives the raw response: `{cmd_id}` for a device run, the run row for a ticket run.
- 30-02 convention: The catalog query key is ["rmm","catalog"] and the runs query key is ["rmm","runs",deviceId].
- 30-03 convention: The card's query key is ["ticket-rmm-runs", ticketId]. The asset query on the ticket page is ["asset", assetId].
- 30-03 convention: The ui-debug evidence is in /home/user/custom-psa-nolegion/.triad/ui/check30. The mock API script is in the scratchpad (mock.cjs), so it is not in the repo.
- 30-03 convention: This is for the SUMMARY: the browser check passed at both widths, and the open items are the ones above.

## Files Modified
| File | Change |
|------|--------|
| `backend/alembic/versions/0050_ticket_rmm_runs.py` | 30-01: Ticket-linked action runs, automation time and catalog access |
| `backend/app/integrations/custom_rmm.py` | 30-01: Ticket-linked action runs, automation time and catalog access |
| `backend/app/models.py` | 30-01: Ticket-linked action runs, automation time and catalog access |
| `backend/app/rmm_runs.py` | 30-01: Ticket-linked action runs, automation time and catalog access |
| `backend/app/rmm_webhooks.py` | 30-01: Ticket-linked action runs, automation time and catalog access |
| `backend/app/routers/rmm.py` | 30-01: Ticket-linked action runs, automation time and catalog access |
| `backend/tests/conftest.py` | 30-01: Ticket-linked action runs, automation time and catalog access |
| `backend/tests/test_rmm_proxy.py` | 30-01: Ticket-linked action runs, automation time and catalog access |
| `backend/tests/test_rmm_runs.py` | 30-01: Ticket-linked action runs, automation time and catalog access |
| `backend/tests/test_rmm_webhook_alerts.py` | 30-01: Ticket-linked action runs, automation time and catalog access |
| `backend/tests/test_seed_and_migrations.py` | 30-01: Ticket-linked action runs, automation time and catalog access |
| `docs/api/openapi.json` | 30-01: Ticket-linked action runs, automation time and catalog access |
| `frontend/src/pages/rmm/RmmDevice.test.tsx` | 30-02: Device actions, action runs, scans and bulk actions |
| `frontend/src/pages/rmm/RmmDevice.tsx` | 30-02: Device actions, action runs, scans and bulk actions |
| `frontend/src/pages/rmm/RmmDevices.test.tsx` | 30-02: Device actions, action runs, scans and bulk actions |
| `frontend/src/pages/rmm/RmmDevices.tsx` | 30-02: Device actions, action runs, scans and bulk actions |
| `frontend/src/rmm/ActionDialog.test.tsx` | 30-02: Device actions, action runs, scans and bulk actions |
| `frontend/src/rmm/ActionDialog.tsx` | 30-02: Device actions, action runs, scans and bulk actions |
| `frontend/src/rmm/types.ts` | 30-02: Device actions, action runs, scans and bulk actions |
| `frontend/src/api.ts` | 30-03: Ticket RMM runs card and asset link |
| `frontend/src/pages/OrgAssetsCard.tsx` | 30-03: Ticket RMM runs card and asset link |
| `frontend/src/pages/TicketDetail.tsx` | 30-03: Ticket RMM runs card and asset link |
| `frontend/src/pages/TicketRmmRunsCard.test.tsx` | 30-03: Ticket RMM runs card and asset link |
| `frontend/src/pages/TicketRmmRunsCard.tsx` | 30-03: Ticket RMM runs card and asset link |

## Verification
- 30-01 (REQ-21): 5/5 verification commands passed
- 30-02 (REQ-21): 4/4 verification commands passed
- 30-03 (REQ-21): 4/4 verification commands passed

## Agents
- 30-01: engineering-backend-architect
- 30-02: engineering-frontend-developer
- 30-03: engineering-frontend-developer
