# Carried over from the finished plans

The build plans for phases 1 to 36 were removed on 2026-12-27 because all of them have shipped. This page keeps
what they held that is not written down elsewhere: Dyllan's decisions, and items nobody has finished.

Everything removed is still in git. To list or read it:

```
git ls-tree -r --name-only bd10fb7 .planning/
git show bd10fb7:.planning/STATE.md
```

Decisions about scope, scheduling and the RMM link are in [PROJECT.md](PROJECT.md), navigation and role decisions in
[designs/16-navigation/DECISIONS.md](designs/16-navigation/DECISIONS.md), UI rules in
[docs/UI_CONVENTIONS.md](../docs/UI_CONVENTIONS.md), billing math in [docs/BILLING.md](../docs/BILLING.md), and manual
check results in [docs/verify/RUNBOOK.md](../docs/verify/RUNBOOK.md).

## Decisions

Billing and projects
- Fixed-fee projects bill 100% up front, as one line, once the project is approved. Extra time is never billed.
- Time-and-materials projects bill at the existing rates and rounding, capped at the project budget. Time over the cap is written off. The remaining budget counts logged time as soon as it is logged.
- Project phases track progress only and are never billed, and project time never uses block hours. (Assumed, not confirmed by Dyllan.)
- A purchase order gets its number when it is ordered. Client-linked orders are billed when ordered; stock orders are billed at delivery. An order charge that is not invoiced yet is voided when its line is cancelled; an invoiced one needs a credit memo.
- Automation time is never billed. Reports show it in its own column, outside utilisation and labour cost.

Tickets and RMM alerts
- Resolving a ticket ends its first-response SLA clock. It counts as met if resolved before the first-response due time.
- An RMM alert that clears resolves its ticket only if nobody has worked on it; otherwise it adds a note. The rule can be changed per integration. The default minimum severity is moderate.
- An alert that comes back after its ticket is resolved opens a new ticket linked to the old one.

Scheduling
- One tech per appointment. Admins and techs can move anyone's appointments; billing and read-only users can only view.
- Time off is requested by the tech and approved by an admin. Only the person and admins see the reason.
- Outlook events carry the ticket number and a link only: no client name, subject, notes or address.
- On-call tables are staff-only and have no row-level security by choice.

RMM
- The RMM decides whether an asset is retired. When a duplicate is merged, its Hudu record moves to the original's asset.
- When sources disagree on an asset, the RMM wins over Hudu, except for network gear, where Hudu wins.
- Archiving a client offboards it in the RMM. Restoring it sends its technicians again.
- The RMM address may use any https port and may be on a private network.

Client portal
- Staff full names and internal status names never reach the portal.

Working rules
- A new table with `organization_id` needs forced row-level security and an `org_scope` policy. Run `test_isolation.py` and `test_backup_restore.py` on every schema change.
- Install the backend with `backend/constraints.txt` before running `python -m app.openapi_export`, or CI will reject the spec.

## Not finished

Taken from the review notes. Items marked "checked" were confirmed in the code on 2026-12-27; check the others before
starting on them.

Needs a decision
- A webhook endpoint that keeps failing is counted but never paused (checked).
- A scheduled report missed while the worker was down is skipped with no record (checked).
- Linking a client to the RMM by typing its id does not send the client's sites until the daily sync.
- Uploads allow old Office files that can hold macros, and nothing scans them for malware.

Security, low risk
- Changing an integration's port on the same host keeps the stored credentials (checked).
- Changing the RMM's application id does not ask for the credentials again (checked).
- If an admin never presses Finish in the setup wizard, the broad Microsoft permission it was granted stays in place.

Smaller
- The time-off list stops at 1,000 rows without saying so (checked).
- The appointment list looks up conflicts row by row, which is slow for large ranges.
- Replies to mail sent from the accounting mailbox are not matched to a ticket.

About 600 more low-confidence review comments were not carried over. They are in the `*-REVIEW.md` files in git.
