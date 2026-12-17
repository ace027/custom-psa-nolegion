---
phase: 24-ui-review-client-portal
compacted: 2026-12-17
original_summaries: [24-01-SUMMARY.md, 24-02-SUMMARY.md]
requirements_satisfied: []
---

# Phase 24: UI review: client portal — Compacted Summary

## Deliverables
- 24-01 Portal capture groups (Complete): backend/app/dev_portal_link.py, backend/tests/test_dev_portal_link.py, frontend/e2e/ui-review-groups.ts, frontend/e2e/ui-review.spec.ts, scripts/e2e.sh
- 24-02 Findings and proposals for the client portal (Complete with Warnings): .planning/designs/ui-review/24-portal.md, .planning/designs/ui-review/README.md

## Decisions
- 24-01: The CLI looks the contact up directly. `find_contact_by_email` would not do, because it only returns contacts that already have portal access.
- 24-01: Archived contacts are ignored, so "exactly one contact" counts only active ones.
- 24-01: The Invoices redirect for the limited group is recorded as an extra row, `portal-invoices-redirect` (1280 only). It has no screenshot, and the row errors if the
- 24-02: Only one new convention, P1 (downloads), because it repeats on four pages (Tickets, Invoices, Invoice detail, Devices) and no earlier convention covers it. Word
- 24-02: Dates, theme button, loading and phone tabs are one "shell" section, so they are not repeated on every page.
- 24-02: Tabs on phones: recommended S1's select, with a scrolling tab row offered as B because the portal has only 3 to 5 short labels.

## Conventions and Open Questions
- 24-01 convention: Screenshots and `findings.json` and `findings.md` are in `.triad/ui/review/portal/` and `.triad/ui/review/portal-limited/`.
- 24-01 convention: `portal-ticket` opens ticket 1 for Dana and ticket 2 for Sam.
- 24-01 convention: `.planning/STATE.md` and `.planning/memory/PREFERENCES.md` show as modified in git, but I did not touch them.
- 24-02 convention: Owner session order: P1 first, then shell, then pages.
- 24-02 convention: Several proposals depend on owner answers listed in Out of scope. Examples are the company name on the sign-in page (an API change), a payments-received line on
- 24-02 convention: Build plans must follow only the Agreed lines.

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

## Verification
- 24-01: 6/6 verification commands passed
- 24-02: 4/4 verification commands passed

## Agents
- 24-01: engineering-senior-developer
- 24-02: design-ui-designer
