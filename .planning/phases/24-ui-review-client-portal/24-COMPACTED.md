---
phase: 24-ui-review-client-portal
compacted: 2026-12-17
original_summaries: [24-01-SUMMARY.md, 24-02-SUMMARY.md, 24-03-SUMMARY.md, 24-04-SUMMARY.md, 24-05-SUMMARY.md, 24-06-SUMMARY.md, 24-07-SUMMARY.md]
requirements_satisfied: []
---

# Phase 24: UI review: client portal — Compacted Summary

## Deliverables
- 24-01 Portal capture groups (Complete): backend/app/dev_portal_link.py, backend/tests/test_dev_portal_link.py, frontend/e2e/ui-review-groups.ts, frontend/e2e/ui-review.spec.ts, scripts/e2e.sh
- 24-02 Findings and proposals for the client portal (Complete with Warnings): .planning/designs/ui-review/24-portal.md, .planning/designs/ui-review/README.md
- 24-03 Server: client status labels, staff first names, support contact, portal time zone, invoice payments (Complete): backend/alembic/versions/0044_support_contact.py, backend/app/config_services.py, backend/app/models.py, backend/app/portal.py, backend/app/portal_schemas.py, backend/app/routers/portal.py, backend/app/schemas.py, backend/tests/test_config.py, backend/tests/test_portal.py, backend/tests/test_portal_polish.py, backend/tests/test_portal_sso.py, backend/tests/test_seed_and_migrations.py, docs/PORTAL.md, docs/api/openapi.json
- 24-04 Portal shell, sign-in, my details, appointments, downloads and dates (Complete): frontend/src/PortalPolish.test.tsx
- 24-05 Portal tickets and ticket detail (Complete): frontend/src/PortalTickets.test.tsx, frontend/src/portal/PortalAttachments.tsx
- 24-06 Portal invoices, invoice detail and devices (Complete)
- 24-07 Full suites and portal recapture (Complete): frontend/e2e/ui-review.spec.ts

## Decisions
- 24-01: The CLI looks the contact up directly. `find_contact_by_email` would not do, because it only returns contacts that already have portal access.
- 24-01: Archived contacts are ignored, so "exactly one contact" counts only active ones.
- 24-01: The Invoices redirect for the limited group is recorded as an extra row, `portal-invoices-redirect` (1280 only). It has no screenshot, and the row errors if the
- 24-02: Only one new convention, P1 (downloads), because it repeats on four pages (Tickets, Invoices, Invoice detail, Devices) and no earlier convention covers it. Word
- 24-02: Dates, theme button, loading and phone tabs are one "shell" section, so they are not repeated on every page.
- 24-02: Tabs on phones: recommended S1's select, with a scrolling tab row offered as B because the portal has only 3 to 5 short labels.
- 24-03: A payment counts as listed only when the payment status is "active" and the application is not voided.
- 24-03: `requested_by` is "First L." using the last word's initial, or the single word when the name has one word.
- 24-03: The support email validator is the shared `_EMAIL_RE` one, extended to `support_email`.
- 24-04: I treated the on-disk work as the prior attempt at this plan and only fixed what failed. I did not re-review it line by line against the design doc.
- 24-05: The status map uses the stored status key, not `status_name`: new is New (neutral), open is In progress (info), waiting_on_customer is Waiting for you (warning)
- 24-05: The staff display name is shortened to its first word, per the agreed doc (staff full names never shown).
- 24-05: The reply textarea has no `required` attribute, so the form can show our own message instead of the browser's.
- 24-06: I read the on-disk pages against the plan's task lines and left them as they are. The failing closed-ticket assertion belonged to the old design (the agreed des
- 24-07: I fixed the capture harness by resetting the viewport, rather than changing the sign-in assertion or the portal shell.

## Conventions and Open Questions
- 24-01 convention: Screenshots and `findings.json` and `findings.md` are in `.triad/ui/review/portal/` and `.triad/ui/review/portal-limited/`.
- 24-01 convention: `portal-ticket` opens ticket 1 for Dana and ticket 2 for Sam.
- 24-01 convention: `.planning/STATE.md` and `.planning/memory/PREFERENCES.md` show as modified in git, but I did not touch them.
- 24-02 convention: Owner session order: P1 first, then shell, then pages.
- 24-02 convention: Several proposals depend on owner answers listed in Out of scope. Examples are the company name on the sign-in page (an API change), a payments-received line on
- 24-02 convention: Build plans must follow only the Agreed lines.
- 24-03 convention: `login-options` now returns `sso`, `company_name`, `support_email`, `support_phone` and `link_minutes`
- 24-03 convention: the frontend should drop any `{sso}`-only typing.
- 24-03 convention: `status_name` is the fixed client label on every portal ticket row and detail
- 24-04 convention: Each page file default-exports its page: TicketsPage, TicketPage, InvoicesPage, InvoicePage and DevicesPage. They are ready for 24-05 and 24-06 to edit separate
- 24-04 convention: `DownloadButton` takes `{url, filename, label, variant}`, and `ExportButton` still exports and wraps it.
- 24-04 convention: PortalLogin shows no theme switch.
- 24-05 convention: `clientStatus` and `isDone` live in `TicketsPage.tsx`, and `TicketPage` imports them.
- 24-05 convention: `PortalAttachments` now exports only `AttachControl` and `AttachmentList`, and no other file imports it.
- 24-06 convention: `InvoicesPage.tsx` also exports `InvoiceStatus`, `ExportMenu` and `SupportLine`. `InvoicePage.tsx` and `DevicesPage.tsx` import them from there.
- 24-06 convention: `SupportLine` reads `support_email` and `support_phone` from the cached `["portal","me"]` query. Without them it shows "Contact us" with no links.
- 24-07 convention: the portal captures sign in at 1280 px and need the desktop nav. Any later change to the public capture order must keep the viewport reset before sign-in.

## Files Modified
| File | Change |
|------|--------|
| `backend/app/dev_portal_link.py` | 24-01: Portal capture groups |
| `backend/tests/test_dev_portal_link.py` | 24-01: Portal capture groups |
| `frontend/e2e/ui-review-groups.ts` | 24-01: Portal capture groups |
| `frontend/e2e/ui-review.spec.ts` | 24-01: Portal capture groups |
| `scripts/e2e.sh` | 24-01: Portal capture groups |
| `.planning/designs/ui-review/24-portal.md` | 24-02: Findings and proposals for the client portal |
| `.planning/designs/ui-review/README.md` | 24-02: Findings and proposals for the client portal |
| `backend/alembic/versions/0044_support_contact.py` | 24-03: Server: client status labels, staff first names, support contact, portal time zone, invoice payments |
| `backend/app/config_services.py` | 24-03: Server: client status labels, staff first names, support contact, portal time zone, invoice payments |
| `backend/app/models.py` | 24-03: Server: client status labels, staff first names, support contact, portal time zone, invoice payments |
| `backend/app/portal.py` | 24-03: Server: client status labels, staff first names, support contact, portal time zone, invoice payments |
| `backend/app/portal_schemas.py` | 24-03: Server: client status labels, staff first names, support contact, portal time zone, invoice payments |
| `backend/app/routers/portal.py` | 24-03: Server: client status labels, staff first names, support contact, portal time zone, invoice payments |
| `backend/app/schemas.py` | 24-03: Server: client status labels, staff first names, support contact, portal time zone, invoice payments |
| `backend/tests/test_config.py` | 24-03: Server: client status labels, staff first names, support contact, portal time zone, invoice payments |
| `backend/tests/test_portal.py` | 24-03: Server: client status labels, staff first names, support contact, portal time zone, invoice payments |
| `backend/tests/test_portal_polish.py` | 24-03: Server: client status labels, staff first names, support contact, portal time zone, invoice payments |
| `backend/tests/test_portal_sso.py` | 24-03: Server: client status labels, staff first names, support contact, portal time zone, invoice payments |
| `backend/tests/test_seed_and_migrations.py` | 24-03: Server: client status labels, staff first names, support contact, portal time zone, invoice payments |
| `docs/PORTAL.md` | 24-03: Server: client status labels, staff first names, support contact, portal time zone, invoice payments |
| `docs/api/openapi.json` | 24-03: Server: client status labels, staff first names, support contact, portal time zone, invoice payments |
| `frontend/src/PortalPolish.test.tsx` | 24-04: Portal shell, sign-in, my details, appointments, downloads and dates |
| `frontend/src/PortalTickets.test.tsx` | 24-05: Portal tickets and ticket detail |
| `frontend/src/portal/PortalAttachments.tsx` | 24-05: Portal tickets and ticket detail |
| `frontend/e2e/ui-review.spec.ts` | 24-07: Full suites and portal recapture |

## Verification
- 24-01: 6/6 verification commands passed
- 24-02: 4/4 verification commands passed
- 24-03: 5/5 verification commands passed
- 24-04: 2/2 verification commands passed
- 24-05: 2/2 verification commands passed
- 24-06: 2/2 verification commands passed
- 24-07: 7/7 verification commands passed

## Agents
- 24-01: engineering-senior-developer
- 24-02: design-ui-designer
- 24-03: engineering-backend-architect
- 24-04: engineering-frontend-developer
- 24-05: engineering-frontend-developer
- 24-06: engineering-frontend-developer
- 24-07: engineering-frontend-developer

## Also Covered
- backend/tests/test_zz_api_contract.py
- frontend/src/portal/PortalApp.tsx
- frontend/src/portal/TicketsPage.tsx
- frontend/src/portal/TicketPage.tsx
- frontend/src/portal/InvoicesPage.tsx
- frontend/src/portal/InvoicePage.tsx
- frontend/src/portal/DevicesPage.tsx
- frontend/src/portal/PortalShell.tsx
- frontend/src/portal/portalFormat.ts
- frontend/src/portal/DownloadButton.tsx
- frontend/src/portal/ExportButton.tsx
- frontend/src/portal/PortalLogin.tsx
- frontend/src/portal/MyDetailsPage.tsx
- frontend/src/portal/AppointmentsPage.tsx
- frontend/src/portal/appointments.ts
- frontend/src/api.ts
- frontend/src/pages/admin/settings/GeneralSettings.tsx
- frontend/src/Portal.test.tsx
- frontend/src/PortalAppointments.test.tsx
- frontend/src/SettingsSplit.test.tsx
- frontend/src/portal/TicketsPage.tsx
- frontend/src/portal/TicketPage.tsx
- frontend/src/portal/InvoicesPage.tsx
- frontend/src/portal/InvoicePage.tsx
- frontend/src/portal/DevicesPage.tsx
- frontend/src/PortalBilling.test.tsx
