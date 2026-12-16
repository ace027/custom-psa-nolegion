import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Agreement, Organization, Page, api } from "../../api";
import { can, useMe } from "../../auth";
import ConfirmInline from "../../components/ConfirmInline";
import DataTable, { Column } from "../../components/DataTable";
import Money from "../../components/Money";
import MoneyInput from "../../components/MoneyInput";
import PageHeader from "../../components/PageHeader";
import Panel from "../../components/Panel";
import StatusBadge from "../../components/StatusBadge";
import { fmtDate } from "../../format";
import useBusinessToday from "../../useBusinessToday";
import { money, parseMoney } from "../../money";
import { Button, ErrorMsg, Field, fmt, inputCls } from "../../ui";

export const TYPE_LABEL ={ per_user: "Per user", per_device: "Per device", flat: "Flat fee", block: "Block hours" };

// Agreement dates are plain dates, so format them in UTC to avoid a one-day shift.
const day = (d: string) => fmtDate(d, "UTC");
const hasQty = (a: Agreement) => a.type === "per_user" || a.type === "per_device";
const rolloverText = (a: Agreement) => a.type !== "block" ? "—" : a.rollover === "roll" ? `Rolls over${a.rollover_cap_minutes != null ? `, cap ${a.rollover_cap_minutes / 60} h` : ""}` : "Expires";

type View = { mode: "new" } | { mode: "edit" | "end" | "history"; a: Agreement } | null;

export default function Agreements() {
  const { data: me } = useMe();
  const canWrite = can(me, "billing:write");
  const qc = useQueryClient();
  const [view, setView] = useState<View>(null);
  const today = useBusinessToday();
  const list = useQuery({ queryKey: ["agreements"], queryFn: () => api<Agreement[]>("/agreements") });
  const resume = useMutation({
    mutationFn: (a: Agreement) => api(`/agreements/${a.id}`, { method: "PATCH", json: { end_date: null } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["agreements"] }),
  });
  const rows = list.data ?? [];
  // Coverage view: without invoice:read the API sends no prices, so the price columns and total are dropped.
  const priced = rows.length > 0 && rows.every((a) => a.unit_price_cents !== null && a.monthly_amount_cents !== null);
  const total = rows.filter((a) => !a.end_date).reduce((s, a) => s + (a.monthly_amount_cents ?? 0), 0);
  const cols: Column<Agreement>[] = [
    { key: "client", header: "Client", cell: (a) => <span className={a.end_date ? "text-slate-500" : ""}>{a.organization_name}</span> },
    { key: "name", header: "Agreement", cell: (a) => a.name },
    { key: "type", header: "Type", cell: (a) => <>{TYPE_LABEL[a.type]}{a.type === "flat" && a.all_inclusive ? " (all-inclusive)" : ""}</> },
    { key: "hours", header: "Included hours", numeric: true, cell: (a) => a.type === "block" && a.block_minutes != null ? `${a.block_minutes / 60} h` : "—" },
    { key: "rollover", header: "Rollover", cell: rolloverText },
    { key: "qty", header: "Qty", numeric: true, cell: (a) => hasQty(a) ? a.quantity : "—" },
    ...(priced ? [
      { key: "unit", header: "Unit", numeric: true, cell: (a: Agreement) => <Money cents={a.unit_price_cents} /> },
      { key: "monthly", header: "Monthly", numeric: true, cell: (a: Agreement) => <Money cents={a.monthly_amount_cents} /> },
    ] : []),
    { key: "dates", header: "Dates", cell: (a) => <>{day(a.start_date)} → {a.end_date ? <>{day(a.end_date)} <StatusBadge tone="neutral">Ended</StatusBadge></> : "ongoing"}</> },
    { key: "actions", header: "Actions", cell: (a) => (
      <span className="flex gap-3">
        <button aria-label={`History ${a.name}`} className="text-blue-700 hover:underline" onClick={() => setView({ mode: "history", a })}>History</button>
        {canWrite && <button aria-label={`Edit ${a.name}`} className="text-blue-700 hover:underline" onClick={() => setView({ mode: "edit", a })}>Edit</button>}
        {canWrite && (a.end_date
          ? <button aria-label={`Resume ${a.name}`} className="text-blue-700 hover:underline" onClick={() => resume.mutate(a)}>Resume</button>
          : <button aria-label={`End ${a.name}`} className="text-red-700 hover:underline" onClick={() => setView({ mode: "end", a })}>End agreement</button>)}
      </span>
    ) },
  ];
  const close = () => setView(null);
  return (
    <div className="space-y-4">
      <PageHeader
        title="Agreements"
        subtitle="Recurring monthly charges. The monthly run bills the quantity as it is on the day you start the run. An agreement that starts or ends mid-month is billed in full plus a negative proration line for the days not covered."
        actions={canWrite && <Button onClick={() => setView({ mode: "new" })}>New agreement</Button>}
      />
      <ErrorMsg error={list.error ?? resume.error} />
      {canWrite && rows.filter((a) => a.type === "per_device" && !a.end_date).map((a) => <DeviceSuggestion key={a.id} a={a} />)}
      {view?.mode === "new" && <NewAgreement today={today} onDone={close} />}
      {view?.mode === "edit" && <EditAgreement key={view.a.id} a={view.a} onDone={close} />}
      {view?.mode === "end" && <EndAgreement key={view.a.id} a={view.a} today={today} onDone={close} />}
      {view?.mode === "history" && <History a={view.a} onClose={close} />}
      <DataTable caption="Agreements" columns={cols} rows={rows} loading={list.isLoading} rowKey={(a) => a.id} empty="No agreements." />
      {priced && <p className="text-right text-sm text-slate-500">Active monthly recurring (before tax): <b className="text-slate-900">{money(total)}</b></p>}
    </div>
  );
}

function NewAgreement({ today, onDone }: { today: string; onDone: () => void }) {
  const qc = useQueryClient();
  const orgs = useQuery({ queryKey: ["orgs", "", false], queryFn: () => api<Page<Organization>>("/organizations?limit=200&include_archived=false&q=") });
  const [f, setF] = useState({ organization_id: "", name: "", type: "per_user", price: "", quantity: "1", hours: "", allIncl: false, rollover: "expire", cap: "", taxable: false, start_date: today });
  const create = useMutation({
    mutationFn: () => {
      const cents = parseMoney(f.price);
      if (cents === null) throw new Error("Enter a valid price, e.g. 12.00");
      const isBlock = f.type === "block";
      const hours = Number(f.hours);
      if (isBlock && !(hours > 0)) throw new Error("Enter the included hours, e.g. 10 or 7.5");
      return api("/agreements", { method: "POST", json: { organization_id: Number(f.organization_id), name: f.name, type: f.type, unit_price_cents: cents, quantity: f.type === "flat" || isBlock ? 1 : Number(f.quantity), block_minutes: isBlock ? Math.round(hours * 60) : null, all_inclusive: f.type === "flat" && f.allIncl, rollover: isBlock ? f.rollover : "expire", rollover_cap_minutes: isBlock && f.rollover === "roll" && f.cap ? Math.round(Number(f.cap) * 60) : null, taxable: f.taxable, start_date: f.start_date } });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["agreements"] }); onDone(); },
  });
  return (
    <Panel title="New agreement" onClose={onDone}>
      <form className="grid gap-2 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
        <Field label="Client"><select className={inputCls} required value={f.organization_id} onChange={(e) => setF({ ...f, organization_id: e.target.value })}><option value="">Select…</option>{orgs.data?.items.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>
        <Field label="Name"><input className={inputCls} required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Type"><select className={inputCls} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value, hours: e.target.value === "block" ? f.hours : "", allIncl: e.target.value === "flat" && f.allIncl })}>{Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <MoneyInput label={f.type === "flat" || f.type === "block" ? "Monthly fee ($)" : "Price per unit ($)"} value={f.price} onChange={(v) => setF({ ...f, price: v })} />
        {f.type === "block" && <Field label="Included hours"><input className={inputCls} type="number" min={0} step={0.25} required value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} /></Field>}
        {f.type === "block" && <Field label="Unused hours"><select className={inputCls} value={f.rollover} onChange={(e) => setF({ ...f, rollover: e.target.value })}><option value="expire">Expire</option><option value="roll">Roll over</option></select></Field>}
        {f.type === "block" && f.rollover === "roll" && <Field label="Rollover cap (hours, optional)"><input className={inputCls} type="number" min={0} step={0.25} value={f.cap} onChange={(e) => setF({ ...f, cap: e.target.value })} /></Field>}
        {f.type === "flat" && <label className="flex items-end gap-1 pb-2 text-sm"><input type="checkbox" checked={f.allIncl} onChange={(e) => setF({ ...f, allIncl: e.target.checked })} />All-inclusive (time is never billed extra)</label>}
        {f.type !== "flat" && f.type !== "block" && <Field label={f.type === "per_user" ? "Users" : "Devices"}><input className={inputCls} type="number" min={0} value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></Field>}
        <Field label="Starts"><input className={inputCls} type="date" required value={f.start_date} onChange={(e) => setF({ ...f, start_date: e.target.value })} /></Field>
        <label className="flex items-end gap-1 pb-2 text-sm"><input type="checkbox" checked={f.taxable} onChange={(e) => setF({ ...f, taxable: e.target.checked })} />Taxable</label>
        <div className="col-span-full space-y-2"><ErrorMsg error={create.error} /><div className="flex gap-2"><Button type="submit">Create agreement</Button><Button type="button" variant="secondary" onClick={onDone}>Cancel</Button></div></div>
      </form>
    </Panel>
  );
}

function EditAgreement({ a, onDone }: { a: Agreement; onDone: () => void }) {
  const qc = useQueryClient();
  const [qty, setQty] = useState(String(a.quantity));
  const [reason, setReason] = useState("");
  const [hours, setHours] = useState(a.block_minutes == null ? "" : String(a.block_minutes / 60));
  const [rollover, setRollover] = useState(a.rollover ?? "expire");
  const [cap, setCap] = useState(a.rollover_cap_minutes == null ? "" : String(a.rollover_cap_minutes / 60));
  const [allIncl, setAllIncl] = useState(!!a.all_inclusive);
  const newQty = Number(qty);
  const qtyChanged = hasQty(a) && newQty !== a.quantity;
  const save = useMutation({
    mutationFn: () => {
      const json: Record<string, unknown> = {};
      if (qtyChanged) { json.quantity = newQty; json.reason = reason || null; }
      if (a.type === "block") {
        const h = Number(hours);
        if (!(h > 0)) throw new Error("Enter the included hours, e.g. 10 or 7.5");
        if (Math.round(h * 60) !== a.block_minutes) json.block_minutes = Math.round(h * 60);
        if (rollover !== (a.rollover ?? "expire")) json.rollover = rollover;
        const capMin = rollover === "roll" && cap ? Math.round(Number(cap) * 60) : null;
        if (rollover === "roll" && capMin !== (a.rollover_cap_minutes ?? null)) json.rollover_cap_minutes = capMin;
      }
      if (a.type === "flat" && allIncl !== !!a.all_inclusive) json.all_inclusive = allIncl;
      if (Object.keys(json).length === 0) return Promise.resolve(null);
      return api(`/agreements/${a.id}`, { method: "PATCH", json });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["agreements"] }); qc.invalidateQueries({ queryKey: ["qlog", a.id] }); onDone(); },
  });
  const effect = qtyChanged && a.unit_price_cents !== null && a.monthly_amount_cents !== null && newQty >= 0
    ? `Monthly ${money(a.monthly_amount_cents)} → ${money(newQty * a.unit_price_cents)}` : null;
  return (
    <Panel title={`Edit ${a.name}`} onClose={onDone}>
      <form className="grid gap-2 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {hasQty(a) && <Field label={a.type === "per_user" ? "Users" : "Devices"}><input className={inputCls} type="number" min={0} value={qty} onChange={(e) => setQty(e.target.value)} /></Field>}
        {qtyChanged && <Field label="Reason for change"><input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
        {a.type === "block" && <Field label="Included hours"><input className={inputCls} type="number" min={0} step={0.25} value={hours} onChange={(e) => setHours(e.target.value)} /></Field>}
        {a.type === "block" && <Field label="Unused hours"><select className={inputCls} value={rollover} onChange={(e) => setRollover(e.target.value as "expire" | "roll")}><option value="expire">Expire</option><option value="roll">Roll over</option></select></Field>}
        {a.type === "block" && rollover === "roll" && <Field label="Rollover cap (hours, optional)"><input className={inputCls} type="number" min={0} step={0.25} value={cap} onChange={(e) => setCap(e.target.value)} /></Field>}
        {a.type === "flat" && <label className="flex items-end gap-1 pb-2 text-sm"><input type="checkbox" checked={allIncl} onChange={(e) => setAllIncl(e.target.checked)} />All-inclusive (time is never billed extra)</label>}
        {effect && <p className="col-span-full text-sm font-medium">{effect}</p>}
        <div className="col-span-full space-y-2"><ErrorMsg error={save.error} /><div className="flex gap-2"><Button type="submit">Save</Button><Button type="button" variant="secondary" onClick={onDone}>Cancel</Button></div></div>
      </form>
    </Panel>
  );
}

function EndAgreement({ a, today, onDone }: { a: Agreement; today: string; onDone: () => void }) {
  const qc = useQueryClient();
  const [date, setDate] = useState(today);
  const end = useMutation({
    mutationFn: () => api(`/agreements/${a.id}`, { method: "PATCH", json: { end_date: date } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["agreements"] }); onDone(); },
  });
  return (
    <Panel title={`End ${a.name}`} onClose={onDone}>
      <div className="space-y-3">
        <div className="max-w-xs"><Field label="Last day of service"><input className={inputCls} type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></Field></div>
        <ErrorMsg error={end.error} />
        {date && <ConfirmInline danger prompt={`End ${a.name} for ${a.organization_name} on ${day(date)}? Billing stops after this day.`} confirmLabel="End agreement" onConfirm={() => end.mutate()} onCancel={onDone} />}
      </div>
    </Panel>
  );
}

function History({ a, onClose }: { a: Agreement; onClose: () => void }) {
  const log = useQuery({ queryKey: ["qlog", a.id], queryFn: () => api<{ id: number; old_quantity: number | null; new_quantity: number; reason: string | null; changed_at: string }[]>(`/agreements/${a.id}/quantity-log`) });
  return (
    <Panel title={`History of ${a.name}`} onClose={onClose}>
      <ErrorMsg error={log.error} />
      <div className="text-sm">
        {log.data?.map((l) => <div key={l.id}>{fmt(l.changed_at)}: {l.old_quantity ?? "—"} → {l.new_quantity}{l.reason ? ` (${l.reason})` : ""}</div>)}
        {log.data?.length === 0 && <p className="text-slate-500">No quantity changes yet.</p>}
      </div>
    </Panel>
  );
}

// NinjaOne is only offered as a quantity when it reports devices; zero means the integration needs a look.
function DeviceSuggestion({ a }: { a: Agreement }) {
  const qc = useQueryClient();
  const suggest = useQuery({
    queryKey: ["device-count", a.id, a.quantity],
    queryFn: () => api<{ ninjaone_devices: number; agreement_quantity: number; differs: boolean }>(`/agreements/${a.id}/device-count`),
  });
  const adopt = useMutation({
    mutationFn: (n: number) => api(`/agreements/${a.id}`, { method: "PATCH", json: { quantity: n, reason: "Updated from NinjaOne device count" } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["agreements"] }); qc.invalidateQueries({ queryKey: ["qlog", a.id] }); },
  });
  const s = suggest.data;
  if (!s?.differs) return null;
  return (
    <div className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
      {s.ninjaone_devices > 0 ? (
        <>
          {a.organization_name}, {a.name}: NinjaOne reports {s.ninjaone_devices} devices; this agreement says {s.agreement_quantity}.{" "}
          <button className="text-blue-700 hover:underline" onClick={() => adopt.mutate(s.ninjaone_devices)}>Update quantity to {s.ninjaone_devices}</button>
          <span className="text-slate-600"> (nothing changes unless you click)</span>
        </>
      ) : <>{a.organization_name}, {a.name}: NinjaOne reports no devices for this client. Check the integration.</>}
      <ErrorMsg error={adopt.error} />
    </div>
  );
}
