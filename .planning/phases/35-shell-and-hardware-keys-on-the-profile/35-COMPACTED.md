---
phase: 35-shell-and-hardware-keys-on-the-profile
compacted: 2026-12-22
original_summaries: [35-01-SUMMARY.md, 35-02-SUMMARY.md]
requirements_satisfied: [REQ-25]
---

# Phase 35: Shell and hardware keys on the profile — Compacted Summary

## Deliverables
- 35-01 Hardware keys on the profile (Complete): backend/app/routers/rmm.py, backend/tests/test_rmm_proxy.py, frontend/src/App.tsx, frontend/src/Navigation.test.tsx, frontend/src/nav/navConfig.ts, frontend/src/pages/Profile.test.tsx, frontend/src/pages/Profile.tsx, frontend/src/pages/rmm/RmmKeys.test.tsx, frontend/src/pages/rmm/RmmKeys.tsx, frontend/src/rmm/HardwareKeys.test.tsx, frontend/src/rmm/HardwareKeys.tsx, frontend/src/rmm/ShellDialog.test.tsx, frontend/src/rmm/ShellDialog.tsx, frontend/src/rmm/keys.ts
- 35-02 Refusal reasons, SYSTEM or user shells and the recording player (Complete): frontend/src/pages/rmm/RmmDevice.test.tsx, frontend/src/pages/rmm/RmmDevice.tsx, frontend/src/rmm/RecordingPlayer.test.tsx, frontend/src/rmm/RecordingPlayer.tsx, frontend/src/rmm/RmmShell.test.tsx, frontend/src/rmm/RmmShell.tsx, frontend/src/rmm/ShellDialog.test.tsx, frontend/src/rmm/ShellDialog.tsx, frontend/src/rmm/asciicast.test.ts, frontend/src/rmm/asciicast.ts, frontend/src/rmm/types.ts

## Decisions
- 35-01: Credential ids have their own pattern, so other `{id}` segments stay limited to 64 characters. The early path check now accepts either pattern.
- 35-02: The player is not lazy-loaded, because the shell component is not.
- 35-02: The player's Download saves the copy it already loaded, so there is no second audited fetch. It still works when the file cannot be parsed.
- 35-02: A damaged line anywhere but the last shows an error. Terminal sizes above 1000 are refused.

## Conventions and Open Questions
- 35-01 convention: The key list uses query key `["rmm","my-keys"]` and returns active keys only. The section anchor is `#hardware-keys`.
- 35-02 convention: `useDialog(ref, close, initialSelector)`, exported from ShellDialog.tsx, gives a dialog its focus and Escape handling.
- 35-02 convention: The player's query key is `["recording", sessionId]`, outside `["rmm"]`.

## Files Modified
| File | Change |
|------|--------|
| `backend/app/routers/rmm.py` | 35-01: Hardware keys on the profile |
| `backend/tests/test_rmm_proxy.py` | 35-01: Hardware keys on the profile |
| `frontend/src/App.tsx` | 35-01: Hardware keys on the profile |
| `frontend/src/Navigation.test.tsx` | 35-01: Hardware keys on the profile |
| `frontend/src/nav/navConfig.ts` | 35-01: Hardware keys on the profile |
| `frontend/src/pages/Profile.test.tsx` | 35-01: Hardware keys on the profile |
| `frontend/src/pages/Profile.tsx` | 35-01: Hardware keys on the profile |
| `frontend/src/pages/rmm/RmmKeys.test.tsx` | 35-01: Hardware keys on the profile |
| `frontend/src/pages/rmm/RmmKeys.tsx` | 35-01: Hardware keys on the profile |
| `frontend/src/rmm/HardwareKeys.test.tsx` | 35-01: Hardware keys on the profile |
| `frontend/src/rmm/HardwareKeys.tsx` | 35-01: Hardware keys on the profile |
| `frontend/src/rmm/ShellDialog.test.tsx` | 35-01: Hardware keys on the profile |
| `frontend/src/rmm/ShellDialog.tsx` | 35-01: Hardware keys on the profile |
| `frontend/src/rmm/keys.ts` | 35-01: Hardware keys on the profile |
| `frontend/src/pages/rmm/RmmDevice.test.tsx` | 35-02: Refusal reasons, SYSTEM or user shells and the recording player |
| `frontend/src/pages/rmm/RmmDevice.tsx` | 35-02: Refusal reasons, SYSTEM or user shells and the recording player |
| `frontend/src/rmm/RecordingPlayer.test.tsx` | 35-02: Refusal reasons, SYSTEM or user shells and the recording player |
| `frontend/src/rmm/RecordingPlayer.tsx` | 35-02: Refusal reasons, SYSTEM or user shells and the recording player |
| `frontend/src/rmm/RmmShell.test.tsx` | 35-02: Refusal reasons, SYSTEM or user shells and the recording player |
| `frontend/src/rmm/RmmShell.tsx` | 35-02: Refusal reasons, SYSTEM or user shells and the recording player |
| `frontend/src/rmm/ShellDialog.test.tsx` | 35-02: Refusal reasons, SYSTEM or user shells and the recording player |
| `frontend/src/rmm/ShellDialog.tsx` | 35-02: Refusal reasons, SYSTEM or user shells and the recording player |
| `frontend/src/rmm/asciicast.test.ts` | 35-02: Refusal reasons, SYSTEM or user shells and the recording player |
| `frontend/src/rmm/asciicast.ts` | 35-02: Refusal reasons, SYSTEM or user shells and the recording player |
| `frontend/src/rmm/types.ts` | 35-02: Refusal reasons, SYSTEM or user shells and the recording player |

## Verification
- 35-01 (REQ-25): 8/8 verification commands passed
- 35-02 (REQ-25): 5/5 verification commands passed

## Agents
- 35-01: engineering-frontend-developer
- 35-02: engineering-frontend-developer

## Also Covered
- frontend/e2e/ui-review-groups.ts
