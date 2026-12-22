# Phase 36: Duplicate RMM devices — Review Summary

## Result: PASSED

**Cycles Used**: 2
**Reviewers**: testing-qa-verification-specialist, engineering-senior-developer
**Completed**: 2026-12-22

## Findings Summary
- Must-fix (blocker, critical, major) found: 1; fixed: 1; unresolved: 0
- Suggestions (minor, advisory): 1
- Deferred (confidence 50-79%): 2
- Hot spots (flagged by 2+ reviewers): none

## Findings Detail
| ID | Severity | Location | Issue | Reviewers | Confidence | Status |
|----|----------|----------|-------|-----------|------------|--------|
| F-001 | major | `frontend/src/pages/rmm/RmmDevice.tsx:265-270` | Reject is shown only when `d.status === "pending_review"`, so a `flagged` duplicate can get stuck. | testing-qa-verification-specialist | 85% | fixed |
| F-002 | minor | `backend/app/rmm_webhooks.py:111` | merge: `_offline_since` repeats the literal `("merged", "archived")`, which this phase also defines as `REMOVED` in `backend/app/asset_sync.py:102`. If a third removed status is added to `REMOVED` only, asset sync retires that device but the webhook recheck still treats it as offline and keeps or opens its offline alert. | engineering-senior-developer | 90% | deferred |

## Reviewer Verdicts
- Cycle 1, testing-qa-verification-specialist: **NEEDS WORK**
- Cycle 1, engineering-senior-developer: **PASS**
- Cycle 2, testing-qa-verification-specialist: **PASS**
- Cycle 2, engineering-senior-developer: **PASS**

## Suggestions (Not Required)
- F-002 `backend/app/rmm_webhooks.py`: merge: `_offline_since` repeats the literal `("merged", "archived")`, which this phase also defines as `REMOVED` in `backend/app/asset_sync.py:102`. If a third removed status is added to `REMOVED` only, asset sync retires that device but the webhook recheck still treats it as offline and keeps or opens its offline alert. (fix: This module already imports from `app.asset_sync`. Change the import to `from app.asset_sync import REMOVED, safe_error` and test `device.get("status") in REMOVED`.)

## Deferred (Medium Confidence)
- `backend/app/asset_sync.py` [major, 60%]: A merged or removed record retires its whole asset even when another integration still reports that asset.
- `frontend/src/pages/rmm/RmmDevice.tsx` [minor, 70%]: The RMM can commit a merge or archive and then return 503 because it could not disconnect the old agent. The PSA proxy turns that into 502 `rmm_unavailable`. The page refetches and shows "Merged into ..." or "Removed", but also shows "The RMM is not reachable right now. Try again in a moment." The Merge and Remove buttons are gone, so there is nothing to try again.

## Fixes Applied
- cycle 1: engineering-frontend-developer on F-001 (done); checks 9/9 passed
- minor findings: engineering-backend-architect on F-002, F-002 (partial); engineering-frontend-developer on F-003 (done); left as is: F-002 [major] backend/app/asset_sync.py:172-179, not fixed: moving the other sources needs `merged_into` in `extra`, which is built in `backend/app/integrations/custom_rmm.py`, outside my writable files. It also needs decisions on archived devices (no surviving record) and on data tied to the old asset when sources move. From reading the code, not tested: with a Hudu source on that asset, each Hudu sync would clear `retired_at` and the next RMM sync would set it again.; checks 9/9 passed, 3 file(s) changed

## Cycle Delta
- cycle 1: 1 must-fix, 1 suggestions, 1 deferred, 0 dropped (low confidence)
- cycle 2: 0 must-fix (resolved 1, new 0, unchanged 0), 0 suggestions, 1 deferred, 0 dropped (low confidence)

## Coverage
No coverage data found (looked for coverage/coverage-summary.json, coverage-summary.json, coverage/lcov.info, lcov.info, coverage.xml, coverage/cobertura-coverage.xml, coverage/coverage.xml, coverage.txt, coverage/coverage.txt). Advisory only: run the test suite with coverage to check review.coverage_thresholds.
