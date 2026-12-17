# Plan 24-05 Summary: Portal tickets and ticket detail

## Result
**Status**: Complete
**Wave**: 3
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-17

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 10 | 2.75 | 12.75 | mandatory |
| engineering-senior-developer | — | 15 | 1.81 | 16.81 | heuristic |
| testing-qa-verification-specialist | — | 11 | 1.85 | 12.85 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Tickets list (done)
- [x] Task 2: Ticket detail (done)
- [x] Task 3: Tests (done)

## Files Modified
- `frontend/src/PortalTickets.test.tsx`
- `frontend/src/portal/PortalAttachments.tsx`

## Verification Results
2/2 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 0 | PASS |
| `cd frontend && npx vitest run src/PortalTickets.test.tsx` | 0 | PASS |

## Key Decisions
- The status map uses the stored status key, not `status_name`: new is New (neutral), open is In progress (info), waiting_on_customer is Waiting for you (warning), resolved is Resolved (success), closed is Closed (neutral). An unmapped status falls back to `status_name`.
- The staff display name is shortened to its first word, per the agreed doc (staff full names never shown).
- The reply textarea has no `required` attribute, so the form can show our own message instead of the browser's.
- The attach control uploads as soon as a file is picked, as before, rather than holding it until Send.

## Issues Encountered
- `Portal.test.tsx` line 61 expects "30 days overdue" on the invoices page, which is plan 24-06's file area. I did not touch it.

## Escalations
(none)

## Handoff Context
- **Key outputs**: frontend/src/PortalTickets.test.tsx; frontend/src/portal/PortalAttachments.tsx
- **Decisions made**: The status map uses the stored status key, not `status_name`: new is New (neutral), open is In progress (info), waiting_on_customer is Waiting for you (warning), resolved is Resolved (success), closed is Closed (neutral). An unmapped status falls back to `status_name`.; The staff display name is shortened to its first word, per the agreed doc (staff full names never shown).; The reply textarea has no `required` attribute, so the form can show our own message instead of the browser's.; The attach control uploads as soon as a file is picked, as before, rather than holding it until Send.
- **Open questions**: (none)
- **Conventions established**: `clientStatus` and `isDone` live in `TicketsPage.tsx`, and `TicketPage` imports them.; `PortalAttachments` now exports only `AttachControl` and `AttachmentList`, and no other file imports it.

## Requirements Covered
(none)

## Token Usage
12 requests, 639336 input tokens (575740 cached), 14489 output tokens, $0.4190
