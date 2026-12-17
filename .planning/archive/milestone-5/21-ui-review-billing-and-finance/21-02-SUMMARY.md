# Plan 21-02 Summary: Billing findings and proposals

## Result
**Status**: Complete
**Wave**: 2
**Agent**: design-ui-designer
**Completed**: 2026-12-14

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| design-ui-designer | — | 14 | 2.25 | 16.25 | mandatory |
| engineering-senior-developer | — | 20 | 1.56 | 21.56 | heuristic |
| engineering-frontend-developer | — | 18 | 2.22 | 20.22 | heuristic |

- **Task type detected**: design
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Look at every screen and page (done)
- [x] Task 2: Write 21-billing.md (done)
- [x] Task 3: Billing conventions in README (done)

## Files Modified
- `.planning/designs/ui-review/21-billing.md`
- `.planning/designs/ui-review/README.md`

## Verification Results
6/6 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `test -f .planning/designs/ui-review/21-billing.md` | 0 | PASS |
| `grep -q '^## Billing conventions' .planning/designs/ui-review/README.md` | 0 | PASS |
| `test $(grep -c '_To be agreed with the owner._' .planning/designs/ui-review/21-billing.md) -ge 14` | 0 | PASS |
| `test -f .triad/ui/review/billing/findings.md` | 0 | PASS |
| `for s in 'Billing navigation' 'Monthly runs' 'Run detail' 'Invoices' 'Invoice detail' 'Receivables' 'Client emails' 'Payments' 'Credit memos' 'Late fees' 'Agreements' 'Products' 'Rates' 'Billing reports'; do grep -q "^## $s" .planning/designs/ui-review/21-billing.md \|\| exit 1; done` | 0 | PASS |
| `grep -q '^## Cross-page conventions' .planning/designs/ui-review/README.md` | 0 | PASS |

## Key Decisions
- The run-detail and finalized invoice-detail captures only show "Loading…", so I judged those two pages from the code and said so in each section.

## Issues Encountered
- .planning/memory/PREFERENCES.md was already modified before I started; I did not touch it, so leave it out of this plan's commit.

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | info | scope | Where procurement (orders and vendors, inventory, markup rules) gets reviewed: a follow-up capture in phase 21 or a move to phase 23. | approved | Owner 2026-12-14: procurement is reviewed in phase 22 (clients and sales), whose roadmap pages already list it. |

- #1 context: The README group table listed procurement for phase 21, but the 21-01 capture groups and the 21-02 success criteria leave it out. The README row now says "procurement not captured, see the document", and 21-billing.md lists it under Out of scope item 6.

## Handoff Context
- **Key outputs**: .planning/designs/ui-review/21-billing.md; .planning/designs/ui-review/README.md
- **Decisions made**: The run-detail and finalized invoice-detail captures only show "Loading…", so I judged those two pages from the code and said so in each section.
- **Open questions**: (none)
- **Conventions established**: The capture spec should wait for the page title on run-detail and invoice-detail-final; both caught "Loading…" (the same problem phase 20 had).

## Requirements Covered
- R21-2

## Token Usage
28 requests, 3306195 input tokens (3108164 cached), 47053 output tokens, $2.5528
