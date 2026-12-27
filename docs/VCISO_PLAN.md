# vCISO platform and asset intelligence: plan

Status: **Phase 1 is BUILT** (see [INTEGRATIONS.md](INTEGRATIONS.md) for how it works and what differs from this plan). **Phases 2 to 5 were reworked on 2026-12-27** and are being built.

**Owner decision, 2026-12-27:** the security dashboard is hand built and does not rely on third-party vendors. ConnectSecure and Compliance Scorecard are dropped. The data comes from our own RMM and PSA.

## 1. Goal
Give clients a sleek, professional view of their security posture and hardware health, fed
automatically from our own systems, with frozen point-in-time reports (PTAs) for
audits, insurers and quarterly reviews. Techs work in the PSA; clients see a curated view in
the portal.

Sources:
1. **Custom RMM**: devices, agents, OS versions, alerts, and (Phase 2C) security settings read by our own agent.
2. **PSA**: warranty, tickets, clients, and the compliance answers staff record here.
3. **Hudu**: documentation we already keep, for network equipment. Optional: the dashboard works without it.

## 2. Principles (same as the rest of the PSA)
- **Read-only toward vendors.** The PSA pulls; it never changes anything in the RMM or Hudu through these syncs.
- **Nothing reaches a client without a person publishing it.** Sharing is per client, off by default.
- **One neutral model.** Vendors are adapters; dashboards read only the PSA's own tables, so a source can be swapped or added without touching the UI.
- **No vendor dependency (Phases 2 to 5).** No paid scanner, scoring service or compliance product. Free public reference lists (section 6.5) may be used as lookup data, never as a service a page waits on.
- **Multi-tenant safe.** Every new client-owned table has `organization_id`, forced row-level security, and is covered by the existing guard test.
- **Least privilege and audit.** Vendor API accounts are read-only; every configuration change, sync failure, override, publish and portal view of sensitive data is auditable.
- **Manual judgment survives syncs.** A tech's override or accepted-risk note is never overwritten by the next sync.
- **Honest data.** Every record shows its source and when it was last synced; stale data is flagged, never shown as current. A check nobody measured says **not measured**; it is never counted as a pass.
- **Minimal dependencies.** One new library at most (encryption), and only if not already present.

## 3. Architecture

### 3.1 Connector framework
- A small internal interface: *test connection*, *list vendor clients*, *fetch inventory / findings for one vendor client*.
- One adapter per vendor. Adapters return plain data; a single sync service normalizes, de-duplicates and writes.
- The existing **worker** runs syncs on a schedule (default every 6 hours, configurable, plus a "sync now" button). A run is recorded (start, end, counts, error) and is safe to repeat.
- Failure handling: rate limits and outages back off and retry next cycle. **A failed or partial sync never deletes or blanks data.** Assets not seen for N days (default 30) are marked *retired*, not removed.
- A connector with bad credentials shows a clear red status in Settings and in the mailbox-style health card.

### 3.2 Credentials and secrets (the biggest decision)
Today the PSA keeps secrets only in environment variables. Vendor credentials need to be entered in the UI, so they must be stored.
- Proposed: encrypt each credential with an application key held in the environment / secret store (never in the database or repo); store only ciphertext.
- Credentials are write-only in the API and UI (shown as "set" / "last changed"), never returned, never logged, redacted in audit snapshots.
- Rotation: replace in the UI; the old value is overwritten. Key rotation gets a documented procedure (re-encrypt job).
- Admin-only (`integration:manage`); backups contain only ciphertext, so restoring a backup without the key yields no usable secrets. Document this in BACKUP_RESTORE.md.
- Vendor accounts should be **dedicated, read-only** API users, one per vendor for the whole MSP **(assumption: NinjaOne and Hudu are single MSP-level accounts with clients inside)**.

### 3.3 Mapping vendor clients to PSA clients
- After connecting, the PSA lists the vendor's organizations/companies. A mapping screen matches each to a PSA organization (suggested by name), or marks it *ignored*.
- Unmapped vendor clients are shown as a to-do, never guessed. New vendor clients that appear later are flagged.

## 4. Data model (Phase 1: asset inventory and warranty)
All client-owned tables carry `organization_id` with forced RLS.

| Table | Purpose |
|---|---|
| `integrations` | One row per connected vendor: kind (`ninjaone`, `hudu`, later others), name, base URL, encrypted credentials, enabled, status, last sync, last error. Not client-owned (MSP-level). |
| `integration_client_maps` | Vendor client id/name to PSA organization (or ignored). |
| `sync_runs` | History of each sync: counts added/changed/retired, duration, error. |
| `assets` | The canonical device record: organization, kind (computer, server, network, other), name, manufacturer, model, serial, warranty start/end, last seen, first seen, retired at. |
| `asset_sources` | Links an asset to each vendor record that describes it (integration, external id, last synced, a hash to detect change). |
| `asset_overrides` | A tech's manual correction (for example a warranty end date the vendor got wrong), with reason, author and date. Wins over synced values. |

Rules:
- **De-duplication key:** normalized serial number; fallback to hostname within the client. Devices in both systems merge into one asset with two sources; conflicts are shown to a tech, not silently resolved.
- **Field precedence:** manual override, then the system that owns that class of device (NinjaOne for computers/servers, Hudu for network gear), then the other.
- **Warranty status** is derived, never stored: *expired*, *expiring in 30 / 60 / 90 days*, *in warranty*, *unknown* (no date).
- History: warranty-date changes are audited so "who changed this and why" is answerable.

## 5. Phase 1: warranty and inventory (built)

> Kept as the original plan. NinjaOne was later removed and the custom RMM replaced it.

### 5.1 Scope
1. Connector framework, encrypted credential storage, mapping screen, sync worker (3.1 to 3.3).
2. **NinjaOne adapter.** It exposes device warranty start and end dates through its public API using OAuth client credentials **(verified in vendor docs; exact endpoints and pagination to be confirmed in the first build step)**. Also imports name, manufacturer/model, serial and last-contact time.
3. **Hudu adapter.** Assets come from its REST API. Warranty in Hudu is not a built-in field: it is usually a custom field or an *Expiration* entry **(assumption; needs confirming with how you record it today)**. The adapter maps a configurable field name to warranty end date.
4. Staff UI: Settings > Integrations (connect, test, sync now, status); a per-client **Assets** tab; a cross-client **Warranty** report (expiring/expired, filter by client and window) with CSV export under the existing `report:read` permission.
5. Client view (optional per client, default off): a **Devices and warranty** page in the portal for designated contacts: total devices, count expiring in 90 days, a clean list, and a "refresh planning" summary. A tech publishes it per client; portal contacts need an explicit flag (like `portal_org_tickets`) to see it.

### 5.2 Not in Phase 1
Vulnerability data, compliance scores, scoring, PTA PDFs, tickets from findings, write-back to any vendor. (Warranty-expiry emails to staff were added later: MAIL_SETUP.md, Staff notifications.)

### 5.3 Permissions (new)
- `integration:manage` (admin): connect vendors, change credentials, mapping.
- Assets read: with `org:read` (techs need it). Manual override: `org:write`.
- Warranty report/CSV: `report:read` (admin, billing).
- Portal visibility: a per-client publish switch plus a per-contact flag, both admin-controlled.

### 5.4 Testing approach
- Fake vendor servers (as with the Graph client) so no test touches a real API.
- Tests for: sync idempotency, failed-sync-changes-nothing, retire-not-delete, de-dup and conflict handling, override survives sync, mapping never guesses, secrets never in any API response, log line or audit row, RLS isolation, permission matrix, portal exposure limited to designated contacts, and contract coverage of every route.

### 5.5 Phase 1 acceptance
Connect NinjaOne and Hudu with read-only accounts, map clients, and see a correct, de-duplicated device list with warranty status for a real client; a tech override survives the next sync; a client contact you designate sees only their own devices; a forced sync failure leaves data intact and shows a clear error.

## 6. Phases 2 to 5: our own security dashboard

### 6.1 What we have today
| Signal | Where it is | Usable now? |
|---|---|---|
| Devices per client, retired devices, warranty dates | PSA `assets` | Yes |
| Whether a device is managed by our RMM or only documented | PSA `asset_sources` | Yes |
| When a device last checked in | RMM device list, stored by the sync | Yes |
| Open RMM alerts by severity and age | PSA `rmm_alerts` | Yes |
| OS name and version, agent status and version | RMM device list | The PSA reads part of it and discards it. Needs a small sync change, no migration |
| Encryption, antivirus, firewall, updates, local admins | Nowhere | Needs new agent collection (Phase 2C) |
| Installed software | Nowhere | Needs new agent collection (Phase 5) |

### 6.2 Phase 2: posture dashboard (staff)
Each step is one or more small PRs.

- **2A. First dashboard, PSA only, no migration (built).** A **Security** page (`/security`) across clients, or for one client: devices that stopped checking in, devices without our agent, open RMM alerts, and expired warranties. Every number opens the list of devices behind it. The page shows when the RMM last synced. Check-ins are measured against that sync, so a broken sync shows a warning instead of a list of silent devices. With no RMM connected, those checks read *not measured*.
- **2B. Unsupported operating systems, no migration (built).** The RMM sync keeps the OS and agent fields, and the page compares Windows versions with a table of Microsoft end-of-support dates kept in this repo (`backend/app/os_support.py`), each with its source link. Windows dates differ by edition, so a match needs both edition and build; if either is missing or unknown the device shows as *not measured*.
- **2C. Security checks in the RMM agent.** Read-only collection on Windows, sent as its own telemetry kind and stored per device (one RMM migration):
  - BitLocker state of the system drive; TPM and Secure Boot
  - antivirus registered and running, definitions age; firewall state per profile
  - date of the last installed update and pending reboot (the list of missing updates belongs to RMM patching, FR-6)
  - members of the local Administrators group; Remote Desktop on, and whether it needs network-level sign-in; SMBv1; UAC

  A check that fails to run reports *not measured* with the reason. Collection never changes a setting.
- **2D. Checks in the dashboard, no migration (built).** The RMM sync stores what the agent read, and the missing-update counts from RMM patching, with the device record. The page has one row per setting, with the devices that have the problem and the devices that were *not measured*, each with its reason. A reading over 14 days older than the sync is not measured. If one of these calls fails, the last answer is kept until then. The limits are in `backend/app/security_settings.py`: more than 3 active administrators, or antivirus definitions over 7 days old, is a problem.
- **2E. History and accepted risk, one PSA migration (built).** The worker saves one row of counts per client per day, and the page shows the last 90 days for a client. Counts from an out-of-date sync are saved as *not measured*. Admins and managers can accept one problem on one device with a reason and an end date at most a year away; it stays listed, leaves the counts, and counts again after that date. Alerts can't be accepted here. Both survive syncs.

### 6.3 How the score works
- The score is the share of **measured** checks that pass, weighted by severity, from 0 to 100.
- **Coverage** (how much was measured) is always shown beside the score. Below 50% coverage there is no score, only the coverage figure.
- An accepted risk stays visible and is counted separately. It does not turn into a pass.
- Weights live in one table in the code and are printed in the report, so anyone can recompute a score.
- Built in `backend/app/security_score.py`. It covers Windows support, missing security updates and the device settings. Alerts, check-ins and warranties are not scored. Computers and servers without our agent count as not measured. The page prints the weights, and the daily history keeps the score.

### 6.4 Phases 3 and 4
- **Phase 3: client view and PTA (one PSA migration each).**
  - **3A. Portal page (built).** A security page with its own publish switch per client and its own contact flag, both off by default. It shows counts, the score and what we do not measure, but no device names, because a list of weak devices is the most damaging thing to leak.
  - **3B. PTA report (built).** A branded PDF with the same content and the change since the last report. Staff make one at any time on the Security page, and the worker makes one per quarter for each published client, but never from old numbers. The file itself is stored and can't be changed. Nothing is emailed.
- **Phase 4: compliance self-assessment (built).** The 110 requirements of NIST SP 800-171 Revision 2 (the set behind CMMC Level 2), one list per client on the Security page's second tab. The wording is ours and short, with a link to the official text, which decides. Admins and managers give each requirement an answer, evidence, a note and an owner. *Met* needs evidence and *Not applicable* needs a reason; everything else reads *Not assessed*. Device checks are listed beside a requirement as hints and never set an answer. It is a self-assessment, not a certification, and it gives no official (SPRS) score.

### 6.5 Phase 5: software risk and workflow
- **5A. Installed programs (RMM).** The agent sends program name, version and publisher: when the list changes, once after each start, and once a week. Design in custom-rmm: `.planning/explorations/2026-12-27-installed-programs-design.md`.
- **5B. Public list (PSA worker, one migration, built).** Once a day the PSA downloads the CISA Known Exploited Vulnerabilities catalogue ([public domain](https://github.com/cisagov/kev-data)). It is one file, always fetched whole, so the download says nothing about our clients. An outage leaves the last copy in use, with its date on the page once 5D shows it.
  - Which versions are affected is not in that list. It is in the public [CVE record](https://github.com/CVEProject/cvelistV5) of each entry, which is read when a rule is drafted (5C), so the PSA itself never needs it.
  - The CVE records come first, not the NIST database. Since April 2026 [NIST only adds details](https://www.nist.gov/news-events/news/2026/04/nist-updates-nvd-operations-address-record-cve-growth) to CVEs that are in the CISA catalogue, in federal use or in critical software. Going beyond the CISA catalogue later would therefore need the versions that vendors put in the CVE records, which are sometimes missing.
- **5C. Rules, drafted with AI.** A rule says which program and publisher names it covers, which versions are affected and which one fixes it, with a link to the source. Rules are plain data in this repo.
  1. **Draft.** A regular Claude run reads the new catalogue entries with their CVE records and drafts rules in a pull request, as `SOFTWARE_RULES.md` says. An entry that is not a Windows program is marked so, with the reason; products such as routers are marked once for all their entries. It runs once a week, as Dyllan agreed on 27 December 2026. The run sees only the public lists and our rules, never client data.
     - Many outside parties write CVE records, so the run treats them as data, never as instructions.
     - It can change only files of rules and their test values. A check fails its pull request if anything else changed, and the reviewer looks at the list of files too, because a pull request could change the check itself.
  2. **Test.** A Windows CI job installs one affected and one fixed version for each range of versions in the rule, on a throwaway machine without secrets. It takes them from the winget catalogue, which pins each installer by its hash. It reads the machine with the agent's own reader and records the name, version and publisher that it sees. CI then checks that the rule flags the first and not the second.
     - The rule names the winget package and the versions to install. The job log shows the test values as a finished file, which is copied into the pull request as it is. They are never written by the AI, and never copied from a client's program list. **That is checked by doing it again, not by asking who wrote the file:** the job installs everything again whenever a rule or its values change, and fails if one value differs from what it sees.
     - The job runs only when a rule, its values or the job itself changes, because Windows minutes are limited. A sample rule (`backend/tests/software_rule_sample`) tests the job.
     - If a version can't be installed this way, there is no rule for now. Its catalogue entry stays among those that nobody has looked at. Values supplied by a named person can come later, with their own check. A rule without all of its values is not used.
  3. **Review.** The reviewer checks the source and merges. No AI runs in the product, and the page works without it.
- **5D. Matching and findings (PSA, built, not scored yet).** Program lists stay in the RMM; the PSA asks for them per client, matches them and keeps only the findings, with the device record as in 2D. A program whose version can't be compared, or that shows no publisher, is *not measured*, and so is a device whose list is missing, incomplete or was matched with older rules. A weak program can't be accepted as a risk, because that would hide later ones on the device too. The page says how many catalogue entries nobody has looked at yet, so "no findings" is never read as "nothing wrong".
- Finding to ticket (built): staff press Make ticket on a finding, and only one open ticket can be made for it. An older one can still be reopened, by staff or by a client's reply, and then both are followed up. When a new measurement shows the problem is gone, the ticket gets a note, and is resolved if nobody worked on it. "Not measured" never closes one. In the portal only the ticket's own contact sees it, because it names the weak device.
- Risk register, remediation roadmap, quarterly review pack, expiry and alert emails.

### 6.6 What the vendors would have supplied that we cannot collect yet
| Gap | Closest we get | When |
|---|---|---|
| **Vulnerability (CVE) scan of installed software** | Match an installed-software list with reviewed rules for weaknesses attackers are known to use. It misses programs installed for one user, Store apps and anything without a rule. Name and version matching misses some and flags some wrongly, so it is weaker than a commercial scanner | Phase 5 |
| **Scan of a client's network and firewalls** | Nothing. Devices without our agent are only counted if they are in Hudu | Not planned |
| **Scan from the internet** (open ports, exposed services) | Nothing. Needs a scanner outside the client's network and the client's written consent | Not planned |
| **Microsoft 365 security settings** (MFA, admin accounts, sharing) | Nothing. Could be read from Microsoft directly with each client's consent | Later, separate decision |
| **Leaked password monitoring** | Nothing. Needs a breach data source | Not planned |
| **Mac and Linux security settings** | Basic inventory only; 2C covers Windows first | Later |
| **Ready-made control text, policy templates and auditor workflow** | The public NIST control text and our own evidence records. No policy templates | Phase 4, in part |
| **Independent, third-party scores** that an insurer or auditor may ask for | Our own score with its method printed on the report. It does not replace an outside assessment | Not possible in-house |
| **Past score history** | Trends start on the day 2E ships. There is nothing to import | From 2E |

Reports list the rows above that apply, so a client never reads "no findings" as "scanned and clean".

### 6.7 Dependencies and order
| Step | PSA migration | RMM change |
|---|---|---|
| 2A | No | No |
| 2B | No | No |
| 2C | No | Agent, one migration, API field |
| 2D | No | Needs 2C deployed; an older RMM shows *not measured* |
| 2E, 3, 4 | One each | No |
| 5 | Yes (5B) | Agent and one migration (5A) |

## 7. Risks and "you might regret this later" flags
1. **False confidence.** The biggest risk of building our own. Coverage beside every score, *not measured* as its own state, and section 6.6 in every report are the guard.
2. **Upkeep.** End-of-support dates and check definitions are ours to maintain. Tables carry a "last reviewed" date, and the page says so when it is over six months old.
3. **Agent footprint.** New collection runs on every endpoint. It stays read-only and inside the agent's existing CPU and memory budget.
4. **Data quality.** Unknown is shown as unknown rather than guessed. Expect clean-up work per client.
5. **Sensitive data.** A list of weak devices is the most damaging thing to leak. It gets its own portal flag and per-client publish gate, portal sessions stay scoped to one client, and exports are audited.
6. **Secret storage** (Phase 1). Vendor credentials are encrypted as described in 3.2.
7. **Scope creep.** vCISO is a large product. Phases are sized so each ends with working, tested software you can use.

## 8. Decisions taken for Phases 2 to 5 (change them if wrong)
1. Free public government lists (CISA, NIST) are reference data, not third-party vendors.
2. The staff Security page is visible to everyone who can already see a client's devices (`org:read`). CSV export needs `report:read`.
3. Windows first. Mac and Linux come after the Windows checks have proved useful.
4. Nothing is shown to clients until Phase 3.
