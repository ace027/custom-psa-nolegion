---
phase: 31-remote-shell-and-hardware-key-registration
compacted: 2026-12-19
original_summaries: [31-01-SUMMARY.md, 31-02-SUMMARY.md, 31-03-SUMMARY.md]
requirements_satisfied: [REQ-22]
---

# Phase 31: Remote shell and hardware-key registration — Compacted Summary

## Deliverables
- 31-01 Shell and key proxy routes, recording pass-through, ws_base and CSP (Complete with Warnings): backend/app/integrations/custom_rmm.py, backend/app/routers/auth.py, backend/app/routers/rmm.py, backend/tests/test_rmm_connect.py, backend/tests/test_rmm_proxy.py, deploy/Caddyfile, docker-compose.yml, docs/INTEGRATIONS.md, docs/api/openapi.json, docs/dev-server.md
- 31-02 WebAuthn helpers and hardware-key registration page (Complete): frontend/src/Navigation.test.tsx
- 31-03 Shell dialog, xterm terminal and recordings on the device page (Complete with Warnings): frontend/package-lock.json, frontend/package.json, frontend/src/pages/rmm/RmmDevice.test.tsx, frontend/src/pages/rmm/RmmDevice.tsx, frontend/src/rmm/RmmShell.test.tsx, frontend/src/rmm/RmmShell.tsx, frontend/src/rmm/ShellDialog.test.tsx, frontend/src/rmm/ShellDialog.tsx, frontend/src/rmm/types.ts

## Decisions
- 31-01: the 50 MiB cap applies to every proxied answer, not only recordings (one code path; it also bounds rmm_runs calls, which already map VendorError to 502)
- 31-02: I did not edit the existing source files because they already match the plan's interfaces and edge cases.
- 31-03: Socket frames follow relay.rs: binary frames carry terminal bytes both ways; text frames are JSON, `{"type":"resize","cols","rows"}` from the browser and `{"typ

## Conventions and Open Questions
- 31-01 convention: GET /api/v1/auth/rmm/status -> {connected, configured, connect_url, ws_base: string|null}
- 31-01 convention: the terminal connects to ws_base + ws_url from the open answer
- 31-02 convention: webauthn.ts exports signGrant, ShellGrant and SignedGrant for plan 31-03.
- 31-02 convention: The RmmKeys.tsx and navConfig.ts changes are not mine
- 31-02 convention: I could not tell from the tree who added them earlier.
- 31-03 convention: RmmShell({wsBase, wsUrl, sessionId, onClose}) and ShellDialog({agentId, osFamily, onOpened, onClose}) are exported as defaults
- 31-03 convention: rmmStatusQuery is exported from ShellDialog.tsx.

## Files Modified
| File | Change |
|------|--------|
| `backend/app/integrations/custom_rmm.py` | 31-01: Shell and key proxy routes, recording pass-through, ws_base and CSP |
| `backend/app/routers/auth.py` | 31-01: Shell and key proxy routes, recording pass-through, ws_base and CSP |
| `backend/app/routers/rmm.py` | 31-01: Shell and key proxy routes, recording pass-through, ws_base and CSP |
| `backend/tests/test_rmm_connect.py` | 31-01: Shell and key proxy routes, recording pass-through, ws_base and CSP |
| `backend/tests/test_rmm_proxy.py` | 31-01: Shell and key proxy routes, recording pass-through, ws_base and CSP |
| `deploy/Caddyfile` | 31-01: Shell and key proxy routes, recording pass-through, ws_base and CSP |
| `docker-compose.yml` | 31-01: Shell and key proxy routes, recording pass-through, ws_base and CSP |
| `docs/INTEGRATIONS.md` | 31-01: Shell and key proxy routes, recording pass-through, ws_base and CSP |
| `docs/api/openapi.json` | 31-01: Shell and key proxy routes, recording pass-through, ws_base and CSP |
| `docs/dev-server.md` | 31-01: Shell and key proxy routes, recording pass-through, ws_base and CSP |
| `frontend/src/Navigation.test.tsx` | 31-02: WebAuthn helpers and hardware-key registration page |
| `frontend/package-lock.json` | 31-03: Shell dialog, xterm terminal and recordings on the device page |
| `frontend/package.json` | 31-03: Shell dialog, xterm terminal and recordings on the device page |
| `frontend/src/pages/rmm/RmmDevice.test.tsx` | 31-03: Shell dialog, xterm terminal and recordings on the device page |
| `frontend/src/pages/rmm/RmmDevice.tsx` | 31-03: Shell dialog, xterm terminal and recordings on the device page |
| `frontend/src/rmm/RmmShell.test.tsx` | 31-03: Shell dialog, xterm terminal and recordings on the device page |
| `frontend/src/rmm/RmmShell.tsx` | 31-03: Shell dialog, xterm terminal and recordings on the device page |
| `frontend/src/rmm/ShellDialog.test.tsx` | 31-03: Shell dialog, xterm terminal and recordings on the device page |
| `frontend/src/rmm/ShellDialog.tsx` | 31-03: Shell dialog, xterm terminal and recordings on the device page |
| `frontend/src/rmm/types.ts` | 31-03: Shell dialog, xterm terminal and recordings on the device page |

## Verification
- 31-01 (REQ-22): 5/5 verification commands passed
- 31-02 (REQ-22): 4/4 verification commands passed
- 31-03 (REQ-22): 4/4 verification commands passed

## Agents
- 31-01: engineering-security-engineer
- 31-02: engineering-frontend-developer
- 31-03: engineering-frontend-developer

## Also Covered
- frontend/src/rmm/webauthn.ts
- frontend/src/rmm/webauthn.test.ts
- frontend/src/pages/rmm/RmmKeys.tsx
- frontend/src/pages/rmm/RmmKeys.test.tsx
- frontend/src/nav/navConfig.ts
- frontend/src/App.tsx
