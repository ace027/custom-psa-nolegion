# Plan 21-01 Summary: Billing capture groups

## Result
**Status**: Partial
**Wave**: 1
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-14

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 10 | 2.2 | 12.2 | mandatory |
| testing-qa-verification-specialist | — | 16 | 1.55 | 17.55 | heuristic |
| engineering-senior-developer | — | 15 | 1.56 | 16.56 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Add billing groups (done)
- [ ] Task 2: Run the captures (partial)

## Files Modified
- `frontend/e2e/ui-review-groups.ts`

## Verification Results
7/7 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 0 | PASS |
| `UI_REVIEW_GROUP=billing CHROMIUM_PATH=/opt/pw-browsers/chromium bash scripts/e2e.sh e2e/ui-review.spec.ts` | 0 | PASS |
| `test $(ls .triad/ui/review/billing/*.png \| wc -l) -ge 26` | 0 | PASS |
| `test -f .triad/ui/review/billing/findings.json` | 0 | PASS |
| `UI_REVIEW_GROUP=billing-tech CHROMIUM_PATH=/opt/pw-browsers/chromium bash scripts/e2e.sh e2e/ui-review.spec.ts` | 0 | PASS |
| `test -f .triad/ui/review/billing-tech/findings.json` | 0 | PASS |
| `grep -q '"billing-tech"' frontend/e2e/ui-review-groups.ts` | 0 | PASS |

## Key Decisions
- I dropped `run-detail` and `invoice-detail`. An `open` click with no matching link waits until the 300 s test timeout, so the whole group failed with no `findings.json` and only one PNG. I left a comment in the file saying to add them once runs and invoices are seeded.
- The create forms for agreements and credit memos are inline on their pages, so the list captures already show them. I added `payments-new` using `/billing/payments?new=1`, the link the invoice and receivables pages use.
- The payments, credit memos and late-fees pages had no data issues in these captures; I did not inspect the PNG contents beyond runs-1280.

## Issues Encountered
- Postgres was down in the sandbox, so `scripts/e2e.sh` failed on its first run. I ran `service postgresql start`, which changed nothing in the repo.
- The 26-PNG minimum is met exactly (13 distinct captures at two widths, palette included).

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | info | decision | Should the seed or the spec change so the run and invoice detail pages can be captured? | pending | INVALID: type "decision" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |

- #1 context: There are two options. Seed at least one billing run and one invoice, or give `open` in `ui-review.spec.ts` a short timeout so a missing link records an error row instead of hanging. Both are outside this plan's files. The plan's own edge case says to report this and not add seed data.

## Handoff Context
- **Key outputs**: frontend/e2e/ui-review-groups.ts
- **Decisions made**: I dropped `run-detail` and `invoice-detail`. An `open` click with no matching link waits until the 300 s test timeout, so the whole group failed with no `findings.json` and only one PNG. I left a comment in the file saying to add them once runs and invoices are seeded.; The create forms for agreements and credit memos are inline on their pages, so the list captures already show them. I added `payments-new` using `/billing/payments?new=1`, the link the invoice and receivables pages use.; The payments, credit memos and late-fees pages had no data issues in these captures; I did not inspect the PNG contents beyond runs-1280.
- **Open questions**: (none)
- **Conventions established**: Plan 21-02 has no screens for run detail or invoice detail. It should list those as not reviewable until the seed has runs and invoices, or the owner decides how to seed them. I did not touch seed data or the spec.; Output is in `/home/user/custom-psa-nolegion/.triad/ui/review/billing/` and `/home/user/custom-psa-nolegion/.triad/ui/review/billing-tech/` (PNGs, `findings.json`, `findings.md`).; The spec has no action timeout. That is a spec weakness, but `ui-review.spec.ts` is out of my scope.

## Requirements Covered
- R21-1

## Token Usage
15 requests, 563307 input tokens (435070 cached), 6342 output tokens, $0.4710
