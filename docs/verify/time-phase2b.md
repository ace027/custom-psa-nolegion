# Phase 2B verification: timesheet approval and payroll export

Approval is for payroll and records only. Billing runs ignore it completely.

1. As a tech, log some ticket and internal time this week. **My timesheet** shows a grey "open" pill and a **Submit week** button.
2. Start a timer, then try Submit: refused ("Stop or discard your running timer").
3. Stop the timer and **Submit week**. The pill turns "submitted"; the Void links and the internal-time form disappear. Try to log ticket time for that week from a ticket: refused ("locked").
4. Other weeks stay editable. You cannot move an entry into the locked week.
5. As an admin, **My timesheet** shows **Timesheet approvals** with the submitted week. Click **Return**, give a reason. The tech sees an amber "returned" banner with the reason, can edit again, and re-submits.
6. **Approve** the week. Even admins cannot edit it; **Return** works on an approved week too (reason required).
7. Choose a date range and click **Download hours CSV**. Rows are one per person, day and category (ticket time and each internal category), actual hours, approved weeks only. Returned or unsubmitted weeks, and voided time, are absent.
8. A tech and a billing user get 403 on approve, return, the queue and the CSV.
9. Audit log: `timesheet.submit/approve/return` and `report.export` (payroll-hours).
10. **Correct someone's week (admins).** On **My timesheet** choose the person, or click their name in the approval queue. An open or returned week can be edited straight away: **Edit** or **Void** an entry, or add internal time. Missing ticket time is added on the ticket (**Log for** and **Work date**). A submitted or approved week needs **Return to correct** and a reason first. Then **Submit week** for them and approve it. The audit log names the admin.
    The person sees what an admin added, changed or voided in a list under that week. For someone inactive, an admin can still add time, but must choose the date.
11. Time on an invoice, or partly covered by a block on one, cannot be edited or voided, even in a returned week. To change it, void the invoice first. Correcting ticket time that is not invoiced yet changes what the client is billed for it.
12. If a corrected week was already exported for payroll, export it again after approving it.
13. Automation time is not hours worked: it is left out of the queue's hours and the payroll CSV.
14. Billing: run billing as usual; time from unsubmitted or unapproved weeks is still billed.

Admins can approve their own week (audited).
Automated: `backend/tests/test_timesheet_approval.py`, `frontend/src/Phase2A.test.tsx`.
