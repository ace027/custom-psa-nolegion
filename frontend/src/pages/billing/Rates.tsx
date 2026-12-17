import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { WorkTypeBilling, api } from "../../api";
import { can, useMe } from "../../auth";
import DataTable, { Column } from "../../components/DataTable";
import PageHeader from "../../components/PageHeader";
import SaveStatus, { SaveState } from "../../components/SaveStatus";
import { useToast } from "../../components/Toast";
import { money, parseMoney } from "../../money";
import { Card, ErrorMsg, inputCls } from "../../ui";

const rateText = (c: number | null) => c === null ? "Not set" : `${money(c)} / h`;

export default function Rates() {
  const { data: me } = useMe();
  const canWrite = can(me, "billing:write");
  const qc = useQueryClient();
  const toast = useToast();
  const list = useQuery({ queryKey: ["wt-billing"], queryFn: () => api<WorkTypeBilling[]>("/billing/work-types") });
  const [status, setStatus] = useState<Record<number, { state: SaveState; error?: unknown }>>({});
  const [reset, setReset] = useState<Record<number, number>>({});
  const patch = ({ id, json }: { id: number; json: object }) => api(`/billing/work-types/${id}`, { method: "PATCH", json });
  type Vars = { id: number; json: object; done?: () => void; fail?: () => void };
  const save = useMutation({
    mutationFn: ({ id, json }: Vars) => patch({ id, json }),
    onMutate: ({ id }) => setStatus((s) => ({ ...s, [id]: { state: "saving" } })),
    onSuccess: (_d, { id, done }) => { setStatus((s) => ({ ...s, [id]: { state: "saved" } })); qc.invalidateQueries({ queryKey: ["wt-billing"] }); done?.(); },
    onError: (e, { id, fail }) => { setStatus((s) => ({ ...s, [id]: { state: "error", error: e } })); fail?.(); },
  });
  const saveRate = (w: WorkTypeBilling, rate: number | null) => {
    const label = (c: number | null) => c === null ? "not set" : money(c);
    const undo = () => save.mutate({ id: w.id, json: { rate_cents: w.rate_cents } });
    // Toast only after the server accepted the change; on failure the input is remounted at the server value.
    // Callbacks ride in the variables: per-call mutate callbacks are dropped when a later mutate runs.
    save.mutate({
      id: w.id, json: { rate_cents: rate },
      done: () => toast({ message: `${w.name} rate changed ${label(w.rate_cents)} → ${label(rate)}`, undo }),
      fail: () => setReset((r) => ({ ...r, [w.id]: (r[w.id] ?? 0) + 1 })),
    });
  };
  const rows = (list.data ?? []).filter((w) => !w.archived_at);
  const yn = (b: boolean) => b ? "Yes" : "No";
  const cols: Column<WorkTypeBilling>[] = [
    { key: "name", header: "Work type", cell: (w) => w.name },
    { key: "rate", header: "Rate", numeric: true, cell: (w) => canWrite ? <RateInput key={`${w.id}-${w.rate_cents}-${reset[w.id] ?? 0}`} w={w} onSave={(c) => saveRate(w, c)} /> : rateText(w.rate_cents) },
    { key: "taxable", header: "Taxable", cell: (w) => canWrite ? <input aria-label={`${w.name} taxable`} type="checkbox" checked={w.taxable} onChange={(e) => save.mutate({ id: w.id, json: { taxable: e.target.checked } })} /> : yn(w.taxable) },
    { key: "covered", header: "Covered by block hours", cell: (w) => canWrite ? <input aria-label={`${w.name} covered by block hours`} type="checkbox" checked={w.block_covered} onChange={(e) => save.mutate({ id: w.id, json: { block_covered: e.target.checked } })} /> : yn(w.block_covered) },
    ...(canWrite ? [{ key: "status", header: "Status", cell: (w: WorkTypeBilling) => <SaveStatus state={status[w.id]?.state ?? "idle"} error={status[w.id]?.error} /> }] : []),
  ];
  return (
    <div className="space-y-4">
      <PageHeader title="Rates" subtitle={canWrite ? "Hourly rates by work type." : "Read only. Ask billing to change rates."} />
      <Card title="Hourly rates by work type">
        <p className="mb-2 text-sm text-slate-600">
          Time is billed at these rates. <b>A work type with no rate is never billed at $0</b>: its time stays unbilled and the run warns you. Client-specific rates are set on the client's page.
        </p>
        <ErrorMsg error={list.error} />
        <DataTable caption="Hourly rates by work type" columns={cols} rows={rows} loading={list.isLoading} rowKey={(w) => w.id} empty="No work types." />
        <p className="mt-2 text-xs text-slate-500">Whether labor is taxable depends on your state. The tax rate itself is set per client. Billable minutes round up to your billing increment (Settings).</p>
      </Card>
    </div>
  );
}

// Saves on blur; the parent remounts it (key) when the saved rate changes, so Undo refreshes the text.
function RateInput({ w, onSave }: { w: WorkTypeBilling; onSave: (cents: number | null) => void }) {
  const [text, setText] = useState(w.rate_cents === null ? "" : money(w.rate_cents).replace("$", ""));
  const [invalid, setInvalid] = useState(false);
  const errId = `rate-err-${w.id}`;
  return (
    <div className="flex flex-col items-end">
      <span className="inline-flex items-center gap-1 text-sm text-slate-500">
        $
        <input aria-label={`${w.name} hourly rate`} aria-invalid={invalid || undefined} aria-describedby={invalid ? errId : undefined} className={inputCls + " w-24 text-right tabular-nums"} placeholder="not set" value={text} onChange={(e) => { setText(e.target.value); setInvalid(false); }}
          onBlur={() => { const c = text.trim() === "" ? null : parseMoney(text); if (text.trim() !== "" && c === null) { setInvalid(true); return; } setInvalid(false); if (c !== w.rate_cents) onSave(c); }} />
        / h
      </span>
      {invalid && <div id={errId} role="alert" className="text-xs text-red-700">Enter a valid rate, e.g. 150.00</div>}
    </div>
  );
}
