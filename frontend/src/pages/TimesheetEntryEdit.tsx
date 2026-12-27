import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Lookup, TimesheetEntry, api } from "../api";
import { Button, ErrorMsg, Field, inputCls } from "../ui";

/** Inline form that corrects one timesheet entry. Only the fields that changed are sent. */
export default function TimesheetEntryEdit({ entry: e, onSaved, onClose }: { entry: TimesheetEntry; onSaved: () => void; onClose: () => void }) {
  const ticket = e.kind === "ticket";
  const was = { work_date: e.work_date, type_id: e.type_id, minutes: String(e.minutes_actual), billable: e.billable, note: e.note ?? "" };
  const [f, setF] = useState(was);
  const list = ticket ? "work-types" : "time-categories";
  const types = useQuery({ queryKey: ["lookup", list], queryFn: () => api<Lookup[]>(`/${list}`) });
  const options = types.data ?? [];
  const save = useMutation({
    mutationFn: () => {
      const json: Record<string, unknown> = {};
      if (f.work_date !== was.work_date) json.work_date = f.work_date;
      if (f.type_id !== was.type_id) json[ticket ? "work_type_id" : "category_id"] = f.type_id;
      if (f.minutes !== was.minutes) json.minutes = Number(f.minutes);
      if (f.billable !== was.billable) json.billable = f.billable;
      if (f.note !== was.note) json.note = f.note;
      return api(`/${ticket ? "time-entries" : "internal-time"}/${e.id}`, { method: "PATCH", json });
    },
    onSuccess: onSaved,
  });
  const same = JSON.stringify(f) === JSON.stringify(was);
  return (
    <form aria-label={`Edit ${e.label}`} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm" onSubmit={(ev) => { ev.preventDefault(); save.mutate(); }}>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Date"><input className={inputCls} type="date" required value={f.work_date} onChange={(ev) => setF({ ...f, work_date: ev.target.value })} /></Field>
        <Field label={ticket ? "Work type" : "Category"}>
          <select className={inputCls} value={f.type_id} onChange={(ev) => setF({ ...f, type_id: Number(ev.target.value) })}>
            {!options.some((o) => o.id === e.type_id) && <option value={e.type_id}>{ticket ? e.detail : e.label}</option>}
            {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </Field>
        <div className="w-24"><Field label="Minutes"><input className={inputCls} type="number" min={1} max={1440} required value={f.minutes} onChange={(ev) => setF({ ...f, minutes: ev.target.value })} /></Field></div>
        <div className="w-full sm:w-64"><Field label="Note"><input className={inputCls} maxLength={2000} value={f.note} onChange={(ev) => setF({ ...f, note: ev.target.value })} /></Field></div>
        {ticket && e.entry_type !== "automation" && <label className="flex items-center gap-1 pb-2"><input type="checkbox" checked={f.billable} onChange={(ev) => setF({ ...f, billable: ev.target.checked })} />Billable</label>}
        <Button type="submit" disabled={same || save.isPending}>Save</Button>
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
      </div>
      {ticket && e.entry_type !== "automation" && <p className="text-xs text-slate-600">This also changes the time on the ticket and what the client is billed for it.</p>}
      <ErrorMsg error={save.error} />
    </form>
  );
}
