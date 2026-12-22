# Phase 35: Shell and hardware keys on the profile — Review Summary

## Result: PASSED

**Cycles Used**: 2
**Reviewers**: testing-qa-verification-specialist, engineering-senior-developer
**Completed**: 2026-12-22

## Findings Summary
- Must-fix (blocker, critical, major) found: 1; fixed: 1; unresolved: 0
- Suggestions (minor, advisory): 1
- Deferred (confidence 50-79%): 3
- Hot spots (flagged by 2+ reviewers): `frontend/src/rmm/RecordingPlayer.tsx`

## Findings Detail
| ID | Severity | Location | Issue | Reviewers | Confidence | Status |
|----|----------|----------|-------|-----------|------------|--------|
| F-001 | major | `frontend/src/rmm/RecordingPlayer.tsx:59-67` | Every slider `onChange` calls `seek`, which queues a reset plus a replay of all output from 0 to that point, without waiting for the previous replay. Take a recording with a few MB of output, such as a long directory listing, and drag the slider. Each drag event adds up to the whole output to xterm's write queue. xterm's `WriteBuffer` throws `write data discarded` once more than 50,000,000 characters are pending, which is about 10-25 queued replays of 2-5 MB. | testing-qa-verification-specialist, engineering-senior-developer | 80% | fixed |
| F-002 | minor | `frontend/src/rmm/HardwareKeys.tsx:66` | `reg.isSuccess` is never reset. If a technician registers a key and then removes one, "Key registered." stays on screen after the removal. | engineering-senior-developer | 90% | deferred |

## Reviewer Verdicts
- Cycle 1, testing-qa-verification-specialist: **NEEDS WORK**
- Cycle 1, engineering-senior-developer: **PASS**
- Cycle 2, testing-qa-verification-specialist: **PASS**
- Cycle 2, engineering-senior-developer: **PASS**

## Suggestions (Not Required)
- F-002 `frontend/src/rmm/HardwareKeys.tsx`: `reg.isSuccess` is never reset. If a technician registers a key and then removes one, "Key registered." stays on screen after the removal. (fix: Call `reg.reset()` in `onConfirm` before `remove.mutate(k.cred_id)`.)

## Deferred (Medium Confidence)
- `frontend/src/rmm/ShellDialog.tsx` [minor, 65%]: "Open shell" is enabled as soon as `/auth/rmm/status` returns, even if the key list (a slower call through the proxy to the RMM) is still loading. A technician with two active keys who clicks in that window sends a grant without `credential_id_b64url`. The phase context says the RMM refuses such a grant.
- `backend/app/routers/rmm.py` [minor, 55%]: `CRED_ID` accepts at most 200 characters (150 bytes), but a WebAuthn credential id can be up to 1023 bytes (1364 characters). For a key with a longer id, registration and listing work, but DELETE gets the proxy's own 404. `HardwareKeys` treats every 404 as "already removed".
- `frontend/src/rmm/asciicast.ts` [minor, 65%]: merge: `fetchRecording` copies the error-to-`ApiError` block from `api()` in `frontend/src/api.ts`. `isRmmError` and `RmmErrorBanner` parse the message that block builds, so a change to the encoding in `api()` alone would make the player and the download stop showing the RMM banner, for example the connect link on `rmm_consent_required`.

## Fixes Applied
- cycle 1: engineering-frontend-developer on F-001 (done); checks 11/11 passed
- minor findings: engineering-frontend-developer on F-002, F-002 (done); engineering-backend-architect on F-003, F-005 (done); checks failed (1/11), changes undone

## Cycle Delta
- cycle 1: 1 must-fix, 1 suggestions, 3 deferred, 0 dropped (low confidence)
- cycle 2: 0 must-fix (resolved 1, new 0, unchanged 0), 0 suggestions, 0 deferred, 0 dropped (low confidence)

## Coverage
No coverage data found (looked for coverage/coverage-summary.json, coverage-summary.json, coverage/lcov.info, lcov.info, coverage.xml, coverage/cobertura-coverage.xml, coverage/coverage.xml, coverage.txt, coverage/coverage.txt). Advisory only: run the test suite with coverage to check review.coverage_thresholds.
