# Plan 24-02 Summary: Findings and proposals for the client portal

## Result
**Status**: Complete with Warnings
**Wave**: 2
**Agent**: design-ui-designer
**Completed**: 2026-12-17

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| design-ui-designer | — | 9 | 2.56 | 11.56 | mandatory |
| testing-qa-verification-specialist | — | 13 | 1.79 | 14.79 | heuristic |
| engineering-senior-developer | — | 13 | 1.76 | 14.76 | heuristic |

- **Task type detected**: design
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Per-page findings (done)
- [x] Task 2: Out of scope and README (done)

## Files Modified
- `.planning/designs/ui-review/24-portal.md`
- `.planning/designs/ui-review/README.md`

## Verification Results
4/4 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `test -f .planning/designs/ui-review/24-portal.md` | 0 | PASS |
| `grep -q '^## Out of scope' .planning/designs/ui-review/24-portal.md` | 0 | PASS |
| `grep -q '24-portal.md' .planning/designs/ui-review/README.md` | 0 | PASS |
| `test $(grep -c '_To be agreed with the owner._' .planning/designs/ui-review/24-portal.md) -ge 7` | 0 | PASS |

## Key Decisions
- Only one new convention, P1 (downloads), because it repeats on four pages (Tickets, Invoices, Invoice detail, Devices) and no earlier convention covers it. Wording, loading and phone issues reuse C1-C9, B1-B6, S1-S3 and A1.
- Dates, theme button, loading and phone tabs are one "shell" section, so they are not repeated on every page.
- Tabs on phones: recommended S1's select, with a scrolling tab row offered as B because the portal has only 3 to 5 short labels.

## Issues Encountered
- Screenshot `portal-invoice` is blank at both widths, so Invoice detail has no visual evidence.
- The sign-in 404 at 1280 px has no named resource. It is listed as a developer item, not a design question.
- The Appointments upcoming and past lists, SSO notices, the "link cannot be used" page, custom fields and closed tickets were not captured. They are judged from the code and marked "from the code".

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | info | api-contract | Whether to add the company name to the public portal login-options response (sign-in page), the company time zone and contact details to portal responses, and payments to the portal invoice detail. | pending | INVALID: type "api-contract" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |

- #1 context: Proposals Sign-in I1 B, Appointments I2 A, My details I1 A and Invoice detail I2 A need these. Each is optional and has an alternative that needs no API change. Not for this plan to decide.

## Handoff Context
- **Key outputs**: .planning/designs/ui-review/24-portal.md; .planning/designs/ui-review/README.md
- **Decisions made**: Only one new convention, P1 (downloads), because it repeats on four pages (Tickets, Invoices, Invoice detail, Devices) and no earlier convention covers it. Wording, loading and phone issues reuse C1-C9, B1-B6, S1-S3 and A1.; Dates, theme button, loading and phone tabs are one "shell" section, so they are not repeated on every page.; Tabs on phones: recommended S1's select, with a scrolling tab row offered as B because the portal has only 3 to 5 short labels.
- **Open questions**: (none)
- **Conventions established**: Owner session order: P1 first, then shell, then pages.; Several proposals depend on owner answers listed in Out of scope. Examples are the company name on the sign-in page (an API change), a payments-received line on the invoice, the company's time zone for appointments, which statuses mean "Waiting for you", and the "no access" wording for Sam.; Build plans must follow only the Agreed lines.

## Requirements Covered
(none)

## Token Usage
10 requests, 760369 input tokens (660431 cached), 27993 output tokens, $0.6619
