# Plan 31-03 Summary: Shell dialog, xterm terminal and recordings on the device page

## Result
**Status**: Complete with Warnings
**Wave**: 2
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-19

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 11 | 2.88 | 13.879999999999999 | mandatory |
| engineering-senior-developer | — | 15 | 2.04 | 17.04 | heuristic |
| testing-qa-verification-specialist | — | 14 | 2.2 | 16.2 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Dependencies and terminal (done)
- [x] Task 2: Shell dialog and device page (done)
- [x] Task 3: Tests and browser check (done)

## Files Modified
- `frontend/package-lock.json`
- `frontend/package.json`
- `frontend/src/pages/rmm/RmmDevice.test.tsx`
- `frontend/src/pages/rmm/RmmDevice.tsx`
- `frontend/src/rmm/RmmShell.test.tsx`
- `frontend/src/rmm/RmmShell.tsx`
- `frontend/src/rmm/ShellDialog.test.tsx`
- `frontend/src/rmm/ShellDialog.tsx`
- `frontend/src/rmm/types.ts`

## Verification Results
4/4 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npx tsc --noEmit && npx vitest run src/rmm src/pages/rmm` | 0 | PASS |
| `cd frontend && npm run build` | 0 | PASS |
| `cd frontend && npx tsc --noEmit` | 0 | PASS |
| `cd frontend && npx vitest run src/rmm src/pages/rmm` | 0 | PASS |

## Key Decisions
- Socket frames follow relay.rs: binary frames carry terminal bytes both ways; text frames are JSON, `{"type":"resize","cols","rows"}` from the browser and `{"type":"exit"|"closed"}` from the RMM. A resize is sent on open and whenever the fit addon resizes the terminal.

## Issues Encountered
- The plan says a missing key comes back as RMM 409, but custom-rmm shell.rs issue_grant returns 403 for that (and for an agent outside the technician's clients); 409 means the agent is not active. I followed the RMM source (see escalation).

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | info | plan-vs-source | The no-registered-key case is mapped to the grant 403 (rmm_forbidden) and to an empty allow_credentials, not to RMM 409. A grant 409 shows "The agent is not active". | approved | Auto-run default: follows the RMM source behaviour (no key gives a grant 403 and an empty allow_credentials). |
| 2 | warning | scope | frontend/src/rmm/RmmShell.test.tsx (tests) is outside the directory mappings for tests (backend/tests); suggested location: backend/tests/RmmShell.test.tsx | rejected | Vitest frontend tests live beside their components in frontend/src; backend/tests is for pytest only. |
| 3 | warning | scope | frontend/src/rmm/ShellDialog.test.tsx (tests) is outside the directory mappings for tests (backend/tests); suggested location: backend/tests/ShellDialog.test.tsx | rejected | Vitest frontend tests live beside their components in frontend/src; backend/tests is for pytest only. |

- #1 context: custom-rmm crates/rmm-api/src/shell.rs issue_grant returns Forbidden when the technician has no credentials and Conflict("agent is not active") for 409. The PSA proxy turns RMM 403 into 403 rmm_forbidden. Showing the "register a key" link on a 409 would mislead technicians. The owner may want to confirm this mapping.

## Handoff Context
- **Key outputs**: frontend/package-lock.json; frontend/package.json; frontend/src/pages/rmm/RmmDevice.test.tsx; frontend/src/pages/rmm/RmmDevice.tsx; frontend/src/rmm/RmmShell.test.tsx; frontend/src/rmm/RmmShell.tsx; frontend/src/rmm/ShellDialog.test.tsx; frontend/src/rmm/ShellDialog.tsx; frontend/src/rmm/types.ts
- **Decisions made**: Socket frames follow relay.rs: binary frames carry terminal bytes both ways; text frames are JSON, `{"type":"resize","cols","rows"}` from the browser and `{"type":"exit"|"closed"}` from the RMM. A resize is sent on open and whenever the fit addon resizes the terminal.
- **Open questions**: (none)
- **Conventions established**: RmmShell({wsBase, wsUrl, sessionId, onClose}) and ShellDialog({agentId, osFamily, onOpened, onClose}) are exported as defaults; rmmStatusQuery is exported from ShellDialog.tsx.

## Requirements Covered
- REQ-22

## Token Usage
35 requests, 2914877 input tokens (2790296 cached), 32584 output tokens, $1.8326
