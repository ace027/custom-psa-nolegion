# Plan 23-02 Summary: Findings and proposals for projects, reports, knowledge and admin

## Result
**Status**: Complete with Warnings
**Wave**: 2
**Agent**: design-ui-designer
**Completed**: 2026-12-16

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| design-ui-designer | — | 11 | 2.43 | 13.43 | mandatory |
| testing-qa-verification-specialist | — | 15 | 1.72 | 16.72 | heuristic |
| design-ux-researcher | — | 13 | 1.92 | 14.92 | heuristic |

- **Task type detected**: design
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Per-page findings (done)
- [x] Task 2: Out of scope and conventions (done)

## Files Modified
- `.planning/designs/ui-review/23-admin-reports.md`
- `.planning/designs/ui-review/README.md`

## Verification Results
4/4 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `test -f .planning/designs/ui-review/23-admin-reports.md` | 0 | PASS |
| `grep -q '^## Out of scope' .planning/designs/ui-review/23-admin-reports.md` | 0 | PASS |
| `grep -q '^## Menus' .planning/designs/ui-review/23-admin-reports.md` | 0 | PASS |
| `test $(grep -c '_To be agreed with the owner._' .planning/designs/ui-review/23-admin-reports.md) -ge 15` | 0 | PASS |

## Key Decisions
- Menus recommendations: Procurement becomes one Finance entry (only admin and billing hold procurement:read). Warranty moves to Clients & sales. All admin pages move under /admin/ with the sub-nav, with redirects from the old URLs.

## Issues Encountered
- The API keys 404 comes from the dev proxy: in `frontend/vite.config.ts` the `"/api"` rule also catches `/api-keys`. Production is fine because Caddy only proxies `/api/*`. The fix is in a file this phase may not touch, so it is a proposal only (API keys I1).

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | info | out-of-scope-file | Should the dev proxy in frontend/vite.config.ts match "/api/" instead of "/api" (or should /api-keys move to /admin/api-keys, Menus M3 A)? | pending | INVALID: type "out-of-scope-file" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |

- #1 context: In development and in the UI review capture, loading /api-keys directly is proxied to the backend and returns 404. frontend/ is forbidden in this plan, so this is only proposed in 23-admin-reports.md (API keys I1) for the build plans.

## Handoff Context
- **Key outputs**: .planning/designs/ui-review/23-admin-reports.md; .planning/designs/ui-review/README.md
- **Decisions made**: Menus recommendations: Procurement becomes one Finance entry (only admin and billing hold procurement:read). Warranty moves to Clients & sales. All admin pages move under /admin/ with the sub-nav, with redirects from the old URLs.
- **Open questions**: (none)
- **Conventions established**: The owner session should agree A1-A2 first, then each page's Agreed line. The 10 Out of scope items include profitability figures that look wrong (Revenue $0.00 against $3,355.88 open in Aging, Fabrikam margin −$1,440.00, 5h 40m with no cost rate) and techs seeing project budgets.

## Requirements Covered
- Owner request 2026-12-13
- Phase 22 I4 carry-over

## Token Usage
33 requests, 3957647 input tokens (3769456 cached), 40235 output tokens, $2.4995
