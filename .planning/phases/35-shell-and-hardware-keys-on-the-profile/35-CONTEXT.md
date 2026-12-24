# Phase 35: Shell and hardware keys on the profile -- Context

## Phase Goal
Technicians manage their hardware keys on their profile, see why a shell was refused, choose SYSTEM or user shells, and play recordings in the PSA.

## Requirements Covered
- REQ-25

## What Already Exists (from prior phases)
- Phase 31: ShellDialog, RmmShell, webauthn.ts registerKey, the /rmm/keys page and the recording download through the proxy.
- RMM phase 17: GET /api/v1/technicians/me/credentials -> {items:[{cred_id, alg, aaguid|null, created_at, revoked_at|null, last_used_at|null}]}, DELETE /api/v1/technicians/me/credentials/{cred_id} -> 204 or 404; grant request field run_as 'system' (default) or 'user'; a refused shell sends a text frame {type:'closed', reason:<code>, message:<plain words>} and closes.
- The RMM refuses a grant without credential_id_b64url when the technician has more than one active key.

## Key Design Decisions
- Keys have no name or model on the RMM and Yubico's model table could not be verified, so a key is shown as 'Key ending XXXX' with registered and last used dates (assumed).
- Revoked keys are not listed.
- The RMM's own message is shown for a refusal; the PSA keeps no copy of the code table.
- The player is built on the xterm already installed; no new dependency.
- /rmm/keys redirects to the profile section and leaves the navigation.
- With several active keys the shell dialog asks which one to use.
- Architecture proposals and spec: skipped (auto default).

## Plan Structure
- **Plan 35-01 (Wave 1)**: Hardware keys on the profile -- Move hardware-key management from /rmm/keys to a Hardware keys section on the profile page, with list, register and remove, and open the two proxy routes it needs.
- **Plan 35-02 (Wave 2)**: Refusal reasons, SYSTEM or user shells and the recording player -- Show why a shell was refused, let the technician choose the account and key for a shell, and play recordings in the PSA.
