# Plan 31-02 Summary: WebAuthn helpers and hardware-key registration page

## Result
**Status**: Partial
**Wave**: 1
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-19
**Failure Class**: BLOCKER — AssertionError: expected [ 'Aging report', 'Agreements', …(35) ] to deeply equal [ 'Aging report', 'Agreements', …(34) ]

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 9 | 2.89 | 11.89 | mandatory |
| engineering-senior-developer | — | 15 | 2.04 | 17.04 | heuristic |
| testing-qa-verification-specialist | — | 13 | 2.2 | 15.2 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: WebAuthn helpers (done)
- [ ] Task 2: Hardware keys page (partial)

## Files Modified
- `frontend/src/App.tsx`
- `frontend/src/nav/navConfig.ts`
- `frontend/src/pages/rmm/RmmKeys.test.tsx`
- `frontend/src/pages/rmm/RmmKeys.tsx`
- `frontend/src/rmm/webauthn.test.ts`
- `frontend/src/rmm/webauthn.ts`

## Verification Results
3/4 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `cd frontend && npx tsc --noEmit && npx vitest run src/rmm/webauthn.test.ts src/pages/rmm/RmmKeys.test.tsx src/Navigation.test.tsx` | 1 | FAIL |
| `cd frontend && npm run build` | 0 | PASS |
| `cd frontend && npx tsc --noEmit && npx vitest run src/rmm/webauthn.test.ts` | 0 | PASS |
| `cd frontend && npx vitest run src/pages/rmm/RmmKeys.test.tsx` | 0 | PASS |

## Key Decisions
- The begin response's `user` field shape is not pinned in the plan or CONTEXT, so I assumed user {id (base64url), name, display_name?}.
- The begin response's key names for pubKeyCredParams and rp name are also unpinned, so I assumed pub_key_cred_params? and rp_name?. Without them it falls back to ES256/EdDSA and the rp id as the name. This is marked with a `shortcut:` comment.
- A 409 counts as "already registered" only when it is not an RMM-coded error.

## Issues Encountered
- Navigation.test.tsx fails because the new nav item is not in its RMM_PAGES list, which is `["Devices", "Enrollment"]` at line 28 and is expected for the roles that have rmm:act. Adding "Hardware keys" there should fix it.
- That file is not in my write list, so I stopped there.
- BLOCKER: AssertionError: expected [ 'Aging report', 'Agreements', …(35) ] to deeply equal [ 'Aging report', 'Agreements', …(34) ]

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | warning | out-of-scope file | Allow editing frontend/src/Navigation.test.tsx so its RMM_PAGES list includes "Hardware keys" for roles with rmm:act. I did not check which roles those are. | approved | Approved: add 'Hardware keys' to RMM_PAGES in Navigation.test.tsx for roles with rmm:act (admin, manager, tech; not billing or read_only). The file was added to files_modified. |
| 2 | info | verification gap | Run the ui-debug check with a stubbed or running backend (auth/me returning rmm:act), or accept unit tests only. | approved | Approved: run ui-debug against a stub server that serves frontend/dist and answers /api/v1/auth/me with rmm:act (pattern: the scratchpad mock3.cjs used for 30-03), not unit tests only. |
| 3 | blocker | quality | Resolve: AssertionError: expected [ 'Aging report', 'Agreements', …(35) ] to deeply equal [ 'Aging report', 'Agreements', …(34) ] | approved | Resolved by #1; resume the build. |

- #1 context: The plan's own verify command includes this test, and the nav item the plan requires makes it fail.
- #2 context: The checker has no way to mock the API.
- #3 context: Verification failed (cd frontend && npx tsc --noEmit && npx vitest run src/rmm/webauthn.test.ts src/pages/rmm/RmmKeys.test.tsx src/Navigation.test.tsx); a BLOCKER is not auto-fixed.

## Handoff Context
- **Key outputs**: frontend/src/App.tsx; frontend/src/nav/navConfig.ts; frontend/src/pages/rmm/RmmKeys.test.tsx; frontend/src/pages/rmm/RmmKeys.tsx; frontend/src/rmm/webauthn.test.ts; frontend/src/rmm/webauthn.ts
- **Decisions made**: The begin response's `user` field shape is not pinned in the plan or CONTEXT, so I assumed user {id (base64url), name, display_name?}.; The begin response's key names for pubKeyCredParams and rp name are also unpinned, so I assumed pub_key_cred_params? and rp_name?. Without them it falls back to ES256/EdDSA and the rp id as the name. This is marked with a `shortcut:` comment.; A 409 counts as "already registered" only when it is not an RMM-coded error.
- **Open questions**: (none)
- **Conventions established**: webauthn.ts exports signGrant(grant), which returns {credential_id_b64url, authenticator_data_b64url, client_data_json_b64url, signature_b64url}, for plan 31-03.; Technician browsers need the PSA host as the RP ID.

## Requirements Covered
- REQ-22

### Failed verification output
`cd frontend && npx tsc --noEmit && npx vitest run src/rmm/webauthn.test.ts src/pages/rmm/RmmKeys.test.tsx src/Navigation.test.tsx`
```
llByRole("button", { name: /^Bookmark / })
     87|         .map((b) => b.getAttribute("aria-label")!.replace(/^Bookmark /…
     88|       expect([...shown].sort()).toEqual([...EXPECTED[role]].sort());
       |                                 ^
     89|       const me = { permissions: PERMS[role] } as Parameters<typeof can…
     90|       for (const label of shown) {

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯

 FAIL  src/Navigation.test.tsx > All pages by role > shows manager exactly the pages the role can open
AssertionError: expected [ 'Aging report', 'Agreements', …(35) ] to deeply equal [ 'Aging report', 'Agreements', …(34) ]

- Expected
+ Received

@@ -9,10 +9,11 @@
    "Dashboard",
    "Devices",
    "Dispatch",
    "Enrollment",
    "Forecast",
+   "Hardware keys",
    "Invoices",
    "Late fees",
    "Leads",
    "Monthly runs",
    "My expenses",

 ❯ src/Navigation.test.tsx:88:33
     86|         .getAllByRole("button", { name: /^Bookmark / })
     87|         .map((b) => b.getAttribute("aria-label")!.replace(/^Bookmark /…
     88|       expect([...shown].sort()).toEqual([...EXPECTED[role]].sort());
       |                                 ^
     89|       const me = { permissions: PERMS[role] } as Parameters<typeof can…
     90|       for (const label of shown) {

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯


 Test Files  1 failed | 2 passed (3)
      Tests  2 failed | 61 passed (63)
   Start at  20:44:21
   Duration  7.00s (tests 55%, environment 25%, import 12%, transform 5%, setup 4%)


```

## Token Usage
6 requests, 259239 input tokens (213422 cached), 9398 output tokens, $0.2512
