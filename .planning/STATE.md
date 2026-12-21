# Project State

## Current Position
- **Phase**: 31 of 32 (complete)
- **Status**: Phase 31 shipped (2026-12-19)
- **Last Activity**: Phase 31 shipped (2026-12-19)

## Progress
```
[####################] 100% — 130/130 plans complete
```

## Recent Decisions
- Technician RMM tokens: one-time consent plus refresh-token redemption instead of a jwt-bearer on-behalf-of exchange (owner, 2026-12-19)
- RMM integration follows approach B (design 2026-12-18): backend proxy, on-behalf-of tokens, Milestones 6-7
- Keep NinjaOne; generalize integrations per kind
- RMM events by signed webhook; PSA pushes technician scoping; technician refresh tokens stored encrypted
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
Run `/triad:plan 32` to plan Phase 32: RMM admin pages

## Phase 1 Results — Archived
See .planning/milestones/MILESTONE-1.md and .planning/archive/milestone-1/01-block-hour-retainer-agreements/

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
- Phase 25 issue: #25
- Phase 26 issue: #26
- Phase 27 issue: #27
- Phase 28 issue: #28
- Phase 29 issue: #29
- Phase 30 issue: #30
- Phase 31 issue: #31
- Phase 32 issue: #32

## Phase 2 Results — Archived
See .planning/milestones/MILESTONE-1.md and .planning/archive/milestone-1/02-scheduling-availability-appointments/

## Phase 3 Results — Archived
See .planning/milestones/MILESTONE-1.md and .planning/archive/milestone-1/03-dispatch-board/

## Quick Tasks
- 2026-12-20: NinjaOne deprecated: the Integrations page no longer offers a new NinjaOne connection (an existing one stays visible, labelled deprecated); docs note; full removal backlogged
- 2026-12-20: RMM fixes #39 #41 #42 #43, partial #40: shell resends its size on the first frame and shows "Waiting for the device…" until output, with a 20 s no-response hint; revoked/suspect-clone/rejected device chips; RMM assets retire when the agent is revoked or missing; restoring a client re-pushes technicians (clients push first)
- 2026-12-20: key registration reads the RMM's real begin response (flat user_id_b64url/user_name/user_display_name, numeric pub_key_cred_params, timeout_ms); the keys page shows the browser's error message
- 2026-12-20: RMM connect requests the profile scope (Entra ID token then carries oid; was identity_mismatch); technician-clients push sends psa_company_ids as strings (RMM 422 on numbers)
- 2026-12-20: All pages sections are collapsible drop-downs, collapsed by default
- 2026-12-19: Shell socket URL must stay on the RMM origin (SEC LOW, Phase 31 security review)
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

## Phase 4 Results — Archived
See .planning/milestones/MILESTONE-1.md and .planning/archive/milestone-1/04-outlook-push-freebusy/

## Phase 5 Results — Archived
See .planning/milestones/MILESTONE-1.md and .planning/archive/milestone-1/05-client-confirmations-on-call/

## Phase 6 Results — Archived
See .planning/milestones/MILESTONE-2.md and .planning/archive/milestone-2/06-rmm-alerts-to-tickets/

## Phase 7 Results — Archived
See .planning/milestones/MILESTONE-2.md and .planning/archive/milestone-2/07-automation-api/

## Phase 8 Results — Archived
See .planning/milestones/MILESTONE-2.md and .planning/archive/milestone-2/08-projects-project-billing/

## Phase 9 Results — Archived
See .planning/milestones/MILESTONE-2.md and .planning/archive/milestone-2/09-crm-renewals/

## Phase 10 Results — Archived
See .planning/milestones/MILESTONE-2.md and .planning/archive/milestone-2/10-procurement-inventory/

## Phase 11 Results — Archived
See .planning/milestones/MILESTONE-2.md and .planning/archive/milestone-2/11-reporting-dashboards/

## Phase 12 Results — Archived
See .planning/milestones/MILESTONE-2.md and .planning/archive/milestone-2/12-integration-readiness/

## Phase 13 Results — Archived
See .planning/milestones/MILESTONE-3.md and .planning/archive/milestone-3/13-knowledge-base/

## Phase 14 Results — Archived
See .planning/milestones/MILESTONE-3.md and .planning/archive/milestone-3/14-portal-polish/

## Phase 15 Results — Archived
See .planning/milestones/MILESTONE-3.md and .planning/archive/milestone-3/15-verify-owner-manual-testing/

## Phase 16 Results — Archived
See .planning/milestones/MILESTONE-4.md and .planning/archive/milestone-4/16-front-end-redesign-navigation-and-layout/

## Phase 17 Results — Archived
See .planning/milestones/MILESTONE-4.md and .planning/archive/milestone-4/17-agreement-billing-and-profitability/

## Phase 18 Results — Archived
See .planning/milestones/MILESTONE-4.md and .planning/archive/milestone-4/18-accounting-mail-and-readable-audit-log/

## Phase 19 Results — Archived
See .planning/milestones/MILESTONE-4.md and .planning/archive/milestone-4/19-azure-deployment-and-onboarding-wizard/

## Phase 20 Results — Archived
See .planning/milestones/MILESTONE-5.md and .planning/archive/milestone-5/20-ui-review-daily-service-desk/

## Phase 21 Results — Archived
See .planning/milestones/MILESTONE-5.md and .planning/archive/milestone-5/21-ui-review-billing-and-finance/

## Phase 22 Results — Archived
See .planning/milestones/MILESTONE-5.md and .planning/archive/milestone-5/22-ui-review-clients-and-sales/

## Phase 23 Results — Archived
See .planning/milestones/MILESTONE-5.md and .planning/archive/milestone-5/23-ui-review-projects-reports-knowledge-and-admin/

## Phase 24 Results — Archived
See .planning/milestones/MILESTONE-5.md and .planning/archive/milestone-5/24-ui-review-client-portal/

## Milestones
- Milestone 1: Scheduling, dispatch and agreements — Archived (2026-12-17)
- Milestone 2: Automation, projects, sales and operations — Archived (2026-12-17)
- Milestone 3: Knowledge, portal and owner verification — Archived (2026-12-17)
- Milestone 4: Redesign, billing, mail and deployment — Archived (2026-12-17)
- Milestone 5: Page-by-page UI review — Archived (2026-12-17)
- Milestone 6: RMM sync and alerts — Complete (2026-12-21)
- Milestone 7: Operate the RMM from the PSA — Complete (2026-12-21)

## Phase 25 Results
(build started 2026-12-19)
- Plan 25-01 (Wave 1): 'rmm' integration kind with Entra app-token adapter — PARTIAL: The 'rmm' kind, RmmClient adapter with Entra app token, extra CA support and per-kind validation are all implemented. All verification passes except one test in a file outside my write list. tests/tes
- Plan 25-01 (Wave 1): 'rmm' integration kind with Entra app-token adapter — FAILED: Verification failed: grep -q "'rmm'" backend/app/integrations/registry.py
- Plan 25-01 (Wave 1): 'rmm' integration kind with Entra app-token adapter — Complete
- Plan 25-02 (Wave 2): Generalize NinjaOne-only paths per integration kind — PARTIAL: All three tasks are implemented and their tests pass. Asset sync now uses source 'rmm' for every kind in RMM_KINDS, the merge order puts the custom RMM ahead of NinjaOne (Hudu still wins for network g
- Plan 25-03 (Wave 2): Integrations UI: Custom RMM and device-count banner — Complete
- Plan 25-01 (Wave 1): 'rmm' integration kind with Entra app-token adapter — Complete
- Plan 25-02 (Wave 2): Generalize NinjaOne-only paths per integration kind — PARTIAL: All three tasks are on disk. Most of the code was already there from the earlier attempt; this run fixed the tests that attempt left broken.
- Plan 25-03 (Wave 2): Integrations UI: Custom RMM and device-count banner — Complete
- Plan 25-01 (Wave 1): 'rmm' integration kind with Entra app-token adapter — Complete
- Plan 25-02 (Wave 2): Generalize NinjaOne-only paths per integration kind — Complete
- Plan 25-03 (Wave 2): Integrations UI: Custom RMM and device-count banner — Complete

## Phase 26 Results
(build started 2026-12-19)
- Plan 26-01 (Wave 1): RMM push outbox with client and site push — Complete
- Plan 26-02 (Wave 2): Technician scoping push, reconcile and failure display — Complete
- Plan 26-03 (Wave 2): RMM devices into PSA assets — Complete

## Phase 27 Results
(build started 2026-12-19)
- Plan 27-01 (Wave 1): Signed webhook receiver, replay table and secret rotation — PARTIAL: Built all three tasks. The signed webhook receiver, the replay table at head 0047 and the secret rotation all work. All 94 tests in the plan's five files pass, and ruff check passes. Two checks still 
- Plan 27-01 (Wave 1): Signed webhook receiver, replay table and secret rotation — Complete
- Plan 27-02 (Wave 2): RMM offline alerts to tickets, clear re-check and settings UI — PARTIAL: Webhook event handling, the get_device fetch, the worker re-check, alert settings for rmm and the Custom RMM UI are done. One existing test in a file I may not edit now fails, and the Poll now button 
- Plan 27-02 (Wave 2): RMM offline alerts to tickets, clear re-check and settings UI — Complete

## Phase 28 Results
(build started 2026-12-19)
- Plan 28-01 (Wave 1): Permissions, encrypted token store and token service — PARTIAL: All 3 tasks are implemented and 71 tests pass. The ruff check still fails, but only on one line in backend/app/rmm_webhooks.py, a file I did not touch and may not edit. It is the only failure.
- Plan 28-01 (Wave 1): Permissions, encrypted token store and token service — Complete
- Plan 28-02 (Wave 2): Connect-to-RMM consent flow — Complete with Warnings
- Plan 28-03 (Wave 3): Permission-gated RMM proxy — Complete

## Phase 29 Results
(build started 2026-12-19)
- Plan 29-01 (Wave 1): RMM site ids, context and device-to-PSA endpoints — Complete
- Plan 29-02 (Wave 2): RMM nav, device list and device page — Complete
- Plan 29-03 (Wave 3): Enrollment page and device approve, reject and revoke — Complete

## Phase 30 Results
(build started 2026-12-19)
- Plan 30-01 (Wave 1): Ticket-linked action runs, automation time and catalog access — Complete with Warnings
- Plan 30-02 (Wave 1): Device actions, action runs, scans and bulk actions — Complete
- Plan 30-03 (Wave 2): Ticket RMM runs card and asset link — Complete with Warnings
- Plan 30-03 (Wave 2): Ticket RMM runs card and asset link — PARTIAL: The ticket card, the asset link, the `api.ts` helpers and the tests were already on disk, and I re-verified them. tsc, vitest and the build all pass. The `triad:ui-debug` browser check at 1280 and 390
- Plan 30-03 (Wave 2): Ticket RMM runs card and asset link — PARTIAL: The ticket card, asset link, API helpers and tests were already on disk when I started, and I changed nothing. tsc, vitest and the build all pass. I did not run the triad:ui-debug browser check at 128

## Phase 31 Results
(build started 2026-12-19)
- Plan 31-01 (Wave 1): Shell and key proxy routes, recording pass-through, ws_base and CSP — Complete with Warnings
- Plan 31-02 (Wave 1): WebAuthn helpers and hardware-key registration page — PARTIAL: The WebAuthn helpers, the /rmm/keys page, the nav item and the route are done. tsc, webauthn.test.ts and RmmKeys.test.tsx pass. Navigation.test.tsx fails, so the plan's verify command fails overall. I
- Plan 31-02 (Wave 1): WebAuthn helpers and hardware-key registration page — Complete
- Plan 31-03 (Wave 2): Shell dialog, xterm terminal and recordings on the device page — Complete with Warnings

## Phase 32 Results
(build started 2026-12-19)
- Plan 32-01 (Wave 1): Binary catalog upload through the proxy, and admin API helpers — Complete
- Plan 32-02 (Wave 2): Webhook and catalog admin pages — Complete
