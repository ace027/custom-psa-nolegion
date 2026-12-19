# Phase 31: Security Review

**Verdict**: PASS
**Unresolved blockers for ship**: 0

## OWASP Top 10
| # | Category | Result | Evidence |
|---|---|---|---|
| A1 | Injection | PASS | Proxy paths are matched against the ROUTES allowlist with SEGMENT `[A-Za-z0-9_-]{1,64}` and '%' rejected (backend/app/routers/rmm.py:38-90); no SQL or shell built from input |
| A2 | Broken Authentication | PASS | Shell needs rmm:act, the technician's delegated token (never the app token) and a hardware-key co-signed grant (frontend/src/rmm/webauthn.ts:69); the RMM checks the assertion; the shell ticket is 60 s single-use |
| A3 | Sensitive Data Exposure | PASS | Proxy failure log has method, path and exception type only, no query or token (rmm.py _forward); ws_base drops userinfo (auth.py _ws_base) |
| A4 | XXE | N/A | No XML parsing |
| A5 | Broken Access Control | PASS | technicians/me is literal, so no technician can register keys for another; recording GET needs rmm:act; the RMM role is the final check |
| A6 | Security Misconfiguration | PASS | CSP connect-src adds only {$RMM_WS_ORIGIN}; empty means 'self' only, so the shell fails closed (deploy/Caddyfile) |
| A7 | XSS | PASS | Non-JSON RMM answers (recordings) are sent as attachments with nosniff, never rendered on the PSA origin; terminal output goes to xterm, not the DOM; no dangerouslySetInnerHTML |
| A8 | Insecure Deserialization | PASS | Only JSON.parse of control frames, in try/catch, fields read as plain values |
| A9 | Known Vulnerabilities | PASS | Dependency audit clean; new deps @xterm/xterm and @xterm/addon-fit |
| A10 | Logging and Monitoring | PASS | Proxy failures logged; shell opens and recording reads are audited by the RMM |

## STRIDE
| Boundary | Threat | Category | Attack Vector | Mitigation | Status |
|---|---|---|---|---|---|
| Browser to PSA proxy | Technician calls RMM routes outside their rights | Elevation of privilege | Crafted proxy path | ROUTES allowlist with per-route PSA permission, SEGMENT regex, then the RMM role | MITIGATED |
| Browser to PSA proxy | CSRF on shell grant or key registration | Spoofing | Cross-site POST | SameSite session cookie plus required X-Requested-With header | MITIGATED |
| Browser to RMM WebSocket | Stolen session opens a shell | Spoofing | Hijacked PSA session | Hardware-key co-sign per shell plus a 60 s single-use ticket | MITIGATED |
| Browser to RMM WebSocket | Ticket sent to the wrong host | Information disclosure | Malformed ws_url from the RMM joined to ws_base | CSP connect-src limits sockets to RMM_WS_ORIGIN; ws_url comes from the trusted RMM | PARTIAL |
| PSA to RMM | Huge answer exhausts PSA memory | Denial of service | Large recording or faulty RMM | 50 MiB streaming cap per answer | PARTIAL |
| RMM to browser | Recording rendered as HTML on the PSA origin | Tampering | Content-Type html from RMM | Non-JSON passed through as attachment with nosniff | MITIGATED |
| Shell actions | Technician denies running a command | Repudiation | n/a | RMM audits shell open and recordings; the grant is signed by the technician's key | MITIGATED |

## Attack Surface
- `POST /api/v1/rmm/proxy/agents/{id}/shell` and `shell-sessions/{id}/open` (rmm:act): shell grant and open with a key-signed assertion
- `POST /api/v1/rmm/proxy/technicians/me/credentials/register/{begin,finish}` (rmm:act): key registration on the PSA origin
- `GET /api/v1/rmm/proxy/shell-sessions/{id}/recording` (rmm:act): asciicast download, up to 50 MiB
- `GET /api/v1/auth/rmm/status`: now returns ws_base (origin only)
- Browser WebSocket to RMM_WS_ORIGIN + ws_url (outside the PSA; allowed by CSP connect-src)
- Caddy CSP header, set from the RMM_WS_ORIGIN environment variable

### Dependency Vulnerability Findings
_none_

### Secret Detection Findings
_none_

### Supply Chain Findings
_none_

## Findings
| ID | OWASP Cat | Severity | Finding | File(s) | Remediation | Status |
|----|-----------|----------|---------|---------|-------------|--------|
| SEC-001 | A5:Broken Access Control (defense in depth) | LOW | The shell socket URL is wsBase + wsUrl with no check that ws_url is a path. A ws_url starting with '@' or '.host' would change the host the single-use ticket is sent to. The RMM is trusted, and in production CSP connect-src blocks other hosts; a deployment without RMM_WS_ORIGIN blocks the shell entirely. | frontend/src/rmm/RmmShell.tsx:26 | Build the URL with new URL(wsUrl, wsBase) and refuse to connect unless its origin equals wsBase and wsUrl starts with a single '/'. | RESOLVED (quick task 2026-12-19) |
| SEC-002 | A6:Security Misconfiguration | LOW | Each proxied answer is buffered in memory up to 50 MiB, so a few concurrent recording downloads by technicians can use hundreds of MiB. | backend/app/integrations/custom_rmm.py:MAX_RESPONSE | Accept for now; if memory becomes a problem, stream recordings to the client with StreamingResponse instead of buffering. | OPEN |
| SEC-003 | A3:Sensitive Data Exposure | INFO | The shell ticket travels in the WebSocket URL query, so it can appear in RMM or proxy access logs. It is 60 s and single-use, by RMM design. | frontend/src/rmm/RmmShell.tsx:26 | None in the PSA; make sure the RMM's access logs drop the query string. | OPEN |
