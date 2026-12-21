# custom-psa — Roadmap

## Phases

- [x] Phase 1: Block-hour / retainer agreements (3 plans)
- [x] Phase 2: Scheduling: availability & appointments (3 plans)
- [x] Phase 3: Dispatch board (3 plans)
- [x] Phase 4: Outlook push + free/busy (3 plans)
- [x] Phase 5: Client confirmations + on-call (3 plans)
- [x] Phase 6: RMM alerts to tickets (3 plans)
- [x] Phase 7: Automation & API (4 plans)
- [x] Phase 8: Projects & project billing (4 plans)
- [x] Phase 9: CRM & renewals (3 plans)
- [x] Phase 10: Procurement & inventory (3 plans)
- [x] Phase 11: Reporting & dashboards (3 plans)
- [x] Phase 12: Integration readiness (3 plans)
- [x] Phase 13: Knowledge base (2 plans)
- [x] Phase 14: Portal polish (3 plans)
- [x] Phase 15: Verify (owner manual testing) (1 plan)
- [x] Phase 16: Front-end redesign (navigation and layout)
- [x] Phase 17: Agreement billing and profitability
- [x] Phase 18: Accounting mail and readable audit log
- [x] Phase 19: Azure deployment and onboarding wizard
- [x] Phase 25: Generalize integrations and connect the custom RMM (3 plans)
- [x] Phase 26: Client, site, technician-scope and device sync (3 plans)
- [x] Phase 27: Signed webhook receiver and RMM alerts to tickets (2 plans)
- [x] Phase 28: Technician sign-in to the RMM and backend proxy (3 plans)
- [x] Phase 29: RMM tab: devices and enrollment (3 plans)
- [x] Phase 30: Actions, bulk actions, scans and action runs (3 plans)
- [x] Phase 31: Remote shell and hardware-key registration (3 plans)
- [x] Phase 32: RMM admin pages (2 plans)
- [ ] Phase 33: Remove NinjaOne and push sites on client link
- [ ] Phase 34: Real-time RMM pages
- [ ] Phase 35: Shell and hardware keys on the profile
- [ ] Phase 36: Duplicate RMM devices

## Phase Details

### Phase 1: Block-hour / retainer agreements
**Goal**: Agreements can carry prepaid block hours that billable time draws down, with unused hours expiring at month end and overage billed per the approved money rules.
**Requirements**: REQ-01
**Recommended Agents**: engineering-senior-developer, engineering-backend-architect
**Success Criteria**:
- [ ] Money rules for block hours written and approved before code
- [ ] Billing run draws down block hours and bills overage correctly, tested with exact cents
- [ ] Unused hours expire at month end with no rollover
- [ ] Docs, seed data and docs/verify checklist updated
**Plans**: 3

### Phase 2: Scheduling: availability & appointments
**Goal**: Techs have a timezone, working hours and PTO, and staff can create ticket-linked appointments with availability checks via the API.
**Requirements**: REQ-02
**Recommended Agents**: engineering-backend-architect, engineering-senior-developer
**Success Criteria**:
- [ ] New tables have organization_id/RLS where client-owned and isolation tests pass
- [ ] Availability math is pure, beside sla.py, reuses Holiday, and passes DST property tests
- [ ] Scheduling permissions added and every new route passes test_zz_api_contract
**Plans**: 3

### Phase 3: Dispatch board
**Goal**: A dispatcher books, moves and reassigns ticket appointments on a per-tech day/week drag-and-drop board.
**Requirements**: REQ-03
**Recommended Agents**: engineering-frontend-developer, engineering-senior-developer
**Success Criteria**:
- [ ] Library spike confirms MIT licence and React 19 drag-and-drop before adoption
- [ ] Board supports drag, resize and reassign with conflict warnings for hours, PTO and overlap
- [ ] Appointment shown on its ticket; timer can be started from it
- [ ] Playwright booking flow passes
**Plans**: 3

### Phase 4: Outlook push + free/busy
**Goal**: Appointments appear in each tech's Outlook calendar via a worker outbox, and Outlook busy time shows on the board.
**Requirements**: REQ-04
**Recommended Agents**: engineering-backend-architect, engineering-security-engineer, engineering-infrastructure-devops
**Success Criteria**:
- [ ] Owner approves RBAC-scoped Calendars.ReadWrite (real-tenant spike deferred to Phase 15: Verify)
- [ ] Outbox push is idempotent (create/update/delete/reassign) and tested against fake_graph
- [ ] getSchedule cache refreshes and renders on the board; failed syncs are visible
- [ ] MAIL_SETUP/calendar setup docs updated
**Plans**: 3

### Phase 5: Client confirmations + on-call
**Goal**: Clients are told when visits are booked or moved and can see them in the portal; the team has an on-call rotation.
**Requirements**: REQ-05
**Recommended Agents**: engineering-backend-architect, engineering-frontend-developer
**Success Criteria**:
- [ ] Confirmation and reschedule emails sent to the chosen contact
- [ ] Portal shows the client's appointments only (isolation tested)
- [ ] On-call rotations with overrides and a who's-on-call display
**Plans**: 3

### Phase 6: RMM alerts to tickets
**Goal**: NinjaOne alerts become deduplicated tickets linked to the device and auto-resolve when the alert clears.
**Requirements**: REQ-06
**Recommended Agents**: engineering-backend-architect, testing-api-tester
**Success Criteria**:
- [ ] Alert intake creates one ticket per open condition (dedupe tested)
- [ ] Ticket links to the synced asset
- [ ] Cleared alerts auto-resolve per a configurable rule
**Plans**: 3

### Phase 7: Automation & API
**Goal**: Admins define rules that act on ticket and alert events, and external tools integrate via webhooks and API keys.
**Requirements**: REQ-07
**Recommended Agents**: engineering-backend-architect, engineering-security-engineer
**Success Criteria**:
- [ ] Rules engine evaluates conditions and runs assign/notify/escalate/create actions with audit
- [ ] Outbound webhooks signed and retried from the worker
- [ ] API keys scoped by permission, hashed at rest, revocable
- [ ] Teams/n8n delivery works via webhooks
**Plans**: 4

### Phase 8: Projects & project billing
**Goal**: Staff run client projects with phases, tasks, dependencies and budgets, billed fixed-fee, by milestone or T&M.
**Requirements**: REQ-08
**Recommended Agents**: engineering-senior-developer, engineering-frontend-developer
**Success Criteria**:
- [ ] Projects/tasks with dependencies and a board view
- [ ] Budget vs actual from time entries
- [ ] Project billing modes produce correct invoice lines (money rules approved first)
**Plans**: 4

### Phase 9: CRM & renewals
**Goal**: Sales work is tracked from lead to agreement, with renewal reminders.
**Requirements**: REQ-09
**Recommended Agents**: engineering-backend-architect, engineering-frontend-developer
**Success Criteria**:
- [ ] Leads and opportunities with pipeline stages and a forecast view
- [ ] Accepted quote converts to an agreement
- [ ] Renewal reminders generated ahead of agreement end dates
**Plans**: 3

### Phase 10: Procurement & inventory
**Goal**: Hardware and software purchases are ordered, received, tracked in inventory and billed with markup.
**Requirements**: REQ-10
**Recommended Agents**: engineering-backend-architect, engineering-senior-developer
**Success Criteria**:
- [ ] Vendors and purchase orders with receiving
- [ ] Serialised inventory tracked to client/asset
- [ ] Markup rules feed invoice lines
**Plans**: 3

### Phase 11: Reporting & dashboards
**Goal**: Managers see SLA, utilisation, aging and profitability, and receive scheduled report emails.
**Requirements**: REQ-11
**Recommended Agents**: data-analytics-engineer, engineering-frontend-developer
**Success Criteria**:
- [ ] SLA performance, utilisation, aging and profitability reports with CSV
- [ ] Role dashboards
- [ ] Scheduled report emails sent by the worker
**Plans**: 3

### Phase 12: Integration readiness
**Goal**: Before first release, add the small forward-compatible hooks the future RMM (Rust) and vCISO modules need (stable UUIDs, external IDs, typed note authors, automation time, a versioned API with a committed OpenAPI spec, Entra tenant IDs and white-label branding), without building any integration.
**Requirements**: REQ-14
**Recommended Agents**: engineering-backend-architect, engineering-frontend-developer
**Success Criteria**:
- [ ] Organizations, sites and contacts have a backfilled, unique, NOT NULL uuid exposed in every API response; integer ids and routes unchanged
- [ ] organizations.rmm_client_id (nullable unique UUID); assets.source (manual/rmm/import) and external_id unique per (source, external_id)
- [ ] tickets.source is manual/email/portal/rmm/api/rule (ui renamed to manual) and tickets.external_ref is unique per (source, external_ref)
- [ ] ticket_notes.author_type human/system/ai (author-less notes backfilled as system), rendered distinctly and filterable on the ticket page
- [ ] time_entries.entry_type labour/automation; automation can never be billable or invoiced; reports show automation minutes separately, outside utilisation % and labour cost
- [ ] Every route under /api/v1 (no /api alias); openapi.json exported and committed, with a test that fails when it is stale
- [ ] users.entra_tenant_id stored at login beside entra_oid
- [ ] Product name, logo and colours come from one branding config; client-scoped frontend calls go through one useClientScope hook
- [ ] Migrations reversible and run cleanly on a seeded copy of current data; full suites pass
**Plans**: 3

### Phase 13: Knowledge base
**Goal**: Staff and clients find answers in internal and client-facing articles, suggested on tickets.
**Requirements**: REQ-12
**Recommended Agents**: engineering-backend-architect, support-support-responder
**Success Criteria**:
- [ ] Articles with internal/client visibility (portal sees only client-facing)
- [ ] Search and suggestions on the ticket page
**Plans**: 2

### Phase 14: Portal polish
**Goal**: Client users sign in with Entra SSO, attach files, manage their contact details and export their data.
**Requirements**: REQ-13
**Recommended Agents**: engineering-security-engineer, engineering-frontend-developer
**Success Criteria**:
- [ ] Entra SSO for portal users alongside one-time links, security reviewed
- [ ] Attachments on portal tickets
- [ ] Contact self-service and CSV export, isolation tested
**Plans**: 3

### Phase 15: Verify (owner manual testing)
**Goal**: The owner runs every manual check deferred from phases 1-14 in one pass: real-tenant and real-vendor checks, and the docs/verify/ checklists. Failures become fix tasks before release.
**Requirements**: none (verification only)
**Recommended Agents**: testing-qa-verification-specialist
**Success Criteria**:
- [ ] Every item in .planning/VERIFY.md has been run by the owner and marked pass or fail
- [ ] Each failure has a fix committed and re-checked, or an owner-accepted deferral
- [ ] Real-tenant Outlook spike (graph_calendar_spike.py, including --write and --outside) passes
**Plans**: 1

### Phase 16: Front-end redesign (navigation and layout)
**Goal**: Staff find what they need without scanning a long sidebar. The owner compares 2-3 navigation/layout mockups, picks one, and the app moves to it.
**Requirements**: owner test note 4 (too many options in the left sidebar)
**Recommended Agents**: design-ux-architect, design-ui-designer, engineering-frontend-developer
**Success Criteria**:
- [ ] 2-3 mockups of the navigation and layout reviewed by the owner, one chosen and recorded in .planning/designs/
- [ ] The sidebar is replaced by the chosen structure (mockup C: icon rail, All pages, command palette); every existing page stays reachable and existing deep links keep working
- [ ] Each user's bookmarks follow them between machines and can be reordered at any time (drag, menu or keyboard) without unpinning
- [ ] Role access follows .planning/designs/16-navigation/DECISIONS.md (finance hidden from techs and read-only, new manager role, Users admin-only), enforced by the API, not only hidden in the navigation; no page is shown to a role that cannot use it
- [ ] Keyboard and screen-reader navigation work; layout works at 1280px and on a tablet width
**Plans**: TBD

### Phase 17: Agreement billing and profitability
**Goal**: Every ticket and time entry is billed to an agreement, so utilisation and per-agreement profitability are true, including flat-fee all-you-can-eat clients.
**Requirements**: owner test note 8; P01-01 note (flat-fee AYCE: all time attaches to the flat-fee agreement, nothing extra billed, profitability tracked); block-hour rollover configurable (runbook owner decision)
**Recommended Agents**: engineering-backend-architect, support-finance-tracker, engineering-frontend-developer
**Success Criteria**:
- [ ] Tickets and time entries carry an agreement (defaulted from the client's active agreement, changeable by staff)
- [ ] Time on a flat-fee agreement is recorded and costed but never billed as extra
- [ ] Profitability and utilisation reports break down by agreement, including flat-fee agreements
- [ ] Block-hour unused-hour handling is configurable per agreement (expire at period end, or roll over with an optional cap)
**Plans**: TBD

### Phase 18: Accounting mail and readable audit log
**Goal**: Statements and payment reminders come from the accounting mailbox, and the audit log reads like plain English.
**Requirements**: owner test notes 2 and 9
**Recommended Agents**: engineering-backend-architect, engineering-frontend-developer, product-technical-writer
**Success Criteria**:
- [ ] Settings has an accounting sender address (e.g. accounting@mymsp.com, a mailbox in the same Microsoft 365 tenant); statements and reminders are sent from it, everything else from the support mailbox
- [ ] docs/MAIL_SETUP.md covers adding the accounting mailbox to the mail app's access scope; a missing permission shows a clear error
- [ ] Each audit entry shows a one-line human sentence (who did what to which record), with field-level before/after shown as readable changes; raw JSON stays available on demand
- [ ] The audit log can be filtered by person, record type and date
**Plans**: TBD

### Phase 19: Azure deployment and onboarding wizard
**Goal**: The PSA runs on Azure in Docker with its secrets in Azure Key Vault, and a first-run wizard creates and connects the SSO, Mail and Calendar app registrations.
**Requirements**: owner test note 3
**Recommended Agents**: engineering-infrastructure-devops, engineering-security-engineer, engineering-backend-architect
**Success Criteria**:
- [ ] A documented, repeatable Azure deployment (container hosting, PostgreSQL, storage for attachments) with secrets read from Key Vault, none in .env
- [ ] A first-run onboarding wizard, admin-only, that creates or connects the staff SSO, portal SSO, Mail and Calendar app registrations with least-privilege permissions, and verifies each
- [ ] Secrets created by the wizard go straight to Key Vault and are never shown again or logged
- [ ] Security review passes with no unresolved CRITICAL/HIGH findings
**Plans**: TBD

### Phase 20: UI review: daily service desk
**Goal**: The owner and Claude go through each page in this group together and agree how it should look and work; the agreed changes are built and checked in a browser.
**Requirements**: owner request 2026-12-13 (page-by-page UI review, group by group)
**Pages**: Dashboard, search, tickets list, ticket detail, dispatch, on-call, timesheet, expenses, and the app shell (nav rail, header, command palette, bookmarks, timer bar)
**Recommended Agents**: design-ux-architect, design-ui-designer, engineering-frontend-developer
**Success Criteria**:
- [ ] Every page in the group has desktop (1280) and phone (390) screenshots, checker findings and Claude's proposals in .planning/designs/ui-review/20-*.md
- [ ] The owner and Claude agreed each page; the decision is recorded under "Agreed" for every page
- [ ] Every agreed change is built, passes typecheck, tests and build, and passes the ui-debug browser check at both widths
**Plans**: 01 capture and proposals; build plans are written after the review session from the agreed decisions

### Phase 21: UI review: billing and finance
**Goal**: The owner and Claude go through each page in this group together and agree how it should look and work; the agreed changes are built and checked in a browser.
**Requirements**: owner request 2026-12-13 (page-by-page UI review, group by group)
**Pages**: Billing runs, invoices, receivables, reminders, payments, credit memos, late fees, agreements, products, rates and billing reports
**Recommended Agents**: design-ux-architect, design-ui-designer, engineering-frontend-developer
**Success Criteria**:
- [ ] Every page in the group has desktop (1280) and phone (390) screenshots, checker findings and Claude's proposals in .planning/designs/ui-review/21-*.md
- [ ] The owner and Claude agreed each page; the decision is recorded under "Agreed" for every page
- [ ] Every agreed change is built, passes typecheck, tests and build, and passes the ui-debug browser check at both widths
**Plans**: 01 capture and proposals; build plans are written after the review session from the agreed decisions

### Phase 22: UI review: clients and sales
**Goal**: The owner and Claude go through each page in this group together and agree how it should look and work; the agreed changes are built and checked in a browser.
**Requirements**: owner request 2026-12-13 (page-by-page UI review, group by group)
**Pages**: Organizations and the client page, CRM pipeline/leads/forecast/renewals and opportunities, quotes, rates and surveys, procurement (POs, inventory, markup), warranty
**Recommended Agents**: design-ux-architect, design-ui-designer, engineering-frontend-developer
**Success Criteria**:
- [ ] Every page in the group has desktop (1280) and phone (390) screenshots, checker findings and Claude's proposals in .planning/designs/ui-review/22-*.md
- [ ] The owner and Claude agreed each page; the decision is recorded under "Agreed" for every page
- [ ] Every agreed change is built, passes typecheck, tests and build, and passes the ui-debug browser check at both widths
**Plans**: 01 capture and proposals; build plans are written after the review session from the agreed decisions

### Phase 23: UI review: projects, reports, knowledge and admin
**Goal**: The owner and Claude go through each page in this group together and agree how it should look and work; the agreed changes are built and checked in a browser.
**Requirements**: owner request 2026-12-13 (page-by-page UI review, group by group)
**Pages**: Projects, SLA/utilisation/aging/profitability reports and schedules, knowledge base, audit log, users, settings, API keys, webhooks, automation, integrations, setup, profile
**Recommended Agents**: design-ux-architect, design-ui-designer, engineering-frontend-developer
**Success Criteria**:
- [ ] Every page in the group has desktop (1280) and phone (390) screenshots, checker findings and Claude's proposals in .planning/designs/ui-review/23-*.md
- [ ] The owner and Claude agreed each page; the decision is recorded under "Agreed" for every page
- [ ] Every agreed change is built, passes typecheck, tests and build, and passes the ui-debug browser check at both widths
**Plans**: 01 capture and proposals; build plans are written after the review session from the agreed decisions

### Phase 24: UI review: client portal
**Goal**: The owner and Claude go through each page in this group together and agree how it should look and work; the agreed changes are built and checked in a browser.
**Requirements**: owner request 2026-12-13 (page-by-page UI review, group by group)
**Pages**: Portal sign-in, home, tickets, appointments, invoices, devices and profile
**Recommended Agents**: design-ux-architect, design-ui-designer, engineering-frontend-developer
**Success Criteria**:
- [ ] Every page in the group has desktop (1280) and phone (390) screenshots, checker findings and Claude's proposals in .planning/designs/ui-review/24-*.md
- [ ] The owner and Claude agreed each page; the decision is recorded under "Agreed" for every page
- [ ] Every agreed change is built, passes typecheck, tests and build, and passes the ui-debug browser check at both widths
**Plans**: 01 capture and proposals; build plans are written after the review session from the agreed decisions

### Phase 25: Generalize integrations and connect the custom RMM
**Goal**: The custom RMM is a second integration kind ('rmm') next to NinjaOne, connected with an Entra app-only token (RMM.Integration role), and no PSA code path assumes NinjaOne is the only RMM.
**Requirements**: REQ-15
**Design**: .planning/explorations/2026-12-18-rmm-tab-integration-design.md
**Recommended Agents**: engineering-backend-architect, engineering-senior-developer, testing-api-tester
**Success Criteria**:
- [ ] An admin can add an 'rmm' integration (base URL, Entra app credentials stored Fernet-encrypted) and Test connection succeeds against the RMM's /healthz and an Integration-only read
- [ ] The hard-coded 'ninjaone' checks (asset_schemas.py kind, asset_sync.py source, rmm_alerts.py polling filter, integration_services.py, billing_repo.py device count, Integrations.tsx) work per integration kind; NinjaOne behaviour is unchanged (existing tests pass)
- [ ] Tests cover the new kind, credential handling and the generalized paths
**Plans**: 3

### Phase 26: Client, site, technician-scope and device sync
**Goal**: The PSA is the source of truth for clients, sites and technician-to-client scoping in the RMM, and RMM devices appear as PSA assets.
**Requirements**: REQ-16, REQ-17
**Design**: .planning/explorations/2026-12-18-rmm-tab-integration-design.md
**Recommended Agents**: engineering-backend-architect, testing-api-tester
**Success Criteria**:
- [ ] Creating, editing or archiving a PSA client or site pushes it to the RMM (PUT clients/sites, offboard) and records organizations.rmm_client_id; failures are retried by the worker and shown on the integration
- [ ] Technician-to-client scoping is pushed to the RMM's Integration-only scoping endpoint (RMM phase 0) whenever assignments change
- [ ] RMM devices sync into assets with source 'rmm' and external_id, de-duplicated against NinjaOne by serial/hostname per the agreed precedence; retired devices are retired
- [ ] Tests cover push, retry, scoping and device sync
**Plans**: 3

### Phase 27: Signed webhook receiver and RMM alerts to tickets
**Goal**: RMM events reach the PSA through a public, signature-verified webhook endpoint, and RMM alerts open and clear tickets like NinjaOne alerts do.
**Requirements**: REQ-18
**Design**: .planning/explorations/2026-12-18-rmm-tab-integration-design.md
**Recommended Agents**: engineering-backend-architect, engineering-security-engineer
**Success Criteria**:
- [ ] A public route verifies Standard Webhooks HMAC-SHA256 signatures with a timestamp window and rejects replays (idempotent on event id); the secret is stored encrypted and supports rotation overlap
- [ ] Thin events are fetched from the RMM with the app token; alert events open [RMM] tickets (source 'rmm', external_ref) and clear them, firing the existing rmm_alert.opened/cleared rule triggers
- [ ] Tests cover bad signature, stale timestamp, duplicate delivery, open and clear
**Plans**: 2

### Phase 28: Technician sign-in to the RMM and backend proxy
**Goal**: Signed-in technicians act in the RMM on their own authority: the PSA obtains a delegated RMM token for them (one-time consent, refresh token redeemed for RMM tokens), caches it encrypted, and proxies RMM calls behind new PSA permissions.
**Requirements**: REQ-19
**Design**: .planning/explorations/2026-12-18-rmm-tab-integration-design.md
**Recommended Agents**: engineering-security-engineer, engineering-backend-architect
**Success Criteria**:
- [ ] The staff app requests the RMM API scope; a one-time consent stores a refresh token that the backend redeems for RMM-audience tokens (azp = the PSA app, as with on-behalf-of; owner decision 2026-12-19 replaces the jwt-bearer exchange), and the RMM accepts the resulting token (owner check on the dev server)
- [ ] Refresh tokens are stored Fernet-encrypted per user and cleared on sign-out and deactivation; a user with no usable token is sent through consent once
- [ ] New permissions rmm.view, rmm.act and rmm.admin gate a proxy router; RMM role refusals are passed through as clear errors; the RMM audit shows the real technician
- [ ] Tests cover the exchange (mocked Entra), cache, permission gating and error mapping
**Plans**: 3

### Phase 29: RMM tab: devices and enrollment
**Goal**: A new RMM nav section shows devices and lets technicians manage enrollment, all through the proxy.
**Requirements**: REQ-20
**Design**: .planning/explorations/2026-12-18-rmm-tab-integration-design.md
**Recommended Agents**: engineering-frontend-developer, engineering-backend-architect
**Success Criteria**:
- [ ] RMM nav section with a device list filterable by client, site and status, and a device page with inventory, metrics, events, audit, linked asset and open tickets
- [ ] Enrollment tokens can be created per client/site and revoked; pending agents can be approved or rejected and agents revoked
- [ ] Pages pass typecheck, unit tests and the ui-debug browser check at 1280 and 390 px
**Plans**: 3

### Phase 30: Actions, bulk actions, scans and action runs
**Goal**: Technicians run catalog actions, bulk actions and inventory scans from the device, ticket or asset, and see results there.
**Requirements**: REQ-21
**Design**: .planning/explorations/2026-12-18-rmm-tab-integration-design.md
**Recommended Agents**: engineering-frontend-developer, engineering-backend-architect
**Success Criteria**:
- [ ] Run a catalog action on one device and see its run status and result on the device page
- [ ] Bulk actions show a preview and respect the RMM cap (50); scans can be triggered on demand
- [ ] Starting from a ticket links the run to the ticket and logs automation time (entry_type automation, non-billable)
- [ ] Tests and the ui-debug check pass
**Plans**: 3

### Phase 31: Remote shell and hardware-key registration
**Goal**: Technicians open a remote shell from the PSA, co-signed with their hardware key on the PSA origin.
**Requirements**: REQ-22
**Design**: .planning/explorations/2026-12-18-rmm-tab-integration-design.md
**Recommended Agents**: engineering-security-engineer, engineering-frontend-developer
**Success Criteria**:
- [ ] The PSA origin and agreed RP ID are in the RMM's signed manifest (console_origins, console_rp_id); technicians can register a hardware key from the PSA
- [ ] Shell grant and open go through the proxy; the browser signs with WebAuthn and connects an xterm terminal to the RMM WebSocket with the single-use ticket; the browser never holds an RMM bearer token
- [ ] Recordings are reachable from the device page; tests cover the proxy steps and the ui-debug check passes
**Plans**: 3

### Phase 32: RMM admin pages
**Goal**: RMM admins manage webhooks and the action catalog from the PSA.
**Requirements**: REQ-23
**Design**: .planning/explorations/2026-12-18-rmm-tab-integration-design.md
**Recommended Agents**: engineering-frontend-developer, engineering-backend-architect
**Success Criteria**:
- [ ] Webhook subscriptions can be listed, created, deleted and their secrets rotated; dead letters can be viewed and replayed
- [ ] The action catalog can be viewed and updated
- [ ] Only users with PSA rmm.admin and the RMM Admin role can use these pages; tests and the ui-debug check pass
**Plans**: 2

### Phase 33: Remove NinjaOne and push sites on client link
**Goal**: The deprecated NinjaOne integration is gone, and a newly linked client's sites reach the RMM at once.
**Requirements**: REQ-27
**Design**: .planning/BACKLOG.md (smaller items)
**Recommended Agents**: engineering-backend-architect, engineering-senior-developer
**Success Criteria**:
- [ ] The NinjaOne adapter, registry kinds, alert polling, URL checks, `IntegrationKind` value, seed data and UI references are removed; the billing `ninjaone_devices` field is dropped or kept as a documented alias per the API's compatibility rules
- [ ] A migration (or cleanup step) handles existing `ninjaone` integration rows and their assets' sources; tests that used NinjaOne as a fake vendor use another fake kind
- [ ] When a client job first sets `rmm_client_id`, the client's existing sites are queued for push (no 24 h wait); tested
- [ ] Full backend and frontend suites pass; OpenAPI spec regenerated
**Plans**: TBD

### Phase 34: Real-time RMM pages
**Goal**: RMM device pages update live without a reload.
**Requirements**: REQ-24
**Design**: .planning/BACKLOG.md FR-1; depends on RMM phase 16 (presence and change webhooks)
**Recommended Agents**: engineering-backend-architect, engineering-frontend-developer, engineering-security-engineer
**Success Criteria**:
- [ ] RMM `device.*` and `action_run.updated` webhooks are accepted by the signed receiver and fanned out to open tabs over Server-Sent Events, through Caddy, with a heartbeat and reconnect
- [ ] A user only receives events for clients they may see; API keys and users without `rmm:view` get none
- [ ] The devices list and device page update status, last seen and new devices within about 10 s, and action-run status updates live; after a dropped stream the page refetches once; tab focus refetches as a fallback
- [ ] Tests cover scoping, fan-out and the client update logic; ui-debug check passes
**Plans**: TBD

### Phase 35: Shell and hardware keys on the profile
**Goal**: Technicians manage their hardware keys on their profile, see why a shell was refused, choose SYSTEM or user shells, and play recordings in the PSA.
**Requirements**: REQ-25
**Design**: issues #40 and #45; .planning/BACKLOG.md FR-3; depends on RMM phase 17
**Recommended Agents**: engineering-frontend-developer, engineering-security-engineer
**Success Criteria**:
- [ ] The profile page has a Hardware keys section (users with `rmm:act` and a connected RMM account): list keys with name/model, registered and last used, register a new one, remove one with a confirm; `/rmm/keys` is removed or redirects; the shell dialog links there (issue #45)
- [ ] The shell shows the agent's rejection reason in plain words (issue #40)
- [ ] The Open shell dialog offers SYSTEM or the signed-in user for Windows devices, per the RMM grant contract
- [ ] Each recorded session has a Play button that opens an in-app player (play, pause, seek, speed) fed through the proxy; download stays
- [ ] Proxy allowlist updated for the new RMM routes; tests and the ui-debug check pass
**Plans**: TBD

### Phase 36: Duplicate RMM devices
**Goal**: Duplicate devices from re-enrollment can be merged or removed from the PSA.
**Requirements**: REQ-26
**Design**: .planning/BACKLOG.md FR-2; depends on RMM phase 18
**Recommended Agents**: engineering-frontend-developer, engineering-backend-architect
**Success Criteria**:
- [ ] The device page of a held duplicate offers Merge into the original, and a stale device offers Remove, behind `rmm:admin`, with confirms
- [ ] After a merge the list and the PSA assets show one entry for the machine
- [ ] Tests and the ui-debug check pass
**Plans**: TBD

## Milestones

### Milestone 1: Scheduling, dispatch and agreements
- **Phases**: 1-5
- **Goal**: Block-hour agreements, technician scheduling, the dispatch board, Outlook sync, client confirmations and on-call.
- **Status**: Archived
- **Completed**: 2026-12-17

### Milestone 2: Automation, projects, sales and operations
- **Phases**: 6-12
- **Goal**: RMM alerts to tickets, automation and API, projects and project billing, CRM and renewals, procurement, reporting and integration readiness.
- **Status**: Archived
- **Completed**: 2026-12-17

### Milestone 3: Knowledge, portal and owner verification
- **Phases**: 13-15
- **Goal**: Knowledge base, client portal polish and the owner's manual test pass.
- **Status**: Archived
- **Completed**: 2026-12-17

### Milestone 4: Redesign, billing, mail and deployment
- **Phases**: 16-19
- **Goal**: New navigation and layout, agreement billing and profitability, accounting mail and audit log, Azure deployment and onboarding.
- **Status**: Archived
- **Completed**: 2026-12-17

### Milestone 5: Page-by-page UI review
- **Phases**: 20-24
- **Goal**: Review every page with the owner, agree the UI and build it: service desk, billing, clients and sales, projects to admin, and the client portal.
- **Status**: Archived
- **Completed**: 2026-12-17

### Milestone 6: RMM sync and alerts
- **Phases**: 25-27
- **Goal**: Connect the custom RMM: generalized integrations, client/site/scoping push, devices to assets, signed webhooks and alerts to tickets. Depends on the RMM repo's phase 0 (action-run app read, technician-scoping endpoint, Entra token test).
- **Status**: Archived
- **Completed**: 2026-12-21

### Milestone 7: Operate the RMM from the PSA
- **Phases**: 28-32
- **Goal**: On-behalf-of technician authority and an RMM tab: devices, enrollment, actions, bulk actions, scans, remote shell and admin pages.
- **Status**: Archived
- **Completed**: 2026-12-21

### Milestone 8: Real-time RMM, shell and keys, device hygiene
- **Phases**: 33-36
- **Goal**: Remove NinjaOne, live RMM pages, hardware keys on the profile with shell rejection reasons, SYSTEM-or-user shells and in-app recording playback, and duplicate device handling. Needs RMM milestone 3.
- **Status**: Planned

## Progress

| Phase | Plans | Completed | Status |
|-------|-------|-----------|--------|
| 1 | 3 | 3 | Complete (Archived) |
| 2 | 3 | 3 | Complete (Archived) |
| 3 | 3 | 3 | Complete (Archived) |
| 4 | 4 | 4 | Complete (Archived) |
| 5 | 5 | 5 | Complete (Archived) |
| 6 | 3 | 3 | Complete (Archived) |
| 7 | 4 | 4 | Complete (Archived) |
| 8 | 4 | 4 | Complete (Archived) |
| 9 | 3 | 3 | Complete (Archived) |
| 10 | 3 | 3 | Complete (Archived) |
| 11 | 3 | 3 | Complete (Archived) |
| 12 | 4 | 4 | Complete (Archived) |
| 13 | 2 | 2 | Complete (Archived) |
| 14 | 3 | 3 | Complete (Archived) |
| 15 | 1 | 1 | Complete (Archived) |
| 16 | 4 | 4 | Complete (Archived) |
| 17 | 4 | 4 | Complete (Archived) |
| 18 | 4 | 4 | Complete (Archived) |
| 19 | 4 | 4 | Complete (Archived) |
| 20 | 10 | 10 | Complete (Archived) |
| 21 | 8 | 8 | Complete (Archived) |
| 22 | 8 | 8 | Complete (Archived) |
| 23 | 11 | 11 | Complete (Archived) |
| 24 | 7 | 7 | Complete (Archived) |
| 25 | 3 | 3 | Complete (Archived) |
| 26 | 3 | 3 | Complete (Archived) |
| 27 | 2 | 2 | Complete (Archived) |
| 28 | 3 | 3 | Complete (Archived) |
| 29 | 3 | 3 | Complete (Archived) |
| 30 | 3 | 3 | Complete (Archived) |
| 31 | 3 | 3 | Complete (Archived) |
| 32 | 2 | 2 | Complete (Archived) |
| 33 | TBD | 0 | Not started |
| 34 | TBD | 0 | Not started |
| 35 | TBD | 0 | Not started |
| 36 | TBD | 0 | Not started |
