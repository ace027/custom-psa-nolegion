# Plan 24-07 Summary: Full suites and portal recapture

## Result
**Status**: Partial
**Wave**: 4
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-17
**Failure Class**: BLOCKER — Error: expect(locator).toBeVisible() failed

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 7 | 2.78 | 9.78 | mandatory |
| engineering-senior-developer | — | 20 | 1.81 | 21.81 | heuristic |
| testing-qa-verification-specialist | — | 15 | 1.85 | 16.85 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Full suite (done)
- [ ] Task 2: Captures (failed)

## Files Modified
- `frontend/src/Integrations.test.tsx`

## Verification Results
3/7 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npm run typecheck` | 0 | PASS |
| `cd frontend && npx vitest run` | 0 | PASS |
| `UI_REVIEW_GROUP=portal CHROMIUM_PATH=/opt/pw-browsers/chromium bash scripts/e2e.sh e2e/ui-review.spec.ts` | 1 | FAIL |
| `node -e "const r=require('./.triad/ui/review/portal/findings.json');process.exit(r.some(x=>x.slug!=='portal-login'&&((x.consoleErrors\|\|[]).length\|\|(x.failedRequests\|\|[]).length\|\|x.overflowPx\|\|x.error))?1:0)"` | 1 | FAIL |
| `UI_REVIEW_GROUP=portal-limited CHROMIUM_PATH=/opt/pw-browsers/chromium bash scripts/e2e.sh e2e/ui-review.spec.ts` | 1 | FAIL |
| `node -e "const r=require('./.triad/ui/review/portal-limited/findings.json');process.exit(r.some(x=>(x.consoleErrors\|\|[]).length\|\|(x.failedRequests\|\|[]).length\|\|x.overflowPx\|\|x.error)?1:0)"` | 1 | FAIL |
| `cd frontend && npm run typecheck && npx vitest run` | 0 | PASS |

## Key Decisions
- I did not change `PortalShell.tsx` to satisfy the spec, because the agreed design uses a Section select on phone widths.

## Issues Encountered
- The spec's sign-in check at line 142 looks for the "Portal sections" nav with a Tickets link. The public captures end with the viewport at 390 px (`WIDTHS = [1280, 390]`), and `PortalShell` renders a select instead of that nav at phone width. The nav is never found. The Section combobox is visible in the page snapshot, so the portal itself signs in.
- The fix is one line in `ui-review.spec.ts`: either call `page.setViewportSize({ width: 1280, height: 900 })` before `page.goto("/portal/verify#token=...")`, or wait for `getByRole("combobox", { name: "Section" })` as an alternative to the nav link.
- BLOCKER: Error: expect(locator).toBeVisible() failed

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | blocker | out-of-scope file | Allow a one-line edit to `frontend/e2e/ui-review.spec.ts` (viewport reset to 1280 before the portal sign-in, or a phone-aware wait), or add that file to `files_modified`. | pending | INVALID: type "out-of-scope file" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |
| 2 | blocker | api | Resolve: Error: expect(locator).toBeVisible() failed | approved | frontend/e2e/ui-review.spec.ts is now in 24-07 files_modified. In the portal sign-in step, wait for either the 'Portal sections' Tickets link or the 'Section' combobox, whichever matches the current viewport. Then run both captures. |

- #1 context: The portal sign-in check in the spec predates the phone Section select. Without the edit neither portal capture can run, so Task 2 cannot be completed.
- #2 context: Verification failed (UI_REVIEW_GROUP=portal CHROMIUM_PATH=/opt/pw-browsers/chromium bash scripts/e2e.sh e2e/ui-review.spec.ts; node -e "const r=require('./.triad/ui/review/portal/findings.json');process.exit(r.some(x=>x.slug!=='portal-login'&&((x.consoleErrors//[]).length//(x.failedRequests//[]).length//x.overflowPx//x.error))?1:0)"; UI_REVIEW_GROUP=portal-limited CHROMIUM_PATH=/opt/pw-browsers/chromium bash scripts/e2e.sh e2e/ui-review.spec.ts; node -e "const r=require('./.triad/ui/review/portal-limited/findings.json');process.exit(r.some(x=>(x.consoleErrors//[]).length//(x.failedRequests//[]).length//x.overflowPx//x.error)?1:0)"); a BLOCKER is not auto-fixed.

## Handoff Context
- **Key outputs**: frontend/src/Integrations.test.tsx
- **Decisions made**: I did not change `PortalShell.tsx` to satisfy the spec, because the agreed design uses a Section select on phone widths.
- **Open questions**: (none)
- **Conventions established**: Once `ui-review.spec.ts` is fixed, rerun both captures and the two node flag checks. I have not seen any capture flags yet, so other fixes may turn up.

## Requirements Covered
(none)

### Failed verification output
`UI_REVIEW_GROUP=portal CHROMIUM_PATH=/opt/pw-browsers/chromium bash scripts/e2e.sh e2e/ui-review.spec.ts`
```
e2e/ui-review.spec.ts:90:3 › ui review capture › capture portal ───────────────────────────────

    Error: expect(locator).toBeVisible() failed

    Locator: getByRole('navigation', { name: 'Portal sections' }).getByRole('link', { name: 'Tickets' })
    Expected: visible
    Timeout: 5000ms
    Error: element(s) not found

    Call log:
      - Expect "toBeVisible" getByRole('navigation', { name: 'Portal sections' }).getByRole('link', { name: 'Tickets' }) with timeout 5000ms
      - waiting for getByRole('navigation', { name: 'Portal sections' }).getByRole('link', { name: 'Tickets' })


      140 |       }).trim();
      141 |       await page.goto(`/portal/verify#token=${token}`);
    > 142 |       await expect(page.getByRole("navigation", { name: "Portal sections" }).getByRole("link", { name: "Tickets" })).toBeVisible();
          |                                                                                                                      ^
      143 |     } else {
      144 |       await page.goto("/");
      145 |       await page.getByLabel("Email").fill(group.user);
        at /home/user/custom-psa-nolegion/frontend/e2e/ui-review.spec.ts:142:118

    Error Context: test-results/ui-review-ui-review-capture-capture-portal/error-context.md

  1 failed
    e2e/ui-review.spec.ts:90:3 › ui review capture › capture portal ────────────────────────────────
e2e: failed (exit 1). Logs: /tmp/psa-e2e.xF3PsS/api.log /tmp/psa-e2e.xF3PsS/web.log /tmp/psa-e2e.xF3PsS/setup.log

```
`node -e "const r=require('./.triad/ui/review/portal/findings.json');process.exit(r.some(x=>x.slug!=='portal-login'&&((x.consoleErrors||[]).length||(x.failedRequests||[]).length||x.overflowPx||x.error))?1:0)"`
```
node:internal/modules/cjs/loader:1433
  throw err;
  ^

Error: Cannot find module './.triad/ui/review/portal/findings.json'
Require stack:
- /home/user/custom-psa-nolegion/[eval]
    at Function._resolveFilename (node:internal/modules/cjs/loader:1430:15)
    at defaultResolveImpl (node:internal/modules/cjs/loader:1040:19)
    at resolveForCJSWithHooks (node:internal/modules/cjs/loader:1045:22)
    at Function._load (node:internal/modules/cjs/loader:1216:25)
    at wrapModuleLoad (node:internal/modules/cjs/loader:254:19)
    at Module.require (node:internal/modules/cjs/loader:1527:12)
    at require (node:internal/modules/helpers:147:16)
    at [eval]:1:9
    at runScriptInThisContext (node:internal/vm:209:10)
    at node:internal/process/execution:446:12 {
  code: 'MODULE_NOT_FOUND',
  requireStack: [ '/home/user/custom-psa-nolegion/[eval]' ]
}

Node.js v22.23.5

```
`UI_REVIEW_GROUP=portal-limited CHROMIUM_PATH=/opt/pw-browsers/chromium bash scripts/e2e.sh e2e/ui-review.spec.ts`
```
eview.spec.ts:90:3 › ui review capture › capture portal-limited ───────────────────────

    Error: expect(locator).toBeVisible() failed

    Locator: getByRole('navigation', { name: 'Portal sections' }).getByRole('link', { name: 'Tickets' })
    Expected: visible
    Timeout: 5000ms
    Error: element(s) not found

    Call log:
      - Expect "toBeVisible" getByRole('navigation', { name: 'Portal sections' }).getByRole('link', { name: 'Tickets' }) with timeout 5000ms
      - waiting for getByRole('navigation', { name: 'Portal sections' }).getByRole('link', { name: 'Tickets' })


      140 |       }).trim();
      141 |       await page.goto(`/portal/verify#token=${token}`);
    > 142 |       await expect(page.getByRole("navigation", { name: "Portal sections" }).getByRole("link", { name: "Tickets" })).toBeVisible();
          |                                                                                                                      ^
      143 |     } else {
      144 |       await page.goto("/");
      145 |       await page.getByLabel("Email").fill(group.user);
        at /home/user/custom-psa-nolegion/frontend/e2e/ui-review.spec.ts:142:118

    Error Context: test-results/ui-review-ui-review-capture-capture-portal-limited/error-context.md

  1 failed
    e2e/ui-review.spec.ts:90:3 › ui review capture › capture portal-limited ────────────────────────
e2e: failed (exit 1). Logs: /tmp/psa-e2e.IZoiV5/api.log /tmp/psa-e2e.IZoiV5/web.log /tmp/psa-e2e.IZoiV5/setup.log

```
`node -e "const r=require('./.triad/ui/review/portal-limited/findings.json');process.exit(r.some(x=>(x.consoleErrors||[]).length||(x.failedRequests||[]).length||x.overflowPx||x.error)?1:0)"`
```
node:internal/modules/cjs/loader:1433
  throw err;
  ^

Error: Cannot find module './.triad/ui/review/portal-limited/findings.json'
Require stack:
- /home/user/custom-psa-nolegion/[eval]
    at Function._resolveFilename (node:internal/modules/cjs/loader:1430:15)
    at defaultResolveImpl (node:internal/modules/cjs/loader:1040:19)
    at resolveForCJSWithHooks (node:internal/modules/cjs/loader:1045:22)
    at Function._load (node:internal/modules/cjs/loader:1216:25)
    at wrapModuleLoad (node:internal/modules/cjs/loader:254:19)
    at Module.require (node:internal/modules/cjs/loader:1527:12)
    at require (node:internal/modules/helpers:147:16)
    at [eval]:1:9
    at runScriptInThisContext (node:internal/vm:209:10)
    at node:internal/process/execution:446:12 {
  code: 'MODULE_NOT_FOUND',
  requireStack: [ '/home/user/custom-psa-nolegion/[eval]' ]
}

Node.js v22.23.5

```

## Token Usage
15 requests, 548628 input tokens (511309 cached), 4348 output tokens, $0.2390
