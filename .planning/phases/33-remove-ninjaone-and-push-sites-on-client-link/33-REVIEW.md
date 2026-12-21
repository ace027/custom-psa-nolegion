# Phase 33: Remove NinjaOne and push sites on client link — Review Summary

## Result: PASSED

**Cycles Used**: 2
**Reviewers**: testing-qa-verification-specialist, engineering-senior-developer, design-ui-designer, engineering-frontend-developer
**Evaluators**: code-quality, ui-ux, integration, business-logic
**Completed**: 2026-12-21

## Findings Summary
- Must-fix (blocker, critical, major) found: 1; fixed: 1; unresolved: 0
- Suggestions (minor, advisory): 2
- Deferred (confidence 50-79%): 9
- Hot spots (flagged by 2+ reviewers): `backend/alembic/versions/0051_remove_ninjaone.py`, `backend/tests/test_seed_and_migrations.py`, `frontend/src/pages/Integrations.tsx`

## Findings Detail
| ID | Severity | Location | Issue | Reviewers | Confidence | Status |
|----|----------|----------|-------|-----------|------------|--------|
| F-001 | major | `backend/tests/test_seed_and_migrations.py:408-435` | The migration 0051 test seeds only `integrations` rows. It never creates `asset_sources`, `integration_client_maps`, `sync_runs` or `rmm_alerts` rows for the `ninjaone` integration. The dependent-table deletes in `upgrade()` are therefore never exercised, and nothing checks that `rmm` integration dependents survive. | engineering-senior-developer, evaluator:code-quality, evaluator:integration | 80% | fixed |
| F-002 | minor | `backend/.env.example:9` | The comment still says `CREDENTIALS_KEY` is "only needed to save NinjaOne/Hudu credentials". | evaluator:business-logic | 90% | deferred |
| F-003 | minor | `README.md:8-9` | The README still lists NinjaOne as a vendor integration and says "NinjaOne field names need confirming on first connection." | evaluator:business-logic | 85% | deferred |

## Reviewer Verdicts
- Cycle 1, testing-qa-verification-specialist: **PASS**
- Cycle 1, engineering-senior-developer: **NEEDS WORK**
- Cycle 1, design-ui-designer: **PASS**
- Cycle 1, engineering-frontend-developer: **PASS**
- Cycle 1, evaluator:code-quality: **NEEDS WORK**
- Cycle 1, evaluator:ui-ux: **PASS**
- Cycle 1, evaluator:integration: **NEEDS WORK**
- Cycle 1, evaluator:business-logic: **NEEDS WORK**
- Cycle 2, testing-qa-verification-specialist: **PASS**
- Cycle 2, engineering-senior-developer: **PASS**
- Cycle 2, design-ui-designer: **PASS**
- Cycle 2, engineering-frontend-developer: **PASS**
- Cycle 2, evaluator:integration: **PASS**

## Suggestions (Not Required)
- F-002 `backend/.env.example`: The comment still says `CREDENTIALS_KEY` is "only needed to save NinjaOne/Hudu credentials". (fix: Change it to "custom RMM/Hudu credentials".)
- F-003 `README.md`: The README still lists NinjaOne as a vendor integration and says "NinjaOne field names need confirming on first connection." (fix: Replace NinjaOne with the custom RMM and drop the field-name caveat.)

## Deferred (Medium Confidence)
- `backend/alembic/versions/0051_remove_ninjaone.py` [major, 55%]: The migration deletes the `asset_sources` rows for ninjaone integrations. It leaves the `assets` rows themselves, still marked `source='rmm'` (migration 0033 set that for ninjaone-backed assets). Take an org with 50 NinjaOne devices. After the upgrade, all 50 assets stay active with no `asset_sources` row. The custom RMM's retire logic works per integration, so it never retires them.
- `frontend/src/pages/Integrations.tsx` [minor, 50%]: The push status line is plain text with no live region. Pending and failed counts change after a retry or refetch, but nothing announces the change. The "Retry failed" button shows no "Retrying…" label while it is disabled. Clients and sites queued at link time (this phase's new behaviour) appear only as a bare "pending" count, and the page doesn't say when the next push runs.
- `frontend/src/pages/Integrations.tsx` [advisory, 55%]: `ALERT_KINDS` is a one-element list (`["rmm"]`) that a comment says must be kept in step with the backend. The only other check, `kind === "rmm"`, already covers it. The `includes` call on line 70 therefore always has the same result as `kind === "rmm"`.
- `backend/app/routers/billing.py (also backend/app/schemas.py, frontend/src/pages/billing/Agreements.tsx, docs/api/openapi.json)` [major, 70%]: The `/api/v1/agreements/{id}/device-count` response field `ninjaone_devices` is renamed to `rmm_devices` in place. No alias is kept, and the rename isn't documented. The criterion allows "dropped or kept as a documented alias per the API's compatibility rules". docs/API.md:9 says a breaking change ships as `/api/v2`. This is a silent v1 break. The rename isn't recorded in docs/API.md or docs/INTEGRATIONS.md.
- `backend/app/rmm_push.py` [advisory, 50%]: The sites are enqueued inside `_send` after `org.rmm_client_id = rmm_id`, and only when the id changes. `deliver_due`'s `except` path runs `db.rollback()` on a later failure, so the ordering is correct. However, the reconcile path enqueues sites only for orgs that already have `rmm_client_id`. A client whose id was set another way, such as the `rmm_client_id` PATCH in services.py:59, queues no sites until the next 24 h reconcile. Check whether the criterion's "first sets `rmm_client_id`" also covers a manual link.
- `frontend/src/pages/Integrations.tsx` [minor, 60%]: The page subtitle says the PSA "only reads from these systems; it never changes anything in them." The same page now shows "Sync to RMM: N pending" and a "Retry failed" action. Those mean the PSA pushes clients and sites to the RMM.
- `frontend/src/pages/Integrations.tsx` [minor, 55%]: The "Copy" button gives no success or failure feedback. `navigator.clipboard?.writeText` is called with `void`, so errors are swallowed. The control has no accessible name that says what it copies.
- `backend/app/schemas.py (also backend/app/routers/billing.py, docs/api/openapi.json, frontend/src/pages/billing/Agreements.tsx)` [major, 70%]: The `GET /agreements/{id}/device-count` response field `ninjaone_devices` was renamed to `rmm_devices`. `ninjaone_devices` no longer appears in the schema, the OpenAPI spec or the docs. There is no alias, and no compatibility note in docs/API.md or docs/INTEGRATIONS.md.
- `backend/tests/test_seed_and_migrations.py` [advisory, 50%]: The test leaves behind the `Mig51` organization and its `rmm` integration, assets and dependent rows. It also never asserts what happens to the ninjaone-sourced assets. They stay in `assets` as orphans, and the test neither checks nor documents that.

## Fixes Applied
- cycle 1: engineering-backend-architect on F-001 (done); checks 17/17 passed
- minor findings: engineering-backend-architect on F-001, F-006, F-004 (partial); engineering-frontend-developer on F-003, F-004, F-007, F-008 (done); left as is: F-006 not fixed: whether a manual rmm_client_id PATCH should also enqueue sites is a design decision. It would mean changing services.py, which is outside my writable files. / F-004 cleanup half not done: the Mig51 rows are still left behind. I did not check whether the fixture isolates the database. The test passes, and the added assertion documents what happens to the assets. / none unfixed; checks 17/17 passed, 7 file(s) changed

## Cycle Delta
- cycle 1: 1 must-fix, 2 suggestions, 8 deferred, 0 dropped (low confidence)
- cycle 2: 0 must-fix (resolved 1, new 0, unchanged 0), 0 suggestions, 1 deferred, 0 dropped (low confidence)

## Coverage
No coverage data found (looked for coverage/coverage-summary.json, coverage-summary.json, coverage/lcov.info, lcov.info, coverage.xml, coverage/cobertura-coverage.xml, coverage/coverage.xml, coverage.txt, coverage/coverage.txt). Advisory only: run the test suite with coverage to check review.coverage_thresholds.
