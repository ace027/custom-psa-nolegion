# Phase 33: Remove NinjaOne and push sites on client link — Review Fixes

Fixes applied by the review loop, one section per cycle. Re-review decides whether each one holds.

## Cycle 1

**Date**: 2026-12-21
**Checks**: 17/17 passed
**Files changed**: `backend/tests/test_seed_and_migrations.py`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-001 | major | `backend/tests/test_seed_and_migrations.py` | engineering-backend-architect | fix applied | F-001 fixed. The 0051 migration test now seeds an organization and, for both a ninjaone and an rmm integration, an asset, asset_sources, integration_client_maps, sync_runs and rmm_alerts row at revision 0050. After upgrade it asserts the ninjaone dependents are gone and exactly one rmm row survives in each of the four tables. |
