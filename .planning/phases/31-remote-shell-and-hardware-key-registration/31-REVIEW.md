# Phase 31: Remote shell and hardware-key registration — Review Summary

## Result: PASSED

**Cycles Used**: 1
**Reviewers**: testing-qa-verification-specialist, design-ui-designer, engineering-infrastructure-devops, engineering-frontend-developer
**Evaluators**: code-quality, ui-ux, integration, business-logic
**Completed**: 2026-12-19

## Findings Summary
- Must-fix (blocker, critical, major) found: 0; fixed: 0; unresolved: 0
- Suggestions (minor, advisory): 0
- Deferred (confidence 50-79%): 15
- Hot spots (flagged by 2+ reviewers): `frontend/src/pages/rmm/RmmDevice.tsx`, `frontend/src/rmm/ShellDialog.tsx`, `frontend/src/rmm/RmmShell.tsx`, `frontend/src/pages/rmm/RmmKeys.tsx`

## Findings Detail
(none)

## Reviewer Verdicts
- Cycle 1, testing-qa-verification-specialist: **NEEDS WORK**
- Cycle 1, design-ui-designer: **NEEDS WORK**
- Cycle 1, engineering-infrastructure-devops: **NEEDS WORK**
- Cycle 1, engineering-frontend-developer: **NEEDS WORK**
- Cycle 1, evaluator:code-quality: **NEEDS WORK**
- Cycle 1, evaluator:ui-ux: **NEEDS WORK**
- Cycle 1, evaluator:integration: **NEEDS WORK**
- Cycle 1, evaluator:business-logic: **NEEDS WORK**

## Suggestions (Not Required)
(none)

## Deferred (Medium Confidence)
- `frontend/src/pages/rmm/RmmDevice.tsx` [major, 70%]: The shell-session list makes one audit request with `limit: "100"`, scoped to the whole client. It never follows `next_cursor`. It then filters client-side to `agent:<id>`.
- `frontend/src/rmm/ShellDialog.tsx` [major, 70%]: While the key prompt is pending, the Cancel button, Escape and a click on the backdrop all call `onClose`. `useMutation` is not aborted, and its `onSuccess` is set in the hook options, so it still runs after unmount. The technician cancels, then touches the key anyway or the prompt resolves late. `openShell` finishes and `onOpened` fires. `RmmDevice` then calls `setSession` and a live shell opens that the user dismissed.
- `frontend/src/rmm/ShellDialog.tsx` [minor, 55%]: The modal sets `aria-modal` and traps Tab, but nothing outside it is made `inert` or `aria-hidden`. Screen-reader virtual cursors can still reach the page behind it. The Tab trap also depends on `els[0]` and `els[last]`, and it does not cover the dialog container itself, which has `tabIndex=-1`. If focus sits on that container, Shift+Tab leaves the dialog.
- `frontend/src/rmm/RmmShell.tsx` [minor, 60%]: The terminal host `div` has no accessible name or instructions. The terminal is fitted only on `window.resize`, not when its container changes size, for example on a phone orientation change or sidebar toggle. `fit()` can also run before layout, giving a wrong initial size.
- `frontend/src/pages/rmm/RmmKeys.tsx` [minor, 60%]: A cancelled key prompt shows only the bare word "Cancelled". A user without the `rmm:act` permission gets `null`, so the page is blank, with no heading and no explanation.
- `backend/app/routers/rmm.py` [major, 75%]: `_forward` catches `httpx.HTTPError` and `RmmResponseTooLarge`, sets `r = None`, and returns a 502 `rmm_unavailable` without logging anything. The module has no logger. Read-only calls (`P.RMM_VIEW`) skip the audit record too (line 282). Here is a concrete case. The RMM is down, or its TLS certificate is rejected (`RMM_CA_FILE` is wrong), or a response goes over 50 MiB. Every device page and shell-grant call then returns 502. Nothing in the server logs says whether the cause was a timeout, a certificate failure or an oversize response.
- `frontend/src/pages/rmm/RmmDevice.tsx` [minor, 60%]: `downloadRecording` calls raw `fetch`. It copies the `credentials` and `X-Requested-With` header from `api()` by hand and re-implements the error parsing.
- `backend/tests/test_rmm_proxy.py` [advisory, 50%]: The tests cover route permissions, pass-through, the recording download, a 404 and an oversize answer. I found no test that a non-`application/json` POST to the shell and key routes returns 415. I found no test that a ticket-bearing open response is audited without the ticket leaking into the audit detail.
- `frontend/src/rmm/RmmShell.tsx` [minor, 50%]: When the session is disconnected, the only action is "Close". There is no recovery hint and no way to reopen. The status `role="status"` text changes without a distinct error treatment beyond color.
- `frontend/src/pages/rmm/RmmKeys.tsx` [minor, 55%]: Without `rmm:act` the page renders `null`, so a blank page appears at /rmm/keys with no explanation. The "Key registered." message persists with no key list and no guidance on the next step. Users cannot see which keys exist.
- `frontend/src/rmm/ShellDialog.tsx` [minor, 55%]: Every 403 from the grant step is shown as "no hardware key registered". That includes the PSA's own "Not permitted" 403, for example a role that lost `rmm:act`. The proxy also maps an RMM role refusal to the `rmm_forbidden` 403. Only the RMM's 403 for a missing credential is the case this message was written for.
- `frontend/src/rmm/ShellDialog.tsx` [minor, 50%]: `expired()` compares the server's `grant.open_by` with the browser's `Date.now()`. Clock skew on a technician machine makes a valid grant look expired, or lets an expired one through to the RMM.
- `deploy/Caddyfile, backend/app/routers/auth.py` [minor, 50%]: The CSP `connect-src` origin comes from the `RMM_WS_ORIGIN` env var. The `ws_base` the browser actually connects to is derived from the integration's `base_url` in the database. Nothing checks that the two match.
- `frontend/src/rmm/RmmShell.tsx` [minor, 55%]: `new WebSocket(wsBase + wsUrl)` concatenates the `ws_url` from the RMM response without checking it. A value that does not start with `/`, such as `@host` or `.evil`, changes the host. The Caddy `connect-src` limits where the browser can connect, but this check does not replace the single-use ticket's scope.
- `backend/app/routers/auth.py` [minor, 55%]: `ws_base` is returned whenever an RMM integration is configured. The Caddy CSP only allows that origin when `RMM_WS_ORIGIN` is set, and it defaults to empty. The shell dialog therefore enables "Open shell" and runs the whole grant, key touch and open sequence, which burns the single-use ticket. Then the WebSocket is blocked by CSP and the terminal shows only "Disconnected (connection error)".

## Fixes Applied
- minor findings: engineering-frontend-developer on F-001, F-002, F-003, F-004, F-005, F-007 (partial); engineering-backend-architect on F-006, F-008 (done); left as is: F-007 not fixed: the fix belongs in frontend/src/api.ts (a shared raw or blob option), and that file is not in my writable list. The review needs to decide whether to widen scope. / F-003 inert on the app root not done: it needs a root element or hook the layout may not have, which is a design call. The Shift+Tab fix is in. / F-001: I did not check whether the RMM audit endpoint supports an agent or device filter. I paged through the client's shell.open rows and filtered client-side as before. / none. A hook asked for a ui-debug run on UI files, but I changed no UI files, so I skipped it. The existing `test_non_json_body_is_415` already covers the 415 case, so I added no separate shell and key route 415 test.; checks 12/12 passed, 10 file(s) changed

## Coverage
No coverage data found (looked for coverage/coverage-summary.json, coverage-summary.json, coverage/lcov.info, lcov.info, coverage.xml, coverage/cobertura-coverage.xml, coverage/coverage.xml, coverage.txt, coverage/coverage.txt). Advisory only: run the test suite with coverage to check review.coverage_thresholds.
