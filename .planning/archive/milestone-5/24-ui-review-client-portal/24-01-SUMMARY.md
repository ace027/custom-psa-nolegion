# Plan 24-01 Summary: Portal capture groups

## Result
**Status**: Complete
**Wave**: 1
**Agent**: engineering-senior-developer
**Completed**: 2026-12-17

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-senior-developer | — | 23 | 1.76 | 24.76 | heuristic |
| testing-qa-verification-specialist | — | 18 | 1.79 | 19.79 | heuristic |
| engineering-backend-architect | — | 17 | 1.61 | 18.61 | heuristic |

- **Task type detected**: implementation
- **Confidence**: HIGH
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Dev-only portal link CLI (done)
- [x] Task 2: Spec and e2e support for portal groups (done)
- [x] Task 3: Capture and prune (done)

## Files Modified
- `backend/app/dev_portal_link.py`
- `backend/tests/test_dev_portal_link.py`
- `frontend/e2e/ui-review-groups.ts`
- `frontend/e2e/ui-review.spec.ts`
- `scripts/e2e.sh`

## Verification Results
6/6 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd backend && python -m pytest -q tests/test_dev_portal_link.py` | 0 | PASS |
| `cd frontend && npm run typecheck` | 0 | PASS |
| `UI_REVIEW_GROUP=portal CHROMIUM_PATH=/opt/pw-browsers/chromium bash scripts/e2e.sh e2e/ui-review.spec.ts` | 0 | PASS |
| `UI_REVIEW_GROUP=portal-limited CHROMIUM_PATH=/opt/pw-browsers/chromium bash scripts/e2e.sh e2e/ui-review.spec.ts` | 0 | PASS |
| `test -f .triad/ui/review/portal/findings.json && test -f .triad/ui/review/portal-limited/findings.json` | 0 | PASS |
| `cd backend && ruff check app tests && ruff format --check app tests` | 0 | PASS |

## Key Decisions
- The CLI looks the contact up directly. `find_contact_by_email` would not do, because it only returns contacts that already have portal access.
- Archived contacts are ignored, so "exactly one contact" counts only active ones.
- The Invoices redirect for the limited group is recorded as an extra row, `portal-invoices-redirect` (1280 only). It has no screenshot, and the row errors if the page does not land on `/portal/tickets`.

## Issues Encountered
- `portal-login` records a 401 on `GET /api/v1/portal/me` at both widths. This is expected, since the visitor is signed out. At 1280 it also records a 404 console error (the 404 resource is unknown). The owner review should treat it as noise or look into it.

## Escalations
(none)

## Handoff Context
- **Key outputs**: backend/app/dev_portal_link.py; backend/tests/test_dev_portal_link.py; frontend/e2e/ui-review-groups.ts; frontend/e2e/ui-review.spec.ts; scripts/e2e.sh
- **Decisions made**: The CLI looks the contact up directly. `find_contact_by_email` would not do, because it only returns contacts that already have portal access.; Archived contacts are ignored, so "exactly one contact" counts only active ones.; The Invoices redirect for the limited group is recorded as an extra row, `portal-invoices-redirect` (1280 only). It has no screenshot, and the row errors if the page does not land on `/portal/tickets`.
- **Open questions**: (none)
- **Conventions established**: Screenshots and `findings.json` and `findings.md` are in `.triad/ui/review/portal/` and `.triad/ui/review/portal-limited/`.; `portal-ticket` opens ticket 1 for Dana and ticket 2 for Sam.; `.planning/STATE.md` and `.planning/memory/PREFERENCES.md` show as modified in git, but I did not touch them.

## Requirements Covered
(none)

## Token Usage
13 requests, 764671 input tokens (693240 cached), 9462 output tokens, $0.4118
