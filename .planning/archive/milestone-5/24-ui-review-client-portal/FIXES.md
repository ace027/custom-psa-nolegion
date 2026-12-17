# Phase 24: UI review: client portal — Review Fixes

Fixes applied by the review loop, one section per cycle. Re-review decides whether each one holds.

## Cycle 1

**Date**: 2026-12-17
**Checks**: 20/21 passed
**Files changed**: `backend/app/portal_files.py`, `backend/tests/test_portal_polish.py`, `frontend/src/portal/InvoicePage.tsx`, `frontend/src/portal/PortalAttachments.tsx`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-001 | major | `frontend/src/portal/InvoicePage.tsx` | engineering-frontend-developer | fix applied | F-001 fixed in InvoicePage.tsx. DataTable's rowKey does not receive an index, so the rows are now built as `lines.map((l, n) => ({ ...l, n }))` and keyed on `n`. Two identical invoice lines now get distinct React keys. |
| F-006 | major | `backend/app/portal_files.py (with frontend/src/portal/PortalAttachments.tsx, frontend/src/portal/TicketPage.tsx)` | engineering-senior-developer | fix applied | Chose the rule "uploads allowed on closed tickets". The 409 is gone, and the existing reopen_on_customer_activity already reopens closed tickets. The upload now also invalidates ["portal","ticket",id] and ["portal","tickets"]. |
