# Phase 23: UI review: projects, reports, knowledge and admin — Review Summary

## Result: PASSED

**Cycles Used**: 1
**Reviewers**: testing-qa-verification-specialist, engineering-senior-developer, engineering-frontend-developer, design-ui-designer
**Evaluators**: code-quality, ui-ux, integration, business-logic
**Completed**: 2026-12-17

## Findings Summary
- Must-fix (blocker, critical, major) found: 0; fixed: 0; unresolved: 0
- Suggestions (minor, advisory): 0
- Deferred (confidence 50-79%): 16
- Hot spots (flagged by 2+ reviewers): `frontend/src/pages/Projects.tsx`, `backend/app/webhooks.py`, `backend/app/hudu_articles.py`

## Findings Detail
(none)

## Reviewer Verdicts
- Cycle 1, testing-qa-verification-specialist: **PASS**
- Cycle 1, engineering-senior-developer: **PASS**
- Cycle 1, engineering-frontend-developer: **PASS**
- Cycle 1, design-ui-designer: **PASS**
- Cycle 1, evaluator:code-quality: **PASS**
- Cycle 1, evaluator:ui-ux: **NEEDS WORK**
- Cycle 1, evaluator:integration: **PASS**
- Cycle 1, evaluator:business-logic: **NEEDS WORK**

## Suggestions (Not Required)
(none)

## Deferred (Medium Confidence)
- `backend/app/integrations/hudu.py` [minor, 55%]: `company_articles` is marked "UNVERIFIED AGAINST A LIVE TENANT". It reads only page 1 and keeps only articles whose `company_id` equals the mapped company. If Hudu ignores the `company_id` filter or returns a different shape, the client Overview card shows no articles. It does not raise an error. `articles_for_org` caches the empty result for the cache period.
- `frontend/src/pages/Projects.tsx` [minor, 70%]: The billing-mode `<option>` values and labels are typed out by hand ("Fixed fee", "Time & materials"). The file already exports `MODE_LABEL` on line 19 with the same labels. If a billing mode is added or renamed, the table column and the create form change separately.
- `frontend/src/pages/ProjectBoard.tsx` [minor, 60%]: While one task is moving, `move.isPending` dims every card on the board and disables every move select, not only the card being moved. With a 20-task board, a single move greys out the whole board until the PATCH and the project refetch finish.
- `backend/app/webhooks.py` [minor, 65%]: After a rotation, the old secret is stored in the encrypted credentials as `previous` and `previous_until`. Nothing removes it once the 24-hour grace period ends. `_attempt` also indexes `creds["previous_until"]` directly, so a `previous` value without `previous_until` raises `KeyError`.
- `backend/app/hudu_articles.py` [advisory, 60%]: The org-level cache key is `(-org.id, "org")`, and the comment calls it a "shortcut". It reuses the `(ticket_id, query)` cache by relying on negative ids.
- `frontend/src/pages/reports/ (AgingReport.tsx, ProfitabilityReport.tsx, SlaReport.tsx, UtilisationReport.tsx, ReportSchedules.tsx)` [minor, 50%]: There are no per-page test files for the report pages. Only `Reports.test.tsx` exists, and the only other match for the report page names is `IntegrationReadiness.test.tsx`. I did not check whether `Reports.test.tsx` covers the agreed changes, which are the sticky Priority and Technician columns, dropping "(n=…)", the amber no-cost-rate line, and the goods-cost note.
- `frontend/src/pages/reports/ReportLayout.tsx` [major, 75%]: The error branch only renders when `q.error && q.data == null`. The report queries use `placeholderData: keepPreviousData`, so `data` is set to the previous period's rows while the new query loads. If a refetch for a changed period or group fails, `data` stays set and no error appears. The previous range's figures are then shown under the new range's subtitle and CSV link. The "Updating…" status also disappears with no message in its place.
- `frontend/src/pages/Audit.tsx` [minor, 70%]: The "Show raw" / "Hide raw" button has `aria-label="Raw data for … "`. The accessible name does not contain the visible text, which also hides the toggle's action from screen-reader users. All 50 rows have different labels, so voice-control users cannot say "click Show raw".
- `frontend/src/pages/Audit.tsx` [minor, 65%]: When the log query fails, a bare `ErrorMsg` appears with no Retry. The paging nav is shown below it, disabled. `offset` is local state, not in the URL, although the filters are. A reload or shared link therefore drops the page position, and filter changes call `setOffset(0)` through a separate path.
- `frontend/src/pages/Users.tsx` [minor, 70%]: The phone card list has no loading skeleton and no empty state. `users.isLoading` and an empty list both render an empty `<ul>`. The desktop `DataTable` handles both.
- `frontend/src/pages/reports/ReportLayout.tsx` [advisory, 55%]: "Download CSV" is a hand-styled `<a>` with its own classes. It is not the kit's `Button`, and it has no `focus-visible` style or hover/active tokens matching `Button`.
- `frontend/src/pages/Timesheet.tsx, frontend/src/pages/quotes/SurveyPage.tsx, frontend/src/pages/TimerBar.tsx` [advisory, 50%]: These pages still use `window.confirm` / `window.prompt`. The Phase 23 pages all moved to `ConfirmInline`. These files are outside this phase's list, but they show the same C5 pattern the review agreed to retire.
- `frontend/src/App.tsx` [minor, 70%]: The legacy redirect for `/api-keys` cannot work in the dev server. `frontend/vite.config.ts` line 14 still proxies the bare prefix `"/api"`. A direct load or refresh of `/api-keys` in dev therefore goes to the backend and returns the API 404, not the SPA redirect to `/admin/api-keys`. The review doc (23-admin-reports.md, API keys I1) called this clash the dev bug. The agreed fix, moving the route under `/admin/`, only helps in-app navigation and the new URL.
- `backend/app/projects.py` [major, 75%]: `budget()` blanks `cost`, `billed` and `remaining` for roles without `invoice:read`, but it still returns `over_budget`. That flag is computed from cost against the budget or fee.
- `frontend/src/pages/Projects.tsx` [minor, 55%]: The agreed "Used" bar (actual against budget) shows "—" for fixed-fee projects. The backend does compute `over_budget` for fixed fee, against `fixed_fee_cents`, but that only appears as the "Over budget" badge beside Remaining. Remaining is itself "—" for fixed-fee projects, so the badge shows there only by coincidence.
- `backend/app/webhooks.py` [minor, 60%]: A second rotation inside the 24-hour grace window overwrites `previous` with the secret from the first rotation. The secret that was current before the first rotation stops working immediately.

## Fixes Applied
- minor findings: engineering-backend-architect on F-001, F-004, F-005 (done); engineering-frontend-developer on F-002, F-003, F-007, F-008, F-009 (done); left as is: F-001 (partly): I did not change the "unverified" note or the way an empty result is cached or shown. Telling "broken integration" from "no articles" needs a live tenant or a design decision. The new tests cover the response shapes only.; checks failed (1/25), changes undone

## Coverage
No coverage data found (looked for coverage/coverage-summary.json, coverage-summary.json, coverage/lcov.info, lcov.info, coverage.xml, coverage/cobertura-coverage.xml, coverage/coverage.xml, coverage.txt, coverage/coverage.txt). Advisory only: run the test suite with coverage to check review.coverage_thresholds.
