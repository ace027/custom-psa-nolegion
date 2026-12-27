import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Fragment, useId, useState } from "react";
import { Link } from "react-router-dom";
import { Lookup, Timesheet as Sheet, TimesheetEntry, TimesheetQueueRow, User, api } from "../api";
import { can, useMe } from "../auth";
import ConfirmInline from "../components/ConfirmInline";
import PageHeader from "../components/PageHeader";
import StatusBadge, { Tone } from "../components/StatusBadge";
import { fmtDate, fmtDateTime, fmtDuration } from "../format";
import { Button, Card, ErrorMsg, Field, inputCls } from "../ui";
import usePhone, { NARROW } from "../components/usePhone";
import useUrlState from "../components/useUrlState";
import Reimbursements from "./Reimbursements";
import TimesheetEntryEdit from "./TimesheetEntryEdit";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function mondayOf(d: Date) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
const DAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** The Monday of the week in the URL, or of this week when it is missing or not a date. */
function weekFrom(value: string) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date();
  return mondayOf(Number.isNaN(d.getTime()) ? new Date() : d);
}

/** '7–13 Dec 2026', or '28 Dec – 3 Jan 2027' across months. */
function weekRange(monday: Date) {
  const end = new Date(monday);
  end.setDate(end.getDate() + 6);
  return monday.getMonth() === end.getMonth() ? `${format(monday, "d")}–${format(end, "d MMM yyyy")}` : `${format(monday, "d MMM")} – ${format(end, "d MMM yyyy")}`;
}

const STATUS: Record<string, { tone: Tone; label: string }> = {
  open: { tone: "neutral", label: "Open" },
  submitted: { tone: "warning", label: "Submitted" },
  approved: { tone: "success", label: "Approved" },
  returned: { tone: "danger", label: "Returned" },
};

export default function Timesheet() {
  const qc = useQueryClient();
  const phone = usePhone(NARROW);
  const { data: me } = useMe();
  const isAdmin = me?.role === "admin";
  const [url, setUrl] = useUrlState({ week: "", user: 0 });
  const week = weekFrom(url.week);
  const start = iso(week);
  const thisWeek = iso(mondayOf(new Date()));
  const away = start !== thisWeek;
  // Admins can open someone else's week; null = my own.
  const other = isAdmin && url.user && url.user !== me.id ? url.user : null;
  const q = useQuery({ queryKey: ["timesheet", start, other], enabled: !!me, queryFn: () => api<Sheet>(`/timesheet?week_start=${start}${other ? `&user_id=${other}` : ""}`) });
  const users = useQuery({ queryKey: ["lookup", "users"], enabled: isAdmin, queryFn: () => api<User[]>("/users") });
  const people = (Array.isArray(users.data) ? users.data : []).filter((u) => u.id === other || ["admin", "manager", "tech"].includes(u.role));
  const cats = useQuery({ queryKey: ["lookup", "time-categories"], queryFn: () => api<Lookup[]>("/time-categories") });
  const [f, setF] = useState({ category_id: "", work_date: "", minutes: "", note: "" });
  const logDate = f.work_date || (away ? start : iso(new Date()));
  const [confirming, setConfirming] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const open = (to: { week?: string; user?: number }) => {
    setConfirming(null);
    setEditing(null);
    setReason("");
    setF({ ...f, work_date: "" });
    [add, voidIt, voidTicket, submit, sendBack].forEach((m) => m.reset());
    setUrl(to);
  };
  const goTo = (d: Date) => { const monday = iso(mondayOf(d)); open({ week: monday === thisWeek ? "" : monday }); };
  const shift = (days: number) => { const d = new Date(week); d.setDate(d.getDate() + days); goTo(d); };
  const refresh = () => { qc.invalidateQueries({ queryKey: ["timesheet"] }); qc.invalidateQueries({ queryKey: ["timesheet-queue"] }); };
  const add = useMutation({
    mutationFn: () => api("/internal-time", { method: "POST", json: { category_id: Number(f.category_id), work_date: logDate, minutes: Number(f.minutes), note: f.note || null, ...(other ? { user_id: other } : {}) } }),
    onSuccess: () => { setF({ ...f, minutes: "", note: "" }); refresh(); },
  });
  const voidIt = useMutation({ mutationFn: (id: number) => api(`/internal-time/${id}/void`, { method: "POST" }), onSuccess: refresh });
  const voidTicket = useMutation({ mutationFn: (id: number) => api(`/time-entries/${id}/void`, { method: "POST" }), onSuccess: refresh });
  const s = q.data;
  const locked = s?.status === "submitted" || s?.status === "approved";
  const submit = useMutation({ mutationFn: () => api("/timesheet/submit", { method: "POST", json: { week_start: start, ...(other ? { user_id: other } : {}) } }), onSuccess: refresh });
  const sendBack = useMutation({
    mutationFn: () => api("/timesheet/return", { method: "POST", json: { user_id: s!.user_id, week_start: start, reason: reason.trim() } }),
    onSuccess: () => { setConfirming(null); setReason(""); refresh(); },
  });
  const whose = other ? `${s?.user_name ?? "this person"}'s` : "your";
  const key = (e: TimesheetEntry) => `${e.kind}-${e.id}`;
  const doVoid = (e: TimesheetEntry) => (e.kind === "ticket" ? voidTicket : voidIt).mutate(e.id, { onSuccess: () => setConfirming(null) });
  const confirm = (e: TimesheetEntry) => (
    <ConfirmInline
      danger
      prompt={e.ticket_id ? `Void ${fmtDuration(e.minutes_actual)} on ${e.label}? It is removed from the ticket too.` : `Void ${fmtDuration(e.minutes_actual)} ${e.label}? This cannot be undone.`}
      confirmLabel="Void"
      onConfirm={() => doVoid(e)}
      onCancel={() => setConfirming(null)}
    />
  );
  const canChange = (e: TimesheetEntry) => !e.invoiced && !locked;
  const actions = (e: TimesheetEntry, cls = "") =>
    canChange(e) && confirming !== key(e) && editing !== key(e) && (
      <span className="flex shrink-0 gap-2">
        <Button variant="secondary" className={cls} aria-label={`Edit ${e.label}`} onClick={() => { setConfirming(null); setEditing(key(e)); }}>Edit</Button>
        <Button variant="danger" className={cls} onClick={() => { voidIt.reset(); voidTicket.reset(); setEditing(null); setConfirming(key(e)); }}>Void</Button>
      </span>
    );
  const panel = (e: TimesheetEntry) =>
    confirming === key(e) ? confirm(e) : editing === key(e) ? <TimesheetEntryEdit entry={e} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} /> : null;
  // Billable above the ticket time actually logged means per-entry rounding up.
  const rounded = !!s && s.billable_minutes > s.total_minutes - s.internal_minutes;
  const entryDate = (e: TimesheetEntry) => fmtDate(`${e.work_date}T00:00:00`);
  const entryType = (e: TimesheetEntry) => <>{e.detail}{e.kind === "ticket" && !e.billable && " (non-billable)"}{e.invoiced && " · invoiced"}</>;
  const entryWhat = (e: TimesheetEntry) => (e.ticket_id ? <Link className="text-blue-700 hover:underline" to={`/tickets/${e.ticket_id}`}>{e.label}</Link> : e.label);
  return (
    <div className="space-y-4">
      <PageHeader title={other ? (s ? `${s.user_name}'s timesheet` : "Timesheet") : "My timesheet"} />
      {isAdmin && (
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Whose timesheet">
            <select className={inputCls} value={other ?? me.id} onChange={(e) => open({ user: Number(e.target.value) === me.id ? 0 : Number(e.target.value) })}>
              {!people.some((u) => u.id === me.id) && <option value={me.id}>{me.display_name}</option>}
              {people.map((u) => <option key={u.id} value={u.id}>{u.display_name}{u.id === me.id ? " (you)" : u.is_active ? "" : " (inactive)"}</option>)}
            </select>
          </Field>
          {other && <Button variant="secondary" onClick={() => open({ user: 0 })}>Back to my timesheet</Button>}
        </div>
      )}
      <div className="flex items-center justify-center gap-2 sm:justify-end">
        {phone ? (
          <>
            <Button variant="secondary" className="min-h-11 min-w-11" aria-label="Previous week" onClick={() => shift(-7)}>‹</Button>
            <span className="text-sm font-semibold">{weekRange(week)}</span>
            <Button variant="secondary" className="min-h-11 min-w-11" aria-label="Next week" onClick={() => shift(7)}>›</Button>
            {away && <Button variant="secondary" className="min-h-11" onClick={() => goTo(new Date())}>This week</Button>}
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={() => shift(-7)}>← Previous</Button>
            <span className="text-sm">Week of <b>{start}</b></span>
            <Button variant="secondary" onClick={() => shift(7)}>Next →</Button>
            <Button variant="secondary" onClick={() => goTo(new Date())}>This week</Button>
          </>
        )}
      </div>
      <ErrorMsg error={q.error ?? voidIt.error ?? voidTicket.error ?? submit.error ?? sendBack.error} />
      {s?.status === "returned" && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">This week was returned: <b>{s.return_reason}</b>. Fix it and submit again.</p>}
      {s && (
        <>
          <Card title="Hours" actions={<span className="flex items-center gap-2 text-sm"><StatusBadge tone={(STATUS[s.status] ?? STATUS.open).tone}>{(STATUS[s.status] ?? STATUS.open).label}</StatusBadge>{!locked && <Button onClick={() => { if (other) setConfirming("submit"); else if (window.confirm("Submit this week? It will be locked until an admin approves or returns it.")) submit.mutate(); }} disabled={submit.isPending || s.total_minutes === 0}>Submit week</Button>}{locked && can(me, "timesheet:approve") && <Button variant="secondary" onClick={() => { sendBack.reset(); setConfirming("return"); }}>Return to correct</Button>}</span>}>
            {confirming === "submit" && (
              <div className="mb-3">
                <ConfirmInline
                  prompt={`Submit this week for ${s.user_name}? It will be locked and wait for approval.`}
                  confirmLabel="Submit week"
                  onConfirm={() => submit.mutate(undefined, { onSettled: () => setConfirming(null) })}
                  onCancel={() => setConfirming(null)}
                />
              </div>
            )}
            {confirming === "return" && (
              <div className="mb-3">
                <ConfirmInline
                  prompt={`Reopen ${whose} ${s.status} week so it can be corrected?`}
                  summary={<>{s.status === "approved" && "It leaves the payroll export until it is approved again. If its hours were already exported for payroll, export them again afterwards. "}Time that is already on an invoice stays locked.</>}
                  confirmLabel="Return week"
                  reason={{ label: "Reason", value: reason, onChange: setReason, required: true }}
                  onConfirm={() => sendBack.mutate()}
                  onCancel={() => setConfirming(null)}
                />
              </div>
            )}
            {phone ? (
              <ul className="divide-y divide-slate-100 text-sm">
                {s.days.map((d, i) => <li key={d.date} className="flex justify-between py-1.5"><span>{DAY[i]} {Number(d.date.slice(8))}</span><span className="tabular-nums">{d.minutes ? fmtDuration(d.minutes) : "—"}</span></li>)}
                <li className="flex justify-between py-1.5 font-bold"><span>Total</span><span className="tabular-nums">{fmtDuration(s.total_minutes)}</span></li>
              </ul>
            ) : (
              <table className="w-full text-center text-sm">
                <thead className="text-slate-500"><tr>{s.days.map((d, i) => <th key={d.date}>{DAY[i]} <span className="text-xs">{d.date.slice(5)}</span></th>)}<th>Total</th></tr></thead>
                <tbody>
                  <tr>{s.days.map((d) => <td key={d.date} className="tabular-nums">{d.minutes ? fmtDuration(d.minutes) : "—"}</td>)}<td className="font-bold tabular-nums">{fmtDuration(s.total_minutes)}</td></tr>
                </tbody>
              </table>
            )}
            <p className="mt-2 text-sm text-slate-600">
              Logged <b>{fmtDuration(s.total_minutes)}</b> · Billable <b>{fmtDuration(s.billable_minutes)}</b>{rounded && " (rounded up to 15 min per entry)"} · Internal <b>{fmtDuration(s.internal_minutes)}</b>
            </p>
          </Card>
          <Card title="Entries">
            {s.entries.length === 0 && <p className="text-sm text-slate-500">Nothing logged this week.</p>}
            {s.entries.length > 0 && phone && (
              <ul className="space-y-2">
                {s.entries.map((e) => (
                  <li key={key(e)} className="rounded-lg border border-slate-200 p-3 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium">{entryDate(e)} · {entryWhat(e)} · {entryType(e)} · {fmtDuration(e.minutes_actual)}</p>
                      {actions(e, "min-h-11")}
                    </div>
                    {e.note && <p className="mt-1 break-words text-slate-700">{e.note}</p>}
                    {panel(e) && <div className="mt-2">{panel(e)}</div>}
                  </li>
                ))}
              </ul>
            )}
            {s.entries.length > 0 && !phone && (
              <table className="w-full text-left text-sm">
                <thead className="text-slate-500"><tr><th>Date</th><th>What</th><th>Type</th><th>Time</th><th>Note</th><th /></tr></thead>
                <tbody>
                  {s.entries.map((e) => (
                    <Fragment key={key(e)}>
                      <tr className="border-t border-slate-100">
                        <td>{entryDate(e)}</td>
                        <td>{entryWhat(e)}</td>
                        <td>{entryType(e)}</td>
                        <td className="tabular-nums">{fmtDuration(e.minutes_actual)}</td>
                        <td>{e.note}</td>
                        <td>{actions(e)}</td>
                      </tr>
                      {panel(e) && <tr><td colSpan={6} className="pb-2">{panel(e)}</td></tr>}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </>
      )}
      {!!s?.changes?.length && (
        <Card title={other ? "Changes made by an admin" : "Changes an admin made to your time"}>
          <ul className="space-y-1 text-sm">
            {s.changes.map((c, i) => (
              <li key={i}>
                {c.by} {c.action} {c.label} on {fmtDate(`${c.work_date}T00:00:00`)}
                {c.action === "changed" && c.minutes_before !== null && c.minutes_before !== c.minutes_after ? `: ${fmtDuration(c.minutes_before)} to ${fmtDuration(c.minutes_after)}` : ` (${fmtDuration(c.minutes_after)})`}
                <span className="text-slate-500"> · {fmtDateTime(c.at)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {!other && can(me, "timesheet:approve") && <><Approvals /><Reimbursements today={iso(new Date())} /></>}
      <Card title="Internal time">
        <p className="mb-2 text-sm text-slate-600">For work that is not for a client: administration, training, meetings, paid time off. Time on a ticket is logged from the ticket.{other && s && ` Time you add here is logged for ${s.user_name}.`}</p>
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
          <Field label="Category">
            <select className={inputCls} required value={f.category_id} onChange={(e) => setF({ ...f, category_id: e.target.value })}>
              <option value="">Select…</option>
              {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          {!locked && (
            <>
              <Field label="Date"><input className={inputCls} type="date" required value={logDate} onChange={(e) => setF({ ...f, work_date: e.target.value })} /></Field>
              <div className="w-24"><Field label="Minutes"><input className={inputCls} type="number" min={1} max={1440} required value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} /></Field></div>
              <div className="w-full sm:w-64"><Field label="Note"><input className={inputCls} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field></div>
              <Button type="submit" className="w-full sm:w-auto" disabled={add.isPending}>Add</Button>
            </>
          )}
          {!other && <InternalTimerButton category={f.category_id} />}
        </form>
        <ErrorMsg error={add.error} />
      </Card>
    </div>
  );
}

function InternalTimerButton({ category }: { category: string }) {
  const qc = useQueryClient();
  const hintId = useId();
  const start = useMutation({
    mutationFn: () => api("/timer/start", { method: "POST", json: { category_id: Number(category) } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["timer"] }),
  });
  return (
    <div className="w-full sm:w-auto">
      <Button type="button" variant="secondary" className="w-full sm:w-auto" disabled={!category || start.isPending} aria-describedby={category ? undefined : hintId} onClick={() => start.mutate()}>Start timer instead</Button>
      {!category && <p id={hintId} className="mt-1 text-xs text-slate-500">Choose a category first</p>}
      <ErrorMsg error={start.error} />
    </div>
  );
}

/** Admins: the weeks waiting for a decision, plus the payroll export. */
function Approvals() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["timesheet-queue"], queryFn: () => api<TimesheetQueueRow[]>("/timesheets?status=submitted") });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["timesheet-queue"] }); qc.invalidateQueries({ queryKey: ["timesheet"] }); };
  const approve = useMutation({ mutationFn: (r: TimesheetQueueRow) => api("/timesheet/approve", { method: "POST", json: { user_id: r.user_id, week_start: r.week_start } }), onSuccess: refresh });
  const back = useMutation({ mutationFn: ({ r, reason }: { r: TimesheetQueueRow; reason: string }) => api("/timesheet/return", { method: "POST", json: { user_id: r.user_id, week_start: r.week_start, reason } }), onSuccess: refresh });
  const [range, setRange] = useState({ from: iso(mondayOf(new Date())), to: iso(new Date()) });
  return (
    <Card title="Timesheet approvals">
      <ErrorMsg error={q.error ?? approve.error ?? back.error} />
      <table className="w-full text-left text-sm">
        <thead className="text-slate-500"><tr><th>Person</th><th>Week of</th><th>Hours</th><th /></tr></thead>
        <tbody>
          {q.data?.map((r) => (
            <tr key={r.id} className="border-t border-slate-100">
              <td>{me?.role === "admin" ? <Link className="text-blue-700 hover:underline" to={`/timesheet?week=${r.week_start}&user=${r.user_id}`}>{r.user_name}</Link> : r.user_name}</td><td>{r.week_start}</td><td>{fmtDuration(r.total_minutes)}</td>
              <td className="flex gap-2 py-1">
                <Button onClick={() => approve.mutate(r)}>Approve</Button>
                <Button variant="secondary" onClick={() => { const reason = window.prompt("Why is this week being returned?"); if (reason?.trim()) back.mutate({ r, reason }); }}>Return</Button>
              </td>
            </tr>
          ))}
          {q.data?.length === 0 && <tr><td colSpan={4} className="text-slate-500">Nothing waiting for approval.</td></tr>}
        </tbody>
      </table>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Field label="Payroll export from"><input className={inputCls} type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
        <Field label="to"><input className={inputCls} type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
        <a className="pb-2 text-blue-700 hover:underline" href={`/api/v1/timesheets/export.csv?from=${range.from}&to=${range.to}`}>Download hours CSV (approved weeks)</a>
        <a className="pb-2 text-blue-700 hover:underline" href={`/api/v1/timesheets/expenses.csv?from=${range.from}&to=${range.to}`}>Download unpaid expenses CSV</a>
      </div>
    </Card>
  );
}
