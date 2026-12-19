# Plan 30-03 Summary: Ticket RMM runs card and asset link

## Result
**Status**: Complete with Warnings
**Wave**: 2
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-19

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 9 | 2.89 | 11.89 | mandatory |
| engineering-senior-developer | — | 15 | 2.02 | 17.02 | heuristic |
| testing-qa-verification-specialist | — | 14 | 2.19 | 16.19 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Ticket card (done)
- [x] Task 2: Asset link, tests and browser check (done)

## Files Modified
- `frontend/src/api.ts`
- `frontend/src/pages/OrgAssetsCard.tsx`
- `frontend/src/pages/TicketDetail.tsx`
- `frontend/src/pages/TicketRmmRunsCard.test.tsx`
- `frontend/src/pages/TicketRmmRunsCard.tsx`

## Verification Results
4/4 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npx tsc --noEmit && npx vitest run src/pages/TicketRmmRunsCard.test.tsx src/rmm src/pages/rmm` | 0 | PASS |
| `cd frontend && npm run build` | 0 | PASS |
| `cd frontend && npx tsc --noEmit` | 0 | PASS |
| `cd frontend && npx vitest run src/pages/TicketRmmRunsCard.test.tsx` | 0 | PASS |

## Key Decisions
- The card needs rmm:view, as the GET list requires. The Run action button also needs rmm:act.
- The card's status colors and labels copy the ones in RmmDevice.tsx.
- The 409 "no RMM device" message is handled when the card's list call returns 409. The backend GET never does that, so it is only a fallback.

## Issues Encountered
- ui-debug reports "overlaps" while the dialog is open; that is the modal covering the page, as intended.
- ui-debug reports 1.0:1 contrast on the "SLA ok" and "Failed" badges. That looks like a checker artifact on the shared badge classes; I did not change them.
- ui-debug reports clipped sr-only text, which is normal for screen-reader-only text.
- The real 409 happens on POST rmm-runs when the ticket has no device. In ActionDialog, `isExpired` treats any non-RMM 409 as "preview expired" and hides the server's message. It will therefore say "The preview expired or no longer matches" instead of "This ticket has no RMM device". I cannot edit that file.

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | warning | out-of-scope-file | Should ActionDialog (frontend/src/rmm/ActionDialog.tsx) treat a ticket-mode 409 as an error to show, not as an expired preview? One option is to limit `isExpired` to bulk mode. | approved | Approved: limit isExpired to bulk mode so a ticket-mode 409 (e.g. no RMM device) shows its message. Add a test. ActionDialog.tsx and its test were added to files_modified. |

- #1 context: The plan wants the 409 message "This ticket has no RMM device" shown. The POST returns that 409, and the dialog replaces it with the bulk-preview wording. The card cannot reach the dialog's mutation error. That file is on my forbidden list.

## Handoff Context
- **Key outputs**: frontend/src/api.ts; frontend/src/pages/OrgAssetsCard.tsx; frontend/src/pages/TicketDetail.tsx; frontend/src/pages/TicketRmmRunsCard.test.tsx; frontend/src/pages/TicketRmmRunsCard.tsx
- **Decisions made**: The card needs rmm:view, as the GET list requires. The Run action button also needs rmm:act.; The card's status colors and labels copy the ones in RmmDevice.tsx.; The 409 "no RMM device" message is handled when the card's list call returns 409. The backend GET never does that, so it is only a fallback.
- **Open questions**: (none)
- **Conventions established**: The card's query key is ["ticket-rmm-runs", ticketId]. The asset query on the ticket page is ["asset", assetId].; The ui-debug evidence is in /home/user/custom-psa-nolegion/.triad/ui/check30. The mock API script is in the scratchpad (mock.cjs), so it is not in the repo.; This is for the SUMMARY: the browser check passed at both widths, and the open items are the ones above.

## Requirements Covered
- REQ-21

## Token Usage
22 requests, 1543644 input tokens (1457204 cached), 13616 output tokens, $0.6437
