# Phase 25: Generalize integrations and connect the custom RMM — Review Summary

## Result: PASSED

**Cycles Used**: 3
**Reviewers**: testing-qa-verification-specialist, engineering-senior-developer, engineering-backend-architect, design-ui-designer
**Evaluators**: code-quality, ui-ux, integration, business-logic
**Completed**: 2026-12-19

## Findings Summary
- Must-fix (blocker, critical, major) found: 4; fixed: 4; unresolved: 0
- Suggestions (minor, advisory): 2
- Deferred (confidence 50-79%): 12
- Hot spots (flagged by 2+ reviewers): `backend/app/integration_services.py`, `frontend/src/pages/Integrations.tsx`, `backend/app/integrations/registry.py`

## Findings Detail
| ID | Severity | Location | Issue | Reviewers | Confidence | Status |
|----|----------|----------|-------|-----------|------------|--------|
| F-001 | minor | `backend/app/integration_services.py:104-110` | `_validate_rmm_config` lets any config key starting with "alert" through. `_validate_alert_config` runs first and already raises Conflict for any alert key on a kind outside `ALERT_POLL_KINDS`, which includes `rmm`. The `not k.startswith("alert")` exemption therefore never takes effect. | engineering-senior-developer, evaluator:code-quality, evaluator:business-logic | 85% | deferred |
| F-002 | major | `backend/app/asset_sync.py:200-210` | `asset_sync.due()` selects every enabled integration, and `sync_integration` runs `adapter.list_clients()`. The new `RmmClient.list_clients()` always raises `VendorError(NOT_SYNCED)`. So an admin adds an `rmm` integration and Test connection passes (`status="ok"`). The worker then schedules a sync on its first pass and every `sync_hours` after that. Each run fails. `_finish` sets `integration.status="error"` and `last_error="Client and device sync ... not available yet"`. It also writes an `integration.sync_failed` audit row and a failed `SyncRun`. | engineering-backend-architect | 85% | fixed |
| F-003 | major | `backend/app/integrations/custom_rmm.py (consumed in /home/user/custom-psa-nolegion/backend/app/asset_sync.py):96-100` | `RmmClient.list_clients()` always raises `VendorError(NOT_SYNCED)`. `asset_sync.due()` selects every enabled integration, whatever its kind. So a new rmm integration is synced by the worker immediately and then every `sync_hours`. Each run ends "failed" and `_finish` sets `integration.status="error"` and `last_error="Client and device sync ... not available yet"`. It also writes an `integration.sync_failed` audit row each time. | evaluator:integration | 80% | fixed |
| F-004 | minor | `backend/app/integration_services.py:21` | `GUID = re.compile(r"[0-9a-fA-F-]{36}")` accepts 36 hyphens or any mix of hex and hyphens, for example `------------------------------------`. It is not a real GUID shape. `tenant_id` is interpolated into the login URL path (`{LOGIN_URL}/{tenant}/oauth2...`). | evaluator:integration | 85% | deferred |
| F-005 | major | `backend/app/integrations/custom_rmm.py (also backend/app/asset_sync.py and backend/app/worker.py):99-106` | `RmmClient.list_clients` always raises `VendorError(NOT_SYNCED)`. The worker's `due()` still schedules every enabled `rmm` integration. That includes a brand-new one, because `last_sync_at` is None. Each run goes through `sync_integration` and ends as a failed `SyncRun`. This sets `integration.status="error"` and `last_error="Client and device sync ... not available yet"`. It also writes an `integration.sync_failed` audit row every `sync_hours` interval. | evaluator:business-logic | 85% | fixed |
| F-006 | major | `backend/app/integrations/registry.py:18` | The line `ALERT_POLL_KINDS =("ninjaone",)` has no space after `=`. I read the file but did not run the checks. Ruff's formatter would rewrite this line, so `ruff format --check app tests` should fail. That command is one of the phase's stated verification commands. | testing-qa-verification-specialist, engineering-senior-developer, evaluator:integration, evaluator:business-logic | 85% | fixed |

## Reviewer Verdicts
- Cycle 1, testing-qa-verification-specialist: **NEEDS WORK**
- Cycle 1, engineering-senior-developer: **NEEDS WORK**
- Cycle 1, engineering-backend-architect: **NEEDS WORK**
- Cycle 1, design-ui-designer: **PASS**
- Cycle 1, evaluator:code-quality: **NEEDS WORK**
- Cycle 1, evaluator:ui-ux: **NEEDS WORK**
- Cycle 1, evaluator:integration: **NEEDS WORK**
- Cycle 1, evaluator:business-logic: **NEEDS WORK**
- Cycle 2, testing-qa-verification-specialist: **NEEDS WORK**
- Cycle 2, engineering-senior-developer: **NEEDS WORK**
- Cycle 2, engineering-backend-architect: **PASS**
- Cycle 2, design-ui-designer: **PASS**
- Cycle 2, evaluator:integration: **PASS**
- Cycle 2, evaluator:business-logic: **PASS**
- Cycle 3, testing-qa-verification-specialist: **PASS**
- Cycle 3, engineering-senior-developer: **PASS**
- Cycle 3, engineering-backend-architect: **PASS**
- Cycle 3, design-ui-designer: **PASS**

## Suggestions (Not Required)
- F-001 `backend/app/integration_services.py`: `_validate_rmm_config` lets any config key starting with "alert" through. `_validate_alert_config` runs first and already raises Conflict for any alert key on a kind outside `ALERT_POLL_KINDS`, which includes `rmm`. The `not k.startswith("alert")` exemption therefore never takes effect. (fix: Make the extra-key test `k != "app_id_uri"` only, and leave alert keys to `_validate_alert_config`.)
- F-004 `backend/app/integration_services.py`: `GUID = re.compile(r"[0-9a-fA-F-]{36}")` accepts 36 hyphens or any mix of hex and hyphens, for example `------------------------------------`. It is not a real GUID shape. `tenant_id` is interpolated into the login URL path (`{LOGIN_URL}/{tenant}/oauth2...`). (fix: Use `[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}`, or `uuid.UUID()`.)

## Deferred (Medium Confidence)
- `backend/app/integration_services.py` [minor, 55%]: For `rmm`, `_clean_url` accepts any https host and any port. There is no check against loopback, link-local or private addresses. Test connection then sends a GET to that host, and also sends the Entra app-only bearer token for the RMM audience to it. Example: base URL `https://169.254.169.254:8443` or `https://internal-host:9200` makes the backend probe internal services. The failure text (`HTTP <status>` or the exception type) comes back to the admin.
- `frontend/src/pages/Integrations.tsx` [minor, 70%]: The frontend still checks `kind === "ninjaone"` to decide whether to show `RmmAlertsCard`. The backend decides this through `registry.ALERT_POLL_KINDS`, and the two lists are kept separately. If a second kind is added to `ALERT_POLL_KINDS`, the UI will not show its alert settings. The backend will then accept alert config the UI never offers.
- `frontend/src/pages/Integrations.tsx` [minor, 75%]: The Custom RMM card says "Devices, alerts and remote actions from your own RMM." The backend rejects alert settings for rmm. `list_clients` and `list_assets` raise "not available yet", and no remote actions exist.
- `backend/app/integrations/registry.py` [minor, 60%]: `build_adapter` reads `integration.config["app_id_uri"]` and `creds["tenant_id"]` without a guard. A row created before validation, or edited directly, raises KeyError. `test()` catches it only as a bare `Exception` and reports "KeyError". The sync and worker paths may not catch it the same way.
- `backend/tests/test_rmm_alerts.py, backend/tests/test_integrations.py` [major, 65%]: I found no test that an enabled rmm integration is excluded from alert polling (the `ALERT_POLL_KINDS` filter in `rmm_alerts.py:85`). The only test that touches it is the one that rejects alert config on an rmm row. I found no test of the 0045 migration, upgrade or downgrade. `test_seed_and_migrations.py` showed no rmm reference in my grep.
- `backend/alembic/versions/0045_rmm_integration_kind.py` [advisory, 50%]: The downgrade fails outright when 'rmm' rows exist, because the new constraint is rejected against them.
- `frontend/src/pages/Integrations.tsx` [minor, 55%]: In ConnectForm, `useState` sets the default URL from `kind` only once. The form is mounted without a `key`, and its useState initial values are not reset. The "Address (https)" field has no format hint or validation. For `rmm`, the default is the bare string `https://`, which is not a usable address.
- `frontend/src/pages/Integrations.tsx` [major, 60%]: "Replace credentials" renders only the fields in CRED_FIELDS. For `rmm`, the Application ID URI is not shown. It can be edited at connect time but not afterward. The Test connection result also does not say which step failed (/healthz or the Integration-only read).
- `frontend/src/pages/Integrations.tsx` [minor, 65%]: The secret toggle button is always labelled "Show", even when the value is revealed. Only `aria-pressed` conveys the state. The "Turn off" danger button acts immediately with no confirmation. The "Show" button also has no accessible name tying it to its field, so several of them read identically.
- `frontend/src/pages/billing/Agreements.tsx` [minor, 50%]: The user-facing wording is "Your RMM reports N devices" and "Check the integration", with no indication of which RMM (NinjaOne or the custom RMM) supplied the count. The endpoint's response does not carry a source.
- `backend/tests/test_rmm_alerts.py (and test_rmm_alerts_api.py)` [major, 75%]: Neither test file mentions the rmm kind. Nothing checks that `rmm_alerts.due()` excludes `kind='rmm'` (`ALERT_POLL_KINDS`). Nothing checks that `request_alert_poll` and alert config on an rmm integration return Conflict. `_validate_alert_config` rejecting `alert*` keys for rmm is also untested.
- `backend/app/integrations/registry.py` [advisory, 50%]: F-006 is fixed. Line 18 now reads `ALERT_POLL_KINDS = ("ninjaone",)` with the space after `=`. I ran `ruff format --check` and `ruff check` on the file. Both passed. No defect remains, so this is not a real finding.

## Fixes Applied
- cycle 1: engineering-backend-architect on F-002 (partial); engineering-senior-developer on F-003, F-005 (done); checks 16/17 passed
- cycle 2: engineering-backend-architect on F-006 (done); checks 17/17 passed
- minor findings: engineering-backend-architect on F-001, F-004, F-001, F-006, F-008 (done); engineering-frontend-developer on F-002, F-005, F-009 (done); left as is: F-001 (SSRF, `_clean_url`): I chose the "document it" option, not a loopback/link-local block, because a self-hosted RMM may sit on a private address. That is a design call, so no new test. / F-008 (migration downgrade): not changed. Deleting rmm rows on rollback is a data decision for the owner. The comment in `0045_rmm_integration_kind.py` already states the limit. / I added no new tests for the GUID and registry changes. The existing tests still pass.; checks 17/17 passed, 3 file(s) changed

## Cycle Delta
- cycle 1: 2 out-of-domain finding(s) filtered (testing-qa-verification-specialist on backend, owner engineering-backend-architect; engineering-senior-developer on backend, owner engineering-backend-architect); see .planning/logs/authority-decisions-2026-12-19.log
- cycle 1: 3 must-fix, 2 suggestions, 11 deferred, 0 dropped (low confidence)
- cycle 2: 1 must-fix (resolved 3, new 1, unchanged 0), 0 suggestions, 0 deferred, 0 dropped (low confidence)
- cycle 3: 0 must-fix (resolved 1, new 0, unchanged 0), 0 suggestions, 1 deferred, 0 dropped (low confidence)

## Coverage
No coverage data found (looked for coverage/coverage-summary.json, coverage-summary.json, coverage/lcov.info, lcov.info, coverage.xml, coverage/cobertura-coverage.xml, coverage/coverage.xml, coverage.txt, coverage/coverage.txt). Advisory only: run the test suite with coverage to check review.coverage_thresholds.

## Security Review

**Verdict**: PASS — 0 unresolved CRITICAL/HIGH finding(s). Details: `SECURITY-REVIEW.md`.
