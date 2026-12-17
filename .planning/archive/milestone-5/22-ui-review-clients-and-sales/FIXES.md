# Phase 22: UI review: clients and sales — Review Fixes

Fixes applied by the review loop, one section per cycle. Re-review decides whether each one holds.

## Cycle 1

**Date**: 2026-12-16
**Checks**: 22/24 passed
**Files changed**: `backend/app/repositories.py`, `backend/app/routers/organizations.py`, `backend/app/schemas.py`, `backend/tests/test_organizations.py`, `docs/api/openapi.json`, `frontend/src/Clients.test.tsx`, `frontend/src/PortalPolish.test.tsx`, `frontend/src/Procurement.test.tsx`, `frontend/src/pages/OrganizationDetail.tsx`, `frontend/src/pages/Organizations.tsx`, `frontend/src/pages/WarrantyReport.tsx`, `frontend/src/pages/procurement/Inventory.tsx`, `frontend/src/pages/procurement/MarkupRules.tsx`, `frontend/src/pages/procurement/PurchaseOrders.tsx`, `frontend/src/pages/procurement/Vendors.tsx`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-001 | major | `frontend/src/pages/procurement/PurchaseOrders.tsx (also Inventory.tsx:55, MarkupRules.tsx:33, Vendors.tsx:83)` | engineering-frontend-developer | fix applied | All seven findings are fixed. Backend org tests plus the OpenAPI freshness test (30 passed, 1 skipped; 5 passed) and the vitest suite (586 of 587 passed; the one failure was Clients.test.tsx, since fixed and re-run green) pass. I did not run the triad:ui-debug browser check. |
| F-002 | major | `frontend/src/pages/procurement/Inventory.tsx` | engineering-frontend-developer | fix applied | All seven findings are fixed. Backend org tests plus the OpenAPI freshness test (30 passed, 1 skipped; 5 passed) and the vitest suite (586 of 587 passed; the one failure was Clients.test.tsx, since fixed and re-run green) pass. I did not run the triad:ui-debug browser check. |
| F-003 | major | `frontend/src/pages/procurement/MarkupRules.tsx` | engineering-frontend-developer | fix applied | All seven findings are fixed. Backend org tests plus the OpenAPI freshness test (30 passed, 1 skipped; 5 passed) and the vitest suite (586 of 587 passed; the one failure was Clients.test.tsx, since fixed and re-run green) pass. I did not run the triad:ui-debug browser check. |
| F-004 | major | `frontend/src/pages/WarrantyReport.tsx` | engineering-frontend-developer | fix applied | All seven findings are fixed. Backend org tests plus the OpenAPI freshness test (30 passed, 1 skipped; 5 passed) and the vitest suite (586 of 587 passed; the one failure was Clients.test.tsx, since fixed and re-run green) pass. I did not run the triad:ui-debug browser check. |
| F-005 | major | `frontend/src/pages/procurement/PurchaseOrders.tsx` | engineering-frontend-developer | fix applied | All seven findings are fixed. Backend org tests plus the OpenAPI freshness test (30 passed, 1 skipped; 5 passed) and the vitest suite (586 of 587 passed; the one failure was Clients.test.tsx, since fixed and re-run green) pass. I did not run the triad:ui-debug browser check. |
| F-006 | major | `frontend/src/pages/OrganizationDetail.tsx` | engineering-frontend-developer | fix applied | All seven findings are fixed. Backend org tests plus the OpenAPI freshness test (30 passed, 1 skipped; 5 passed) and the vitest suite (586 of 587 passed; the one failure was Clients.test.tsx, since fixed and re-run green) pass. I did not run the triad:ui-debug browser check. |
| F-007 | major | `frontend/src/pages/Organizations.tsx` | engineering-frontend-developer | fix applied | All seven findings are fixed. Backend org tests plus the OpenAPI freshness test (30 passed, 1 skipped; 5 passed) and the vitest suite (586 of 587 passed; the one failure was Clients.test.tsx, since fixed and re-run green) pass. I did not run the triad:ui-debug browser check. |

## Cycle 2

**Date**: 2026-12-16
**Checks**: 22/24 passed
**Files changed**: `frontend/src/Procurement.test.tsx`, `frontend/src/pages/procurement/Inventory.tsx`, `frontend/src/pages/procurement/PurchaseOrders.tsx`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-009 | major | `frontend/src/pages/procurement/Inventory.tsx (same query in PurchaseOrders.tsx:85 and WarrantyReport.tsx:22)` | engineering-frontend-developer | not fixed | partial |

## Cycle 3

**Date**: 2026-12-16
**Checks**: 22/24 passed
**Files changed**: `frontend/src/lookups.ts`, `frontend/src/pages/Automation.tsx`, `frontend/src/pages/Expenses.tsx`, `frontend/src/pages/WarrantyReport.tsx`, `frontend/src/pages/crm/Pipeline.tsx`, `frontend/src/pages/procurement/Inventory.tsx`, `frontend/src/pages/procurement/PurchaseOrders.tsx`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-011 | major | `frontend/src/pages/procurement/Inventory.tsx (same key and call in PurchaseOrders.tsx:85)` | engineering-frontend-developer | fix applied | Added a shared `useAllOrgs()` hook in lookups.ts. It uses the key ["orgs-all"], calls /organizations?limit=200, and normalises the array-or-items response. Inventory, PurchaseOrders, Pipeline, Expenses, Automation and WarrantyReport now all use it, so every page gets the same list whichever one opens first. |
| F-012 | major | `frontend/src/pages/procurement/Inventory.tsx` | engineering-frontend-developer | fix applied | Added a shared `useAllOrgs()` hook in lookups.ts. It uses the key ["orgs-all"], calls /organizations?limit=200, and normalises the array-or-items response. Inventory, PurchaseOrders, Pipeline, Expenses, Automation and WarrantyReport now all use it, so every page gets the same list whichever one opens first. |
| F-013 | major | `frontend/src/pages/procurement/Inventory.tsx (same in PurchaseOrders.tsx:85)` | engineering-frontend-developer | fix applied | Added a shared `useAllOrgs()` hook in lookups.ts. It uses the key ["orgs-all"], calls /organizations?limit=200, and normalises the array-or-items response. Inventory, PurchaseOrders, Pipeline, Expenses, Automation and WarrantyReport now all use it, so every page gets the same list whichever one opens first. |
