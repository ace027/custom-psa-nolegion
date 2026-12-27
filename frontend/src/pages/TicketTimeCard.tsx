import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Ticket, TimeEntry, api } from "../api";
import ConfirmInline from "../components/ConfirmInline";
import DataTable, { Column } from "../components/DataTable";
import { fmtDate, fmtDuration } from "../format";
import { useLookups } from "../lookups";
import { Button, Card, ErrorMsg, Field, inputCls } from "../ui";
import { useAgreementOptions } from "./TicketDetailsPanel";
import usePhone from "../components/usePhone";

const AUTOMATION_BADGE = "ml-1 rounded px-1.5 py-0.5 text-xs font-semibold bg-note-ai-border text-note-ai-fg";

// work_date is a plain date; read it as local midnight so it does not shift a day west of UTC.
const workDate = (e: TimeEntry) => fmtDate(`${e.work_date}T00:00:00`);
const billableText = (e: TimeEntry) => (e.billable ? fmtDuration(e.minutes_billable) : "non-billable");

export default function TicketTimeCard({ ticket: t, entries, canWrite, meId, isAdmin, onDone }: {
  ticket: Ticket; entries: TimeEntry[]; canWrite: boolean; meId: number; isAdmin: boolean; onDone: () => void;
}) {
  const lk = useLookups();
  const phone = usePhone();
  const [f, setF] = useState({ work_type_id: "", minutes: "", note: "", billable: true, user_id: meId, work_date: "" });
  const [confirming, setConfirming] = useState<number | null>(null);
  const [changing, setChanging] = useState<number | null>(null);
  const add = useMutation({
    mutationFn: () => api(`/tickets/${t.id}/time`, { method: "POST", json: { work_type_id: Number(f.work_type_id), minutes: Number(f.minutes), note: f.note || null, billable: f.billable, ...(f.user_id === meId ? {} : { user_id: f.user_id }), ...(f.work_date ? { work_date: f.work_date } : {}) } }),
    onSuccess: () => {
      setF({ ...f, minutes: "", note: "" });
      onDone();
    },
  });
  const voidIt = useMutation({
    mutationFn: (id: number) => api(`/time-entries/${id}/void`, { method: "POST" }),
    onSuccess: () => { setConfirming(null); onDone(); },
  });
  const qc = useQueryClient();
  const ag = useAgreementOptions(t.organization_id, undefined);
  const setAgreement = useMutation({
    mutationFn: (v: { id: number; agreement_id: number | null }) => api(`/time-entries/${v.id}`, { method: "PATCH", json: { agreement_id: v.agreement_id } }),
    onSuccess: () => { setChanging(null); onDone(); },
  });
  const start = useMutation({
    mutationFn: () => api("/timer/start", { method: "POST", json: { ticket_id: t.id, work_type_id: Number(f.work_type_id), billable: f.billable, note: f.note || null } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["timer"] }),
  });
  const total = entries.reduce((s, e) => s + e.minutes_billable, 0);

  const workType = (e: TimeEntry) => lk.workTypes.find((w) => w.id === e.work_type_id)?.name ?? "";
  const canVoid = (e: TimeEntry) => canWrite && (isAdmin || e.user_id === meId);
  const canChangeAgreement = (e: TimeEntry) => canWrite && !e.voided_at && e.invoice_line_id == null && ag.all.length > 0;
  const agreementName = (e: TimeEntry) => ag.all.find((a) => a.id === e.agreement_id)?.name ?? (e.agreement_id ? `Agreement #${e.agreement_id}` : "No agreement");
  const agreementSelect = (e: TimeEntry, cls = "w-40") => (
    <select aria-label={`Agreement for time entry ${e.id}`} className={`${inputCls} ${cls}`} value={e.agreement_id ?? ""} onChange={(ev) => setAgreement.mutate({ id: e.id, agreement_id: ev.target.value === "" ? null : Number(ev.target.value) })}>
      <option value="">No agreement</option>
      {ag.all.filter((a) => a.id === e.agreement_id || !a.end_date || a.end_date >= e.work_date).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
    </select>
  );
  const voidButton = (e: TimeEntry, cls = "") => (
    <Button variant="danger" className={cls} onClick={() => { voidIt.reset(); setConfirming(e.id); }}>Void</Button>
  );
  const confirm = (e: TimeEntry) => (
    <ConfirmInline
      danger
      prompt={`Void ${fmtDuration(e.minutes_actual)} ${workType(e)} on ${workDate(e)}? This cannot be undone.`}
      confirmLabel="Void"
      onConfirm={() => voidIt.mutate(e.id)}
      onCancel={() => setConfirming(null)}
    />
  );
  const confirmingEntry = entries.find((e) => e.id === confirming);

  const columns: Column<TimeEntry>[] = [
    { key: "date", header: "Date", cell: workDate },
    { key: "type", header: "Type", cell: (e) => <>{workType(e)}{e.entry_type === "automation" && <span className={AUTOMATION_BADGE}>Automation</span>}</> },
    { key: "actual", header: "Actual", numeric: true, cell: (e) => fmtDuration(e.minutes_actual) },
    { key: "billable", header: "Billable", numeric: true, cell: billableText },
    { key: "agreement", header: "Agreement", cell: (e) => (canChangeAgreement(e) ? agreementSelect(e) : agreementName(e)) },
    { key: "note", header: "Note", cell: (e) => e.note ?? "" },
    { key: "actions", header: "Actions", cell: (e) => (canVoid(e) ? voidButton(e) : null) },
  ];

  return (
    <Card title="Time">
      {phone ? (
        entries.length === 0 ? <p className="text-sm text-slate-500">No time logged.</p> : (
          <ul className="space-y-2">
            {entries.map((e) => (
              <li key={e.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">
                    {workDate(e)} · {workType(e)} · {fmtDuration(e.minutes_actual)}, {e.billable ? `billable ${fmtDuration(e.minutes_billable)}` : "non-billable"}
                    {e.entry_type === "automation" && <span className={AUTOMATION_BADGE}>Automation</span>}
                  </p>
                  {canVoid(e) && confirming !== e.id && voidButton(e, "min-h-11 shrink-0")}
                </div>
                {e.note && <p className="mt-1 break-words text-slate-700 [overflow-wrap:anywhere]">{e.note}</p>}
                <div className="mt-1 flex flex-wrap items-center gap-2 text-slate-600">
                  {changing === e.id && canChangeAgreement(e) ? agreementSelect(e, "w-full") : (
                    <>
                      <span>{agreementName(e)}</span>
                      {canChangeAgreement(e) && (
                        <button type="button" className="inline-flex min-h-11 items-center px-2 text-blue-700 hover:underline" aria-label={`Change agreement for time entry ${e.id}`} onClick={() => setChanging(e.id)}>Change</button>
                      )}
                    </>
                  )}
                </div>
                {confirming === e.id && <div className="mt-2">{confirm(e)}</div>}
              </li>
            ))}
          </ul>
        )
      ) : (
        <>
          <DataTable caption="Time entries" columns={columns} rows={entries} rowKey={(e) => e.id} empty="No time logged." />
          {confirmingEntry && <div className="mt-2">{confirm(confirmingEntry)}</div>}
        </>
      )}
      <p className="mt-2 text-sm text-slate-600">Total billable: <b>{total} min</b> ({(total / 60).toFixed(2)} h). Billable time rounds up to {lk.settings?.billing_increment_minutes ?? 15}-minute increments.</p>
      <ErrorMsg error={add.error ?? voidIt.error ?? start.error ?? setAgreement.error} />
      {canWrite && !t.needs_triage && (
        <form className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
          {isAdmin && (
            <>
              <Field label="Log for">
                <select className={inputCls} value={f.user_id} onChange={(e) => setF({ ...f, user_id: Number(e.target.value) })}>
                  <option value={meId}>Me</option>
                  {lk.techs.filter((u) => u.id !== meId).map((u) => <option key={u.id} value={u.id}>{u.display_name}</option>)}
                  {lk.formerTechs.map((u) => <option key={u.id} value={u.id}>{u.display_name} (inactive)</option>)}
                </select>
              </Field>
              <Field label="Work date"><input className={inputCls} type="date" required={lk.formerTechs.some((u) => u.id === f.user_id)} value={f.work_date} title="Empty means today" onChange={(e) => setF({ ...f, work_date: e.target.value })} /></Field>
            </>
          )}
          <Field label="Work type">
            <select className={inputCls} required value={f.work_type_id} onChange={(e) => setF({ ...f, work_type_id: e.target.value })}>
              <option value="">Select…</option>
              {lk.workTypes.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </Field>
          <div className="sm:w-24"><Field label="Minutes"><input className={inputCls} type="number" min={1} max={1440} required value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} /></Field></div>
          <div className="sm:w-64"><Field label="Note"><input className={inputCls} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field></div>
          <label className="flex items-center gap-1 text-sm sm:pb-2"><input type="checkbox" checked={f.billable} onChange={(e) => setF({ ...f, billable: e.target.checked })} />Billable</label>
          <Button type="submit" className="w-full sm:w-auto" disabled={add.isPending}>Log time</Button>
          <Button type="button" variant="secondary" className="w-full sm:w-auto" disabled={!f.work_type_id || f.user_id !== meId || start.isPending} onClick={() => start.mutate()} title="Choose a work type, then start the clock">Start timer</Button>
        </form>
      )}
      {t.needs_triage && <p className="mt-2 text-sm text-amber-700">Assign an organization before logging time.</p>}
    </Card>
  );
}
