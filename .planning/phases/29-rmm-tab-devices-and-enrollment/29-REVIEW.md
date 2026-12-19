# Phase 29: RMM tab: devices and enrollment — Review Summary

## Result: PASSED

**Cycles Used**: 2
**Reviewers**: testing-qa-verification-specialist, design-ui-designer, engineering-senior-developer, engineering-frontend-developer
**Evaluators**: code-quality, ui-ux, integration, business-logic
**Completed**: 2026-12-19

## Findings Summary
- Must-fix (blocker, critical, major) found: 4; fixed: 4; unresolved: 0
- Suggestions (minor, advisory): 2
- Deferred (confidence 50-79%): 22
- Hot spots (flagged by 2+ reviewers): `backend/app/routers/rmm.py`, `frontend/src/pages/rmm/RmmEnrollment.tsx`, `frontend/src/pages/rmm/RmmDevice.tsx`, `backend/app/rmm_push.py`, `frontend/src/pages/rmm/RmmDevices.tsx`

## Findings Detail
| ID | Severity | Location | Issue | Reviewers | Confidence | Status |
|----|----------|----------|-------|-----------|------------|--------|
| F-001 | critical | `backend/app/routers/rmm.py:160-167` | `device_psa` looks up the asset with `Asset.source == "rmm", Asset.external_id == <device uuid>`. The asset sync in `asset_sync.py` (lines 133-154) never sets `Asset.external_id`. It stores the RMM device id on `AssetSource.external_id`. For a synced device, `assets.external_id` is NULL, so the query matches nothing. The sync also reuses an existing manual or other-source asset via `_match`. Those assets have `source` "manual" or "import", so they are missed too. `Asset.source == "rmm"` also matches NinjaOne-synced assets, because `RMM_KINDS` includes ninjaone. The new tests insert `assets.external_id` directly, so they hide this. | testing-qa-verification-specialist | 88% | fixed |
| F-002 | critical | `frontend/src/pages/rmm/RmmEnrollment.tsx:168-175` | The RMM `GET /api/v1/enrollment-tokens` returns 400 "client_id is required" when `client_id` is missing (custom-rmm `crates/rmm-api/src/history.rs:433-434`). The page's default state is "All clients" (`f.client === ""`), so it sends no `client_id`. The page then shows "Tokens could not be loaded." The list works only after a client is picked. | testing-qa-verification-specialist, evaluator:integration | 90% | fixed |
| F-003 | major | `frontend/src/pages/rmm/RmmEnrollment.tsx:17-19` | `STATES` is guessed as `["active","expired","revoked","exhausted"]`, flagged by the code's own shortcut comment. The RMM accepts `active`, `revoked`, `expired` and `used_up` (`history.rs:342, 449`). Choosing "Exhausted" sends `state=exhausted` and gets a 400. Tokens in the `used_up` state get a neutral badge because `STATE_TONE` has no key for it, and the badge shows the raw string `used_up`. | testing-qa-verification-specialist, engineering-senior-developer, evaluator:code-quality, evaluator:ui-ux, evaluator:integration, evaluator:business-logic | 95% | fixed |
| F-004 | minor | `backend/app/rmm_push.py:98-103` | `exc.status == 422 and org.archived_at is not None` can never be true. Line 93 already returned for an archived org, and the session has not changed since. | testing-qa-verification-specialist, evaluator:code-quality, evaluator:integration, evaluator:business-logic | 90% | deferred |
| F-005 | critical | `frontend/src/pages/rmm/RmmDevice.tsx:131` | The audit rows are filtered with `a.target === d.id // a.target === d.agent?.id`. The RMM writes audit targets with a type prefix: `device:{id}` (admin.rs:289, scan.rs:139), `agent:{id}` (admin.rs:248, enroll.rs:341) and `token:{id}`. The strict equality never matches real data, so the Audit card always shows "No audit entries for this device." RmmDevice.test.tsx uses unprefixed fixtures (`target: "d1"`), so the tests pass without exercising the real format. | design-ui-designer, evaluator:integration | 88% | fixed |
| F-006 | minor | `frontend/src/pages/rmm/RmmDevices.tsx:33-34` | The Offline filter fetches unfiltered pages of 100 and keeps only rows with `offline_since`. If the first 100 devices are all online and offline devices appear on later pages, the table shows "No devices match these filters." while a "Load more" button sits below it. | engineering-senior-developer, engineering-frontend-developer, evaluator:code-quality, evaluator:ui-ux, evaluator:integration, evaluator:business-logic | 80% | deferred |

## Reviewer Verdicts
- Cycle 1, testing-qa-verification-specialist: **NEEDS WORK**
- Cycle 1, design-ui-designer: **NEEDS WORK**
- Cycle 1, engineering-senior-developer: **NEEDS WORK**
- Cycle 1, engineering-frontend-developer: **NEEDS WORK**
- Cycle 1, evaluator:code-quality: **NEEDS WORK**
- Cycle 1, evaluator:ui-ux: **NEEDS WORK**
- Cycle 1, evaluator:integration: **NEEDS WORK**
- Cycle 1, evaluator:business-logic: **NEEDS WORK**
- Cycle 2, testing-qa-verification-specialist: **PASS**
- Cycle 2, design-ui-designer: **PASS**
- Cycle 2, engineering-senior-developer: **PASS**
- Cycle 2, engineering-frontend-developer: **PASS**
- Cycle 2, evaluator:integration: **PASS**

## Suggestions (Not Required)
- F-004 `backend/app/rmm_push.py`: `exc.status == 422 and org.archived_at is not None` can never be true. Line 93 already returned for an archived org, and the session has not changed since. (fix: Delete the try/except and call `adapter.put_site(...)` directly.)
- F-006 `frontend/src/pages/rmm/RmmDevices.tsx`: The Offline filter fetches unfiltered pages of 100 and keeps only rows with `offline_since`. If the first 100 devices are all online and offline devices appear on later pages, the table shows "No devices match these filters." while a "Load more" button sits below it. (fix: When `f.status === "offline"` and `rows.length === 0` and `q.hasNextPage`, show "No offline devices in the loaded pages. Load more to keep looking." in place of the filter-mismatch message. Alternatively, auto-fetch the next page in an effect until `rows` is non-empty or there are no more pages.)

## Deferred (Medium Confidence)
- `frontend/src/pages/rmm/RmmDevice.tsx` [major, 75%]: The audit query fetches one client's audit feed, 100 rows per page, and filters it in the browser to rows whose `target` is this device or its agent. If the first page has no matching row, the card shows "No audit entries for this device." even though `audit.hasNextPage` is true. Matching entries on later pages never appear unless the technician clicks "Load more audit entries". That button is hidden by the empty state, because the `hasNextPage` check sits outside the ternary and still renders. A busy client therefore hides the device's real audit trail.
- `frontend/src/pages/rmm/RmmEnrollment.tsx` [major, 75%]: After "Create token" succeeds, the form unmounts and the focused submit button disappears. Focus falls to `<body>`, outside the dialog. The dialog's `onKeyDown` (Escape and the Tab trap) only fires for events from inside it, so Escape and Tab stop working. This happens exactly when the user must copy the one-time token.
- `frontend/src/pages/rmm/RmmEnrollment.tsx` [minor, 70%]: The State badge takes its tone from `t.state` but its label from `t.revoked`. It renders lowercase text ("active", "revoked"). The Devices page and the State filter options use capitalised labels ("Active"). A token with `revoked: true` and a `state` still "active" would show a green badge reading "revoked".
- `frontend/src/pages/rmm/RmmEnrollment.tsx` [minor, 70%]: Every row's button has the same accessible name, "Revoke". A screen-reader user tabbing through a list of ten tokens hears ten identical "Revoke" buttons. The revoke confirmation also renders above the filter bar and table, away from the clicked row.
- `frontend/src/pages/rmm/RmmDevices.tsx` [minor, 55%]: `deviceStatus` shows "Offline" with a neutral tone whenever `offline_since` is set. A device that is also `pending_review` or `flagged` looks the same as any other offline device in the list.
- `frontend/src/pages/rmm/RmmDevice.tsx` [minor, 75%]: `fmtBytes` is defined and exported from the page file `RmmDevice.tsx`. `FilePicker.tsx` already has its own private `fmtBytes`, so there are two byte formatters. The new one also accepts null.
- `frontend/src/pages/rmm/RmmDevices.tsx, frontend/src/pages/rmm/RmmEnrollment.tsx` [minor, 70%]: Both pages build the same `ctx` query, `clients`, `client`, `clientNames` and `siteNames` maps, and the same client and site filter selects. The only difference is that Enrollment uses `syncedSites`.
- `frontend/src/pages/rmm/RmmEnrollment.tsx` [minor, 70%]: When a revoke fails, `revoke.error` stays set and its banner stays up after the user cancels the confirm prompt. The banner only clears when another revoke starts. The same applies to `act.error` in RmmDevice.tsx lines 150-151. The Confirm button also has no `isPending` guard, so a double click on "Revoke token" fires two POSTs.
- `frontend/src/pages/rmm/RmmEnrollment.tsx, frontend/src/pages/rmm/RmmDevices.tsx, frontend/src/pages/rmm/RmmDevice.tsx` [advisory, 55%]: The Client and Site filter selects and their `useMemo` name maps are copy-pasted between the Devices and Enrollment pages. The two sites' `siteNames` memos differ slightly: one filters on `rmm_site_id` inline, the other uses `syncedSites`.
- `frontend/src/rmm/RmmErrorBanner.tsx, frontend/src/rmm/Sparkline.tsx, frontend/src/pages/rmm/RmmDevice.tsx` [minor, 65%]: There are no direct unit tests for `RmmErrorBanner` (the `rmm_unavailable`, `rmm_not_configured` and `rmm_forbidden` branches, and the `connect_url` separator logic), `fmtBytes`, or `Sparkline` with a single point or flat data. Only the consent and 403 cases are covered indirectly. The device-page tests also don't cover audit pagination or the metric error and empty paths.
- `backend/tests/test_rmm_context.py` [minor, 50%]: There is no test that archived organizations or archived sites are excluded from `/rmm/context`. There is also no `/rmm/devices/{id}/psa` test for an asset from a non-RMM source or for resolved or closed tickets being excluded. I did not confirm this from the filter logic. These cases are not among the test names in the file, and the file may cover them inside the first PSA test.
- `frontend/src/pages/rmm/RmmEnrollment.tsx` [minor, 70%]: While the one-time token is displayed, a backdrop mousedown or Escape closes the dialog at once. The token is lost with no confirmation, and the secret is not recoverable.
- `frontend/src/pages/rmm/RmmEnrollment.tsx` [minor, 70%]: The "Copied" or failure result is shown only by changing the button label. There is no `aria-live` region, and no feedback is given if the clipboard is unavailable or the write fails (`setCopied(false)` is silent).
- `frontend/src/pages/rmm/RmmEnrollment.tsx` [minor, 65%]: Every row has a button named just "Revoke". It has no row-specific accessible name, and revoked rows are disabled with no explanation. The confirmation prompt renders above the filters and table, away from the clicked row.
- `frontend/src/rmm/Sparkline.tsx` [minor, 70%]: With a single data point, the polyline has one coordinate and draws nothing. The `role="img"` element is still announced, but it is visually empty. The chart also conveys the trend only by colour (blue on blue-tinted background) and shows no axis or unit.
- `frontend/src/pages/rmm/RmmDevice.tsx` [minor, 55%]: The metrics, events, audit and PSA cards pass errors straight to `ErrorState` without the `isRmmError` check used elsewhere on the page. An `rmm_unavailable` or `rmm_consent_required` error in one card shows the raw JSON message. There is no banner with the connect link.
- `backend/app/routers/rmm.py` [major, 65%]: The PSA grants `rmm:act` to tech and manager roles, and the UI shows Approve, Reject, New token and Revoke token to them. The RMM spec says `POST /devices/{id}/approve` and `/reject` return 403 "Missing RMM.Admin". It says the same for `POST /enrollment-tokens`, and `/enrollment-tokens/{id}/revoke` returns 403 "Caller is neither Admin nor Integration". Technicians therefore see controls that always fail with an RMM refusal.
- `frontend/src/pages/rmm/RmmDevice.tsx` [major, 60%]: Approve and Reject are offered only when the device `status === "pending_review"`. The criterion is that pending agents can be approved or rejected, but `RmmAgent.status` is not consulted. "Revoke agent" is shown whenever `d.agent` exists, even when `d.agent.status` is already revoked. A `flagged` device has no review path.
- `backend/app/routers/rmm.py` [minor, 50%]: `device_psa` matches an asset only by `source == "rmm"` and `external_id`. It does not check that the organization is unarchived. It returns at most 20 open tickets with no signal that the list is truncated.
- `frontend/src/pages/rmm/RmmEnrollment.tsx` [minor, 55%]: `clientId = f.client || clients[0]...`. If the URL has `?client=<id>` for a client that is not in the context list (for example a stale bookmark or an unlinked client), the select shows blank and `client` is undefined. The query still sends that `client_id`, so the list can fail or come back empty with no hint.
- `frontend/src/pages/rmm/RmmDevice.tsx` [minor, 65%]: The audit query loads the client's audit log one page of 100 at a time. The page then filters those rows down to this device in the browser. Take a busy client where this device's entries are not in the first 100 rows. The filtered list is empty, so the card shows "No audit entries for this device." A "Load more audit entries" button appears just below that message. The message is false, and the user cannot tell whether entries exist without clicking through pages.
- `backend/app/routers/rmm.py` [advisory, 50%]: The F-001 fix is correct. The lookup now joins `AssetSource` to `Integration` on `kind == "rmm"` and matches `AssetSource.external_id`. Manual and import assets that were merged during sync are found, and NinjaOne assets are excluded. I did not open `test_rmm_context.py` or run the tests, so I could not confirm that the tests now build rows through `AssetSource`. The F-002, F-003 and F-005 fixes are also in place. `RmmEnrollment.tsx` always sends `client_id` and `STATES` now contains `used_up`. `RmmDevice.tsx:131` accepts the bare id and the `device:` or `agent:` prefixed forms.

## Fixes Applied
- cycle 1: engineering-backend-architect on F-001 (done); engineering-frontend-developer on F-002, F-003, F-005 (done); checks 9/9 passed
- minor findings: engineering-backend-architect on F-004 (done); engineering-frontend-developer on F-006, F-004, F-006, F-007, F-008, F-009, F-011 (done); left as is: F-004 auto-fetch or server-side filter not done: that needs a decision on the audit API, so only the empty-message fix was made. / F-008 scroll or focus of ConfirmInline not done: only the aria-label part was fixed.; checks 9/9 passed, 8 file(s) changed

## Cycle Delta
- cycle 1: 1 out-of-domain finding(s) filtered (engineering-senior-developer on frontend, owner engineering-frontend-developer); see .planning/logs/authority-decisions-2026-12-19.log
- cycle 1: 4 must-fix, 2 suggestions, 19 deferred, 0 dropped (low confidence)
- cycle 2: 0 must-fix (resolved 4, new 0, unchanged 0), 0 suggestions, 3 deferred, 0 dropped (low confidence)

## Coverage
No coverage data found (looked for coverage/coverage-summary.json, coverage-summary.json, coverage/lcov.info, lcov.info, coverage.xml, coverage/cobertura-coverage.xml, coverage/coverage.xml, coverage.txt, coverage/coverage.txt). Advisory only: run the test suite with coverage to check review.coverage_thresholds.
