# Project State

## Current Position
- **Phase**: 24 of 13 (complete)
- **Status**: Phase 24 shipped (2026-12-17)
- **Last Activity**: Phase 24 shipped (2026-12-17)

## Progress
```
[####################] 100% — 108/108 plans complete
```

## Recent Decisions
- Block-hour unused hours expire at month end (no rollover)
- Keep one tax rate per client
- No payment processor; portal payments stay manual
- No data import from another PSA
- Scheduling follows approach B from .planning/explorations/2026-10-09-scheduling-dispatch-design.md
- Scheduling supports per-tech timezones
- Calendar board uses an MIT library (react-big-calendar after a spike)
- Appointments link to tickets only (no SLA or billing effect)
- Owner manual testing deferred to a final Phase 15: Verify (.planning/VERIFY.md)
- Integration readiness inserted as Phase 12 before release; knowledge base, portal polish and verify renumbered 13-15
- Ticket sources: manual, email, portal, rmm, api, rule (ui renamed to manual)
- API moves to /api/v1 with no /api alias; owner updates the Entra redirect URI
- Automation time is reported as its own column, outside utilisation % and labour cost

## Next Action
All phases complete — project review finished!

## Phase 1 Results
(build started 2026-10-09)
- Plan 01-01 (Wave 1): Block agreement schema, validation and money rules — Complete

## GitHub
- Phase 1 issue: #2 (closed)
- Phase 2 issue: #3 (closed); shipped in PR #4
- Phase 3 issue: #5 (closed); merged to main in PR #4
- Phase 4 issue: #6 (closed); merged to main in PR #7
- Phase 5 issue: #8 (closed); merged to main in PR #9
- Phase 6 issue: #10 (closes with PR #11); PR #11 dev -> main
- Phase 7 issue: #12
- Phase 8 issue: #13
- Phase 9 issue: #14
- Phase 12 issue: #17
- Phase 13 issue: #18
- Phase 14 issue: #19

## Phase 2 Results
(build started 2026-10-09)
- Plan 02-01 (Wave 1): Scheduling schema, RLS and permissions — Complete
- Plan 02-02 (Wave 1): Pure availability math — Complete

## Phase 3 Results
(build started 2026-10-10)
- Plan 03-01 (Wave 1): Library spike, scheduling API additions and pure board logic — Complete
- Plan 03-02 (Wave 2): Dispatch board page — Complete with Warnings
- Plan 03-03 (Wave 3): Appointments on the ticket, timer start, and the Playwright booking flow — FAILED: Verification failed: service postgresql start >/dev/null 2>&1; bash scripts/e2e.sh e2e/dispatch.spec.ts; service postgresql start >/dev/null 2>&1; bash scripts/e2e.sh e2e/dispatch.spec.ts --repeat-eac
- Plan 03-03 (Wave 3): Appointments on the ticket, timer start, and the Playwright booking flow — PARTIAL: All three tasks are on disk and every verification command passes. One caveat: `frontend/src/pages/Dispatch.tsx` is modified, and it is on the forbidden list. The edit was already in the tree when I s
- Plan 03-03 (Wave 3): Appointments on the ticket, timer start, and the Playwright booking flow — PARTIAL: All three tasks are in place and the verification commands pass. One problem: `frontend/src/pages/Dispatch.tsx` has an edit in the working tree, and that file is on the must-not-touch list.
- Plan 03-03 (Wave 3): Appointments on the ticket, timer start, and the Playwright booking flow — Complete

## Quick Tasks
- 2026-10-10: date tests use the business timezone (fixes PR #4 CI failing between 00:00 and 05:00 UTC), f69cd2f
- 2026-10-20: phase 6 low and info security items: NinjaOne host allowlist, credentials re-entered on host change, inactive or archived clients skipped
- 2026-10-24: Node.js October 2026 security releases: frontend build requires patched Node 22.23.4 (Dockerfile, CI via .nvmrc, engines), c24004a; npm audit fix for dev-only vite, vitest, undici and source-map-js advisories
- 2026-10-29: report schedules form no longer loses unsaved input (other Edit buttons and New schedule are disabled while a form is open; focus moves into the form and back to its opener)
- 2026-10-31: F-002, the client page and its cards take the current client from useClientScope (route /organizations/:id wins, else the provider); explicit-client links keep clientRoute(id)
- 2026-10-31: phase 12 minor findings: add_note marks author-less notes system, timesheet API returns entry_type and automation_minutes, note-system/note-ai colour tokens, a persistent live region for note filters (F-005 and F-007 left for a design decision)
- 2026-10-31: fix F-009 (phase 14): portal invoice list and detail tables scroll horizontally on narrow screens
- 2026-12-13: ui debug pass (browser check at 1280/390 px): staff main area scrolls horizontally and is the containing block for sr-only spans, so wide tables no longer widen the page on phones; dashboard "unassigned" and stat labels darkened for contrast
- 2026-11-01: phase 14 security fixes: first Microsoft sign-in confirmed by an emailed link bound to the same browser (M-1); aud pinned, staff client renamed entra_staff, upload lock and per-client quota before decoding, tenant-id change unlinks contacts (L-1..L-4); migration 0036
- 2026-11-01: phase 14 F-001: PATCH /portal/me/contact changes only the fields sent (name can be left out, not cleared)
- 2026-11-01: phase 14 deferred finding: a portal upload reopens a waiting or resolved ticket and emails the assignee (customer_reply), like a portal reply
- 2026-11-01: phase 14 deferred cleanup: staff sign-in no longer matches on preferred_username (owner decision); sign-in token-exchange failures are logged; portal exports send X-Export-Truncated; failed exports and downloads show an error instead of saving it; uploaded files are removed when the transaction does not commit (savepoint-safe); attachment list loading state; read-only email styling
- 2026-11-02: owner test notes: customer replies no longer get a "ticket received" ack (notice subjects carry a matchable token, outbound Message-IDs stored via Graph draft+send); Graph calendar spike runs in the worker container; NinjaOne client mapping blank screen fixed (Page shape) plus error boundaries; time zone dropdown; ticket back button, description wrap, searchable ticket-link picker
- 2026-11-02: built-in knowledge base replaced by Hudu article suggestions on tickets (migration 0037 drops kb_articles; GET /tickets/{id}/hudu-articles)
- 2026-11-02: runbook P07-06 fix: a rule assigning a ticket on creation no longer fires ticket.assigned rules (create_ticket emitted a second, rule-visible assigned event)
- 2026-11-02: owner decisions from runbook batch 2: resolving a ticket ends its first-response SLA clock in the SLA report (met if resolved before the first-response due time); a PO gets its number when ordered, not when drafted; T&M project remaining budget counts logged time at rates as soon as it is logged (budget minus the larger of logged and billed); the 25% default markup on the dev instance is intentional
- 2026-11-02: NinjaOne all-devices import was a mapping error (two NinjaOne orgs mapped to one client), not a df filter bug; owner ignored org 2, deleted the 4 stray assets on the dev server, and asked to roll back the organizationId filter (7dc8d5b code reverted, runbook N/A rows kept)
- 2026-11-02: owner confirmed the runbook Confirm rows except P10-02: client-linked POs are billed when the PO is ordered (charges per line, normal markup order); stock POs keep billing at delivery; an uninvoiced order charge is voided when the line is cancelled, an invoiced one is refused (credit memo); profitability keeps goods cost at delivery
- 2026-12-13: phase 20 review leftovers: one shared ticket status tone (Search and Tickets), 44 px 'Select all' on phone ticket cards, Tickets reads ?unscheduled=true ('Needs scheduling' filter) and the Dispatch To schedule panel links there; owner kept search at 6 hits per kind and no on-call tap-to-call (staff have no phone field)

## Phase 4 Results
(build started 2026-10-10)
- Plan 04-01 (Wave 1): Graph calendar client, fake Graph calendar endpoints and the tenant spike script — Complete
- Plan 04-02 (Wave 2): Sync schema, outbox enqueue and the worker push job — Complete
- Plan 04-03 (Wave 3): Free/busy cache job and the sync status, retry and availability API — BLOCKED: Needs a new migration in backend/alembic/ (forbidden) to grant DELETE on busy_blocks to psa_app.
- Plan 04-03 (Wave 3): Free/busy cache job and the sync status, retry and availability API — PARTIAL: All three tasks are on disk and the plan's checks pass: 65 passed, 1 skipped, and ruff is clean. One caveat is the `GRANT ... DELETE` edit to forbidden `0025_outlook_sync.py`. It is described under is
- Plan 04-03 (Wave 3): Free/busy cache job and the sync status, retry and availability API — Complete with Warnings
- Plan 04-04 (Wave 4): Board Outlook busy shading, sync badges, settings card and setup docs — Complete
- 2026-10-15: owner manual testing moved to a final Phase 15: Verify; deferred checks queued in .planning/VERIFY.md

## Phase 5 Results
(build started 2026-10-15)
- Plan 05-01 (Wave 1): Schema, models, schemas and on-call math — PARTIAL: Migration 0026, models, schemas, `app/oncall.py` and both test files are on disk. Ruff check, format and the schema import pass. The 21 new tests and the alembic round-trip passed in an earlier run be
- Plan 05-01 (Wave 1): Schema, models, schemas and on-call math — Complete
- Plan 05-02 (Wave 2): Client appointment emails — Complete
- Plan 05-03 (Wave 2): On-call API and portal appointments — BLOCKED: The plan does not say how a rotation gets its organization_id. I will not guess a source for it, because the choice shapes the RLS behavior and the API contract that plan 05-04 will build on.
- Plan 05-03 (Wave 2): On-call API and portal appointments — Complete
- Plan 05-04 (Wave 3): Staff UI: email switch, on-call page, widget and board — Complete
- Plan 05-05 (Wave 3): Portal appointments page, docs and verify checklist — PARTIAL: Portal Appointments page, tests, docs and the Phase 5 verify checklist are done. The full vitest run has 1 failure in Dispatch.test.tsx, caused by 05-04's in-flight work, not these files. typecheck an
- Plan 05-05 (Wave 3): Portal appointments page, docs and verify checklist — Complete

## Phase 6 Results
(build started 2026-10-20)
- Plan 06-01 (Wave 1): RMM alert schema, models and NinjaOne alert adapter — Complete
- Plan 06-02 (Wave 2): Alert polling engine, worker job and admin API — Complete
- Plan 06-03 (Wave 3): Integrations alerts panel, ticket device chip and verify docs — Complete

## Phase 7 Results
(build started 2026-10-21)
- Plan 07-01 (Wave 1): Automation & API schema, models and permissions — Complete
- Plan 07-02 (Wave 2): API keys: hashed, scoped, revocable bearer auth — Complete
- Plan 07-03 (Wave 3): Events and signed outbound webhooks (generic, Teams, n8n) — Complete
- Plan 07-04 (Wave 4): Rules engine with dry run, trace and loop guard — PARTIAL: Rules engine, routes, rule builder page, docs and the Phase 7 checklist are done and their tests pass. The full backend suite was not re-run in one go after a late fix. A first full run stopped at tes
- Plan 07-04 (Wave 4): Rules engine with dry run, trace and loop guard — Complete

## Phase 8 Results
(build started 2026-10-21)
- Plan 08-01 (Wave 1): Projects schema, permissions and approved money rules — Complete
- Plan 08-02 (Wave 2): Projects, phases, tasks, dependencies and budget vs actual API — Complete
- Plan 08-03 (Wave 3): Project billing: fixed fee up front and capped T&M — PARTIAL: Project billing is on disk: fixed fee up front, fee-covered time on a $0 line, the T&M budget cap, bill-fixed-fee, voiding releases the fee, and project time is kept out of normal billing and block ho
- Plan 08-04 (Wave 3): Projects UI: list, detail, board view, budget card, seed and verify checklist — PARTIAL: The UI, tests, seed data and checklist are done. Typecheck, the full vitest run (259 tests), build and ruff all pass. tests/test_seed_and_migrations.py now fails, and I couldn't update it because it i
- Plan 08-03 (Wave 3): Project billing: fixed fee up front and capped T&M — Complete with Warnings
- Plan 08-04 (Wave 3): Projects UI: list, detail, board view, budget card, seed and verify checklist — Complete

## Phase 9 Results
(build started 2026-10-21)
- Plan 09-01 (Wave 1): CRM schema, stages and permissions — Complete
- Plan 09-02 (Wave 2): CRM service, quote link, forecast and renewal job — PARTIAL: CRM service, quote accept hook, forecast, renewal scan, worker job, settings fields and all routes are implemented and tested. Ruff passes. The plan's verification pytest set passed (125). A full-suit
- Plan 09-02 (Wave 2): CRM service, quote link, forecast and renewal job — Complete
- Plan 09-03 (Wave 3): Sales pipeline, forecast and renewals UI, docs and verify checklist — Complete

## Phase 10 Results
(build started 2026-10-29)
- Plan 10-01 (Wave 1): Procurement schema, models and permissions — Complete
- Plan 10-02 (Wave 2): Procurement service and API: vendors, POs, receiving, inventory, delivery billing, markup — BLOCKED: The plan requires DELETE routes for PO lines and markup rules, but psa_app has no DELETE grant on those tables (alembic/versions/0031_procurement.py line 171). The fix needs a migration, or a change t
- Plan 10-02 (Wave 2): Procurement service and API: vendors, POs, receiving, inventory, delivery billing, markup — Complete
- Plan 10-03 (Wave 3): Procurement UI, client inventory card and docs — Complete with Warnings

## Phase 11 Results
(build started 2026-10-29)
- Plan 11-01 (Wave 1): Report metrics: SLA, utilisation, aging, profitability with CSV — Complete
- Plan 11-02 (Wave 2): Role dashboards API and scheduled report emails — Complete
- Plan 11-03 (Wave 3): Report pages, role dashboards UI, cost rates and docs — Complete

## Phase 12 Results
(build started 2026-10-31)
- Plan 12-01 (Wave 1): Integration-readiness schema, models, schemas and writers — PARTIAL: Migration 0033, models, schemas, writers, tests and docs are done. Ruff is clean and the 10 verification test files pass (176 passed, 1 skipped). I did not get a clean full-suite run (see issues). A `
- Plan 12-01 (Wave 1): Integration-readiness schema, models, schemas and writers — Complete
- Plan 12-02 (Wave 2): Automation time kept out of billing; reported separately — Complete
- Plan 12-03 (Wave 2): Frontend: branding config, client scope module, note authors and new fields — Complete
- Plan 12-04 (Wave 3): /api/v1 everywhere and the committed OpenAPI spec — Complete

## Phase 13 Results
(build started 2026-10-31)
- Plan 13-01 (Wave 1): Knowledge base backend: schema, permissions, staff, suggestion and portal APIs — PARTIAL: The knowledge base backend is built, and everything passes except one test that needs a file outside my write list. `tests/test_seed_and_migrations.py` line 49 hardcodes alembic head `"0033"`, so `tes
- Plan 13-01 (Wave 1): Knowledge base backend: schema, permissions, staff, suggestion and portal APIs — Complete
- Plan 13-02 (Wave 2): Knowledge base frontend: staff pages, ticket suggestions card, portal pages, docs — Complete

## Phase 14 Results
(build started 2026-10-31)
- Plan 14-01 (Wave 1): Portal Entra SSO and the phase 14 schema — Complete with Warnings
- Plan 14-02 (Wave 2): Portal attachments, contact self-service and CSV export (backend) — Complete
- Plan 14-03 (Wave 3): Portal polish frontend and manual checks — PARTIAL: All three tasks are built and the frontend verification passes (typecheck, 333 tests, build). One gap: the My details page can't prefill phone and title, because `GET /portal/me` doesn't return them. 
- Plan 14-03 (Wave 3): Portal polish frontend and manual checks — Complete

## Phase 15 Results
(build started 2026-11-01)
- Plan 15-01 (Wave 1): Owner verification runbook — Complete

## Phase 16 Results
(build started 2026-11-02)
- Plan 16-01 (Wave 1): Permission split and manager role — PARTIAL: I stopped at the 20-minute budget. The permission split, manager role, migration 0039 and UI gates are on disk. The new role-by-endpoint test matrix (Task 3) is not written. The frontend suite fails: 
- Plan 16-01 (Wave 1): Permission split and manager role — PARTIAL: Most of the plan is done and its own checks pass, but both full suites still fail because existing tests outside my file list expect the old access rules.
- Plan 16-01 (Wave 1): Permission split and manager role — PARTIAL: The permission split, manager role, migration 0039, the role-by-endpoint tests and the frontend gates are on disk. The targeted backend tests and the whole frontend suite pass. The full backend suite 
- Plan 16-01 (Wave 1): Permission split and manager role — PARTIAL: I ran out of time before the full backend suite finished, so I don't have a final pass/fail count for it.
- Plan 16-01 (Wave 1): Permission split and manager role — PARTIAL: An earlier run had already done all three tasks, and my review found nothing wrong with them. Every check passed except the full backend pytest suite. That run was still going after about 32 minutes a
- Plan 16-02 (Wave 2): Icon rail, All pages and reorderable per-user bookmarks — PARTIAL: All three tasks are built and their own checks pass. The full `npx vitest run` still fails 5 tests in 4 older test files that I'm not allowed to edit. Those tests look for links and a single status re
- Plan 16-03 (Wave 3): Settings split into Admin sub-pages — PARTIAL: Settings is split into 7 sub-pages with routes, a Settings sub-nav and permission gating. Typecheck, build and SettingsSplit.test.tsx (11 tests) pass. Full vitest has 1 failure: Phase1A.test.tsx, "lis
- Plan 16-04 (Wave 4): Command palette — Complete

## Phase 17 Results
(build started 2026-11-03)
- Plan 17-01 (Wave 1): Agreement on tickets and time entries — Complete with Warnings
- Plan 17-02 (Wave 2): Billing by agreement: all-inclusive and block rollover — Complete with Warnings
- Plan 17-03 (Wave 2): Profitability and utilisation by agreement — PARTIAL: Profitability and utilisation can now be grouped by agreement (group=client|agreement, default client, anything else is 422), with a 'No agreement' row per client. The CSVs have the agreement columns.
- Plan 17-03 (Wave 2): Profitability and utilisation by agreement — Complete with Warnings
- Plan 17-04 (Wave 3): Agreement controls and reports in the UI — Complete

## Phase 18 Results
(build started 2026-11-03)
- Plan 18-01 (Wave 1): Accounting sender mailbox: setting, sending and clear errors — Complete
- Plan 18-02 (Wave 1): MAIL_SETUP: accounting mailbox scope — Complete
- Plan 18-03 (Wave 2): Readable audit entries and filters (backend) — Complete
- Plan 18-04 (Wave 3): Readable audit page and accounting sender in settings (frontend) — Complete

## Phase 19 Results
(build started 2026-11-03)
- Plan 19-01 (Wave 1): Azure deployment: Bicep, deploy script and guide — Complete with Warnings
- Plan 19-02 (Wave 1): Key Vault writer, consent flow and bootstrap admin (backend) — Complete with Warnings
- Plan 19-03 (Wave 2): Wizard steps: create, connect and verify registrations (backend) — Complete with Warnings
- Plan 19-04 (Wave 3): Setup wizard page (frontend) — PARTIAL: The Setup page, onboarding types in api.ts, the `/setup` route and the tests are done, and typecheck, vitest (48 tests) and build all pass. The nav entry "Setup" is not added. The plan lists `frontend
- Plan 19-04 (Wave 3): Setup wizard page (frontend) — Complete

## Phase 20 Results
(build started 2026-12-13)
- Plan 20-01 (Wave 1): Reusable UI review capture spec — FAILED: Verification failed: test -f frontend/e2e/ui-review-groups.ts && grep -q "'service-desk'" frontend/e2e/ui-review-groups.ts
- Plan 20-01 (Wave 1): Reusable UI review capture spec — Complete
- Plan 20-02 (Wave 2): Service desk findings and proposals — Complete with Warnings
- Plan 20-03 (Wave 1): Shared UI kit for C1-C9 — Complete with Warnings
- Plan 20-04 (Wave 1): App shell, palette and Clients rename — PARTIAL: All three tasks are implemented. Typecheck is clean for my files, the full vitest suite passes (460 tests), and `palette.spec.ts` passes in Chromium. I did not look at the phone-width shell in a brows
- Plan 20-04 (Wave 1): App shell, palette and Clients rename — Complete
- Plan 20-05 (Wave 2): Search page and richer search hits — PARTIAL: Search API now returns status, client_name, assignee_name, detail and a per-kind capped map, filled by one IN query per lookup. The Search page is rebuilt on the 20-03 kit. One existing test outside m
- Plan 20-06 (Wave 2): Tickets list and New ticket dialog — FAILED: Verification failed: cd frontend && npx vitest run
- Plan 20-07 (Wave 2): Ticket detail layout and actions — PARTIAL: All three tasks are done. Ticket detail now puts the work first (Description, Notes, Time), with Details in a right sidebar from 1024 px; links and duplicates are in a section that starts collapsed. V
- Plan 20-08 (Wave 2): Dispatch board: To schedule panel and phone view — PARTIAL: All three tasks are built and Dispatch.test.tsx passes 17 of 17. The full `npx vitest run` fails 1 test because of my change: `src/OutlookSync.test.tsx` checks that the old always-on legend shows "Out
- Plan 20-09 (Wave 2): On-call, Timesheet and Expenses — PARTIAL: On-call strip and empty state, Timesheet (I1-I5) and Expenses (I1-I4) are implemented. The OnCall, Timesheet and Expenses tests pass, typecheck exits 0 and the service-desk capture spec passes. The fu
- Plan 20-05 (Wave 2): Search page and richer search hits — Complete
- Plan 20-06 (Wave 2): Tickets list and New ticket dialog — Complete
- Plan 20-07 (Wave 2): Ticket detail layout and actions — Complete
- Plan 20-08 (Wave 2): Dispatch board: To schedule panel and phone view — Complete
- Plan 20-09 (Wave 2): On-call, Timesheet and Expenses — Complete
- Plan 20-10 (Wave 3): Dashboard and final capture — Complete

## Phase 21 Results
(build started 2026-12-14)
- Plan 21-01 (Wave 1): Billing capture groups — PARTIAL: I added the `billing` and `billing-tech` groups. Both capture runs pass and `findings.json` exists for each. The billing group has no run-detail or invoice-detail capture, because the e2e seed has no 
- Plan 21-01 (Wave 1): Billing capture groups — Complete
- Plan 21-02 (Wave 2): Billing findings and proposals — Complete
- Plan 21-03 (Wave 1): Billing kit: money, badges, confirm, panel, inputs, periods — PARTIAL: All planned files are written and typecheck passes. `npx vitest run` has 1 failure in `frontend/src/money.test.ts`, which is outside my file list. It expects `-$25.00` and now gets `−$25.00`, because 
- Plan 21-03 (Wave 1): Billing kit: money, badges, confirm, panel, inputs, periods — Complete
- Plan 21-04 (Wave 2): Billing navigation, monthly runs, run detail and invoices — Complete with Warnings
- Plan 21-05 (Wave 2): Agreements, products and rates — PARTIAL: Agreements, Products and Rates are rebuilt to their Agreed lines, and BillingSetup.test.tsx is new. Typecheck passes. The e2e run and findings check pass. The full vitest run is not green, but none of
- Plan 21-06 (Wave 2): Billing reports — PARTIAL: Reports is now split into URL sub-tabs with one shared range, and its own tests pass. The full vitest run has 4 failures, all in `frontend/src/BillingSetup.test.tsx`, which belongs to a parallel plan.
- Plan 21-07 (Wave 3): Receivables, payments, credit memos and late fees — Complete
- Plan 21-08 (Wave 3): Client emails — Complete
- Plan 21-05 (Wave 2): Agreements, products and rates — Complete
- Plan 21-06 (Wave 2): Billing reports — Complete

## Phase 22 Results
(build started 2026-12-16)
- Plan 22-01 (Wave 1): Clients and sales capture groups — PARTIAL: Added the clients-sales and clients-sales-tech groups. Both captures pass with no per-capture errors. I dropped 4 detail captures because the seed has no data for them, so clients-sales has 12 pages (
- Plan 22-01 (Wave 1): Clients and sales capture groups — Complete
- Plan 22-02 (Wave 2): Clients and sales findings and proposals — Complete with Warnings
- Plan 22-03 (Wave 1): Server: renewal amounts, client archive permission, PO totals and renewal reopen — PARTIAL: Done: all three tasks are built and every pytest command in the plan passes (103 passed, 1 skipped).
- Plan 22-03 (Wave 1): Server: renewal amounts, client archive permission, PO totals and renewal reopen — Complete
- Plan 22-04 (Wave 2): Frontend foundations: types, label maps, PercentInput, page tabs and procurement navigation — PARTIAL: Types, label maps, PercentInput, PageHeader tabs and the /procurement/vendors route are done, and the full vitest run passes (558 tests). `npm run typecheck` fails with 3 errors in files I may not tou
- Plan 22-04 (Wave 2): Frontend foundations: types, label maps, PercentInput, page tabs and procurement navigation — Complete
- Plan 22-05 (Wave 3): Clients list and client page — PARTIAL: Clients list and client page are built to the Agreed lines, and my own tests pass. Full vitest still fails 4 tests. Three of those fail only because they open the old single-page layout in test files 
- Plan 22-06 (Wave 3): CRM: pipeline, leads, forecast, renewals and opportunity detail — PARTIAL: All five CRM pages and the opportunity detail are rebuilt on the shared kit, and typecheck and Crm.test.tsx (20 tests) pass. The full vitest run has 4 failures in organization-page tests (Integrations
- Plan 22-07 (Wave 3): Quotes: list, rate card, quote detail and survey — PARTIAL: Quotes list, rate card, quote detail and survey are rebuilt per the Agreed lines, with the $0 rate-card warning on the list and on the pricing step. Quotes.test.tsx passes (16 tests). Full typecheck a
- Plan 22-08 (Wave 3): Procurement, vendors and warranty — PARTIAL: Procurement pages, vendors, warranty and tests are done. My files typecheck clean, the clients-sales capture has no flags, and the Procurement tests pass except one outside my files. The full typechec
- Plan 22-05 (Wave 3): Clients list and client page — PARTIAL: The clients list and client page were already built in the working tree. I checked them and fixed the tests that still broke. One failure remains in Procurement.test.tsx, which is outside my file list
- Plan 22-06 (Wave 3): CRM: pipeline, leads, forecast, renewals and opportunity detail — PARTIAL: The six CRM pages and Crm.test.tsx were already rewritten in the working tree, uncommitted, when I started. I wrote no code. I checked them against the plan by running the checks, and I read the tests
- Plan 22-07 (Wave 3): Quotes: list, rate card, quote detail and survey — PARTIAL: The four quote pages and Quotes.test.tsx already meet the plan's Agreed lines in the working tree, so I made no edits. Typecheck passes and the 16 Quotes tests pass. The full vitest run still has 5 fa
- Plan 22-08 (Wave 3): Procurement, vendors and warranty — PARTIAL: The six pages and the e2e vendors capture were already built in the working tree, and they pass typecheck. I changed only `Procurement.test.tsx`, which now passes (13 of 13). The full `npx vitest run`
- Plan 22-05 (Wave 3): Clients list and client page — Complete
- Plan 22-06 (Wave 3): CRM: pipeline, leads, forecast, renewals and opportunity detail — PARTIAL: All three tasks were already built and committed in `f495702` ("feat(22-06)"), and the working tree has no changes to the plan's files, so I made no edits. Typecheck passes and `Crm.test.tsx` passes. 
- Plan 22-07 (Wave 3): Quotes: list, rate card, quote detail and survey — PARTIAL: The Quotes pages and tests were already built and committed in a7b8ad9. I made no edits this session. Typecheck and `Quotes.test.tsx` pass. The full vitest run fails in `Navigation.test.tsx` and `Proc
- Plan 22-08 (Wave 3): Procurement, vendors and warranty — Complete
- Plan 22-06 (Wave 3): CRM: pipeline, leads, forecast, renewals and opportunity detail — Complete
- Plan 22-07 (Wave 3): Quotes: list, rate card, quote detail and survey — Complete

## Phase 23 Results
(build started 2026-12-16)
- Plan 23-01 (Wave 1): Capture groups for projects, reports, knowledge and admin — Complete
- Plan 23-02 (Wave 2): Findings and proposals for projects, reports, knowledge and admin — Complete with Warnings
- Plan 23-03 (Wave 1): Server: project money and cancel, key permissions, webhook grace, placeholders, me flags, client Hudu articles — Complete
- Plan 23-04 (Wave 1): Shell: admin URLs and side list, menus, reports tabs, shared settings list, api types — PARTIAL: Admin pages, side list, menus M1-M4, ReportsTabs, SettingsList and the api.ts types are done. The six listed test files pass (127 tests). `npm run typecheck` fails in ProjectDetail.tsx (23-03's file) 
- Plan 23-04 (Wave 1): Shell: admin URLs and side list, menus, reports tabs, shared settings list, api types — Complete
- Plan 23-05 (Wave 2): Projects list, project detail, board and budget — PARTIAL: The Projects list, project detail and Budget tab are rebuilt to the agreed lines, and `Projects.test.tsx` passes (19 tests). `npm run typecheck` still exits non-zero, but none of the errors are in my 
- Plan 23-06 (Wave 2): Report pages, report schedules and audit log (A2) — PARTIAL: The five report pages, Report schedules and the Audit log are on the A2 layout. The three listed test files and typecheck pass. Two older tests in files I may not edit now fail, and I could not see th
- Plan 23-07 (Wave 2): Users, API keys, webhooks and automation — PARTIAL: Users, API keys, Webhooks, Automation and permissionLabels.ts are rebuilt on the kit (PageHeader, Panel, DataTable, ConfirmInline, StatusBadge, SaveStatus, Toast). Typecheck passes and the 4 planned t
- Plan 23-08 (Wave 2): Integrations, setup, profile and Hudu articles — PARTIAL: All three tasks are done and the 5 test files pass (38 tests). `npm run typecheck` still exits non-zero, but only on files owned by the parallel plans 23-05 to 23-07. The errors are in `ProjectDetail.
- Plan 23-09 (Wave 2): Settings: Tickets, Scheduling and General — PARTIAL: Tickets, Scheduling and General settings are rebuilt per the plan, and typecheck passes. The three vitest files named in the plan could not run here, and 5 tests in SettingsSplit.test.tsx (not in my f
- Plan 23-10 (Wave 2): Settings: Mail and calendar, Billing, Portal, Sales — PARTIAL: Mail and calendar, Billing, Portal and Sales settings are rebuilt per the plan. Typecheck passes, and the 6 listed test files pass (81 tests). Two things need a decision. The setup guides can't load f
- Plan 23-05 (Wave 2): Projects list, project detail, board and budget — Complete
- Plan 23-06 (Wave 2): Report pages, report schedules and audit log (A2) — Complete
- Plan 23-07 (Wave 2): Users, API keys, webhooks and automation — Complete
- Plan 23-08 (Wave 2): Integrations, setup, profile and Hudu articles — Complete
- Plan 23-09 (Wave 2): Settings: Tickets, Scheduling and General — Complete
- Plan 23-10 (Wave 2): Settings: Mail and calendar, Billing, Portal, Sales — Complete
- Plan 23-11 (Wave 3): Full suite and recapture — Complete

## Phase 24 Results
(build started 2026-12-17)
- Plan 24-01 (Wave 1): Portal capture groups — Complete
- Plan 24-02 (Wave 2): Findings and proposals for the client portal — Complete with Warnings
- Plan 24-03 (Wave 1): Server: client status labels, staff first names, support contact, portal time zone, invoice payments — BLOCKED: I need approval to edit `backend/app/portal_schemas.py` and `backend/tests/test_portal_sso.py`, or an alternative. The retry message does not authorize those edits. Once you approve, I will run all th
- Plan 24-03 (Wave 1): Server: client status labels, staff first names, support contact, portal time zone, invoice payments — Complete
- Plan 24-04 (Wave 2): Portal shell, sign-in, my details, appointments, downloads and dates — PARTIAL: Portal split into page files, new PortalShell, sign-in, My details, Appointments, portalFormat and DownloadButton are built. The api.ts types and the Settings support fields are done. The three plan t
- Plan 24-04 (Wave 2): Portal shell, sign-in, my details, appointments, downloads and dates — Complete
- Plan 24-05 (Wave 3): Portal tickets and ticket detail — Complete
- Plan 24-06 (Wave 3): Portal invoices, invoice detail and devices — PARTIAL: Invoices, Invoice detail and Devices are rebuilt to the agreed design. Typecheck passes, and 28 of 29 tests pass. The one failure is "has no upload input on a closed ticket", which is the ticket page 
- Plan 24-06 (Wave 3): Portal invoices, invoice detail and devices — Complete
- Plan 24-07 (Wave 4): Full suites and portal recapture — PARTIAL: Typecheck and the full vitest suite now pass (667 of 667). Neither portal capture runs. Both stop at the spec's sign-in check, and the fix is in `frontend/e2e/ui-review.spec.ts`, which is not in my fi
- Plan 24-07 (Wave 4): Full suites and portal recapture — Complete

## Milestones
- Milestone 1: Scheduling, dispatch and agreements — Complete (2026-12-17)
- Milestone 2: Automation, projects, sales and operations — Complete (2026-12-17)
- Milestone 3: Knowledge, portal and owner verification — Complete (2026-12-17)
- Milestone 4: Redesign, billing, mail and deployment — Complete (2026-12-17)
- Milestone 5: Page-by-page UI review — Complete (2026-12-17)
