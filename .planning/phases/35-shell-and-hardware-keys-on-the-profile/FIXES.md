# Phase 35: Shell and hardware keys on the profile — Review Fixes

Fixes applied by the review loop, one section per cycle. Re-review decides whether each one holds.

## Cycle 1

**Date**: 2026-12-22
**Checks**: 11/11 passed
**Files changed**: `frontend/src/rmm/RecordingPlayer.test.tsx`, `frontend/src/rmm/RecordingPlayer.tsx`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-001 | major | `frontend/src/rmm/RecordingPlayer.tsx` | engineering-frontend-developer | fix applied | F-001 fixed in `RecordingPlayer.tsx`: only one seek replay is in flight at a time. Slider changes during it keep just the latest target and update the time label, then replay to that target. Playback ticks wait until the replay finishes. Not exercised against real xterm with a large recording; the test uses a mock that holds write callbacks. |
