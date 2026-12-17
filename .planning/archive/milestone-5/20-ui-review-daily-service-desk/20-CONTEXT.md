# Phase 20: UI review: daily service desk -- Context

## Phase Goal
The owner and Claude go through each daily service desk page together and agree how it should look and work; the agreed changes are then built and checked in a browser.

## Requirements Covered
- R20-1: every page in the group (dashboard, search, tickets list, ticket detail, dispatch, on-call, timesheet, expenses, and the app shell: nav rail, header, command palette, bookmarks, timer bar) has desktop 1280 and phone 390 screenshots
- R20-2: each page has checker findings, what works, numbered issues and 1-3 concrete proposals per issue with one recommended, in .planning/designs/ui-review/20-service-desk.md
- R20-3: cross-page conventions (page header, tables, filters, empty/loading/error states, buttons, forms, phone layout) are proposed once in .planning/designs/ui-review/README.md, so later groups (phases 21-24) reuse them
- R20-4 (after the session): every page has an 'Agreed' decision; the agreed changes are built (plans 20-03 onward, written after the session)

## What Already Exists (from prior phases)
- React 19 + TS + Tailwind frontend in frontend/src; routes in frontend/src/App.tsx; nav in frontend/src/nav/ (navConfig.ts, AdminLayout, CommandPalette, AllPages, bookmarks) from phase 16 (.planning/designs/16-navigation)
- scripts/e2e.sh runs Playwright specs from frontend/e2e/ against a throwaway stack (own DB, seeded with python -m app.seed, API with dev login, Vite); CHROMIUM_PATH=/opt/pw-browsers/chromium; specs sign in with the 'Email' field and 'Dev login' button (frontend/e2e/smoke.spec.ts); demo users admin@example.com and tech@example.com
- Triad ui-debug checker: node /root/.claude/plugins/cache/multi-model-orchestrator/triad/1.2.0/skills/ui-debug/check.cjs (cannot hold a signed-in session, so signed-in captures use the Playwright spec)
- Quick UI debug pass 2026-12-13 (eff530c, c7c9d09): main scrolls horizontally at 390 px and is position:relative; dashboard contrast fixed; open: tables scroll with their page filters instead of on their own (~52 raw tables)
- .triad/ is git-ignored, so screenshots there stay out of git but can be opened by the owner

## Key Design Decisions
- Owner choice 2026-12-13: review group by group (20 service desk, 21 billing and finance, 22 clients and sales, 23 projects/reports/knowledge/admin, 24 client portal); each group is reviewed, agreed, built and checked before the next
- Owner choice: Claude brings screenshots and findings plus 1-3 proposals per issue with a recommendation; no HTML mockups
- Phase shape: 20-01 builds a reusable capture spec, 20-02 captures this group and writes the proposals; then the owner and Claude hold the review session and record 'Agreed' per page; only then are the build plans (20-03+) written from the agreements with plan_write only=[...]
- Capture plans never change the app (frontend/src and backend are forbidden); fixes come only from agreed decisions
- Service desk pages are captured signed in as the tech (the main user of these screens); the shell is also captured as admin to show the fuller nav
- Screenshots go to .triad/ui/review/<group>/<slug>-<width>.png (git-ignored); the review documents in .planning/designs/ui-review/ are committed

## Plan Structure
- **Plan 20-01 (Wave 1)**: Reusable UI review capture spec -- A Playwright spec that, for a named review group, signs in as a chosen demo user and saves screenshots of each page and key state at 1280 and 390 px, with console errors, failed requests and overflow per page, so every review group (phases 20-24) can be captured with one command.
- **Plan 20-02 (Wave 2)**: Service desk findings and proposals -- Look at every service desk screenshot, read the page code, and write per page what works, the numbered issues and 1-3 concrete proposals per issue with one recommended; also propose the cross-page conventions every group will reuse.
