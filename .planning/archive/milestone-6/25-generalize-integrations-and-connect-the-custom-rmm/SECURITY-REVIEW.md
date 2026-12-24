# Phase 25: Security Review

**Verdict**: PASS
**Unresolved blockers for ship**: 0

## OWASP Top 10
| # | Category | Result | Evidence |
|---|---|---|---|
| A1 | Injection | PASS | tenant_id GUID-validated before the token URL (integration_services.py:129-131); ORM parameterized |
| A2 | Broken Auth | PASS | client-credentials token cached with 60 s skew, one refresh on 401 (custom_rmm.py:51-88) |
| A3 | Sensitive Data | PASS | Fernet at rest; credentials redacted in audit (audit.py:18); view() exposes only credentials_set; error text has no secrets |
| A4 | XXE | N/A | JSON only |
| A5 | Access Control | WARN | all integration routes require INTEGRATION_MANAGE (admin only); app_id_uri change needs no credential re-entry (F1) |
| A6 | Misconfiguration | WARN | TLS verification never disabled, no redirects followed; any port/private host for rmm (F2), global extra CA (F4) |
| A7 | XSS | PASS | values rendered as React text; last_error is fixed templates |
| A8 | Deserialization | PASS | r.json() only, errors caught (custom_rmm.py:68-72) |
| A9 | Known Vulns | PASS | no dependency findings |
| A10 | Logging | PASS | create/update/credential change/test audited, no secrets logged |

## STRIDE
| Boundary | Threat | Category | Attack Vector | Mitigation | Status |
|---|---|---|---|---|---|
| Admin browser -> PSA API | Unauthorized create/update/test | Elevation of privilege | non-admin calls routes | require(INTEGRATION_MANAGE), admin only | MITIGATED |
| Admin browser -> PSA API | Credential disclosure | Information disclosure | read integration/audit | write-only creds, audit redaction | MITIGATED |
| Admin browser -> PSA API | Token audience redirect via config | Tampering | PATCH app_id_uri without re-entering creds | host-change check covers base_url only | PARTIAL (F1) |
| PSA -> Entra token endpoint | Secret sent elsewhere | Spoofing/Info disclosure | tenant_id/URL manipulation | constant login URL, GUID-validated tenant, default TLS | MITIGATED |
| PSA -> RMM base_url | Blind SSRF/port scan | Information disclosure | admin sets internal host:port | admin-only, GET fixed paths, https, no redirects, no body returned | PARTIAL (F2, accepted) |
| PSA -> RMM base_url | Bearer token to wrong host | Information disclosure | host/port change | audience-bound token; host change requires creds | PARTIAL (F1, F3) |
| PSA -> RMM base_url | MITM | Spoofing | weaken TLS | system CAs + optional CA, no bypass | MITIGATED |
| Stored credentials | DB dump | Information disclosure | read DB | Fernet, key in env | MITIGATED |
| CA file | Swap CA | Tampering | write host file | mounted :ro, /dev/null default | MITIGATED |

## Attack Surface
- Admin-only routes: POST/PATCH /integrations, POST /integrations/{id}/test, /sync, /clients/refresh (inputs: base_url, config.app_id_uri, credentials)
- Outbound: POST login.microsoftonline.com/{GUID}/oauth2/v2.0/token; GET {base_url}/healthz; GET {base_url}/api/v1/devices?limit=1 with Bearer (system CAs + optional /run/rmm-ca.pem)
- Status text from the RMM reflected in last_error/test result
- DB: integrations.credentials Fernet ciphertext; migration 0045 only widens a CHECK
- Mount: RMM_CA_FILE read-only into api and worker
- Billing: rmm_device_count keeps scope filter; route needs BILLING_READ
- Frontend: secrets entered in password fields, never read back

### Dependency Vulnerability Findings
_none_

### Secret Detection Findings
_none_

### Supply Chain Findings
_none_

## Findings
| ID | OWASP Cat | Severity | Finding | File(s) | Remediation | Status |
|----|-----------|----------|---------|---------|-------------|--------|
| SEC-001 | A5:Broken Access Control | MEDIUM | Changing config.app_id_uri needs no credential re-entry, so the stored app credentials can mint a token for another audience (e.g. https://graph.microsoft.com) that is then sent as Bearer to the configured RMM host; scope also accepts whitespace/extra scopes | backend/app/integration_services.py:105-111,166-167 | Require credential re-entry when app_id_uri changes, or restrict app_id_uri to api://<GUID> (and in any case reject whitespace/control characters) | OPEN |
| SEC-002 | A10:SSRF | LOW | kind=rmm allows private/loopback hosts and any port: blind GET to fixed paths with status-code oracle in last_error (accepted design: self-hosted RMM) | backend/app/integration_services.py:79-80,93; backend/app/integrations/custom_rmm.py:83,93,100 | Accepted and documented; optionally block link-local/metadata ranges (169.254.0.0/16, fd00::/8) and rate-limit /test | OPEN |
| SEC-003 | A5:Broken Access Control | LOW | Host-change guard compares hostname only; a port change on the same host keeps credentials | backend/app/integration_services.py:170 | Compare (hostname, port) when deciding whether credentials must be re-entered | OPEN |
| SEC-004 | A6:Security Misconfiguration | INFO | A malformed extra CA PEM raises ssl.SSLError from the RmmClient constructor instead of VendorError; worker call sites may not handle it the same way as test() | backend/app/integrations/custom_rmm.py:19-25 | Catch ssl.SSLError/OSError in build_adapter and raise VendorError('RMM CA file is invalid') | OPEN |
| SEC-005 | A3:Sensitive Data Exposure | INFO | build_adapter surfaces str(CredentialsKeyError); believed to be a fixed message (crypto.py not opened) | backend/app/integrations/registry.py:27 | Confirm the message is fixed text with no key material | OPEN |
