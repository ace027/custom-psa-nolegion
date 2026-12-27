import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { BulkResult, CustomFieldDef, Page, Ticket, api } from "../api";
import { can, useMe } from "../auth";
import FilterBar from "../components/FilterBar";
import PageHeader from "../components/PageHeader";
import { ErrorState } from "../components/States";
import useUrlState from "../components/useUrlState";
import { useLookups } from "../lookups";
import { Button, ErrorMsg, Field, inputCls } from "../ui";
import NewTicketDialog from "./NewTicketDialog";
import TicketTable from "./TicketTable";

const PAGE = 50;

export default function Tickets() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const lk = useLookups();
  const [f, setU, reset] = useUrlState({
    q: "", status: "open", queue: "", type: "", fields: "", assignee: "", priority: "", triage: false, unscheduled: false,
    sort: "updated", descending: true, page: 1, new: false,
  });
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const offset = (Math.max(1, f.page) - 1) * PAGE;
  const params = new URLSearchParams({ limit: String(PAGE), offset: String(offset), sort: f.sort, descending: String(f.descending) });
  if (f.q) params.set("q", f.q);
  if (f.status === "open") params.set("open_only", "true");
  else if (f.status !== "all") params.set("status_id", f.status);
  if (f.queue) params.set("queue_id", f.queue);
  if (f.type) params.set("type_id", f.type);
  const fieldFilters = parseFieldFilters(f.type ? f.fields : "");
  for (const [id, v] of Object.entries(fieldFilters)) params.append("custom_field", `${id}:${v}`);
  if (f.priority) params.set("priority_id", f.priority);
  if (f.assignee === "me" && me) params.set("assignee_id", String(me.id));
  if (f.assignee === "none") params.set("unassigned", "true");
  if (f.triage) params.set("needs_triage", "true");
  if (f.unscheduled) params.set("unscheduled", "true");
  const list = useQuery({ queryKey: ["tickets", params.toString()], queryFn: () => api<Page<Ticket>>(`/tickets?${params}`) });

  const fields = useQuery({
    queryKey: ["type-fields", f.type],
    enabled: !!f.type,
    queryFn: () => api<CustomFieldDef[]>(`/ticket-types/${f.type}/fields`),
  });
  const set = (p: Parameters<typeof setU>[0]) => {
    setU({ page: 1, ...p });
    setSelected(new Set());
  };
  const toggle = (id: number) => {
    const n = new Set(selected);
    if (!n.delete(id)) n.add(id);
    setSelected(n);
  };
  const setField = (id: number, value: string) => {
    const next: Record<string, string> = { ...fieldFilters, [id]: value };
    if (!value.trim()) delete next[id];
    set({ fields: Object.keys(next).length ? JSON.stringify(next) : "" });
  };
  const items = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const canWrite = can(me, "ticket:write");
  const activeCount = [f.status !== "open", f.queue, f.type, f.priority, f.assignee, f.triage, f.unscheduled, ...Object.keys(fieldFilters)].filter(Boolean).length;
  const select = (label: string, key: "queue" | "type" | "priority" | "assignee", opts: { id: number | string; name: string }[], any = "Any") => (
    <Field label={label}>
      <select className={inputCls} value={f[key]} onChange={(e) => set({ [key]: e.target.value, ...(key === "type" && { fields: "" }) })}>
        <option value="">{any}</option>
        {opts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </Field>
  );

  return (
    <div className="space-y-4">
      <PageHeader title="Tickets" actions={canWrite && <Button onClick={() => setU({ new: true })}>New ticket</Button>} />
      <div>
        <div className="mb-2 sm:w-56"><Field label="Search subject or #"><input className={inputCls} value={f.q} onChange={(e) => set({ q: e.target.value })} /></Field></div>
        <FilterBar activeCount={activeCount} onReset={() => { reset(); setSelected(new Set()); }}>
          <Field label="Status">
            <select className={inputCls} value={f.status} onChange={(e) => set({ status: e.target.value })}>
              <option value="open">Open (any open status)</option>
              <option value="all">All</option>
              {lk.statuses.filter((s) => !s.archived_at).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          {select("Queue", "queue", lk.queues)}
          {lk.ticketTypes.length > 0 && select("Type", "type", lk.ticketTypes)}
          {select("Priority", "priority", lk.priorities)}
          <Field label="Assignee">
            <select className={inputCls} value={f.assignee} onChange={(e) => set({ assignee: e.target.value })}>
              <option value="">Anyone</option>
              <option value="me">Me</option>
              <option value="none">Unassigned</option>
            </select>
          </Field>
          <label className="flex items-center gap-1 pb-2 text-sm"><input type="checkbox" checked={f.triage} onChange={(e) => set({ triage: e.target.checked })} />Needs triage</label>
          {f.type && Array.isArray(fields.data) && fields.data.length > 0 && (
            <div role="group" aria-label="Custom field filters" className="flex flex-col gap-2 sm:basis-full sm:flex-row sm:flex-wrap sm:items-end">
              {fields.data.map((d) => (
                <Field key={d.id} label={d.name}><FieldFilter def={d} value={fieldFilters[d.id] ?? ""} onChange={(v) => setField(d.id, v)} /></Field>
              ))}
            </div>
          )}
        </FilterBar>
        {f.unscheduled && (
          <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-800">
            Needs scheduling
            <button type="button" aria-label="Remove Needs scheduling filter" className="px-1" onClick={() => set({ unscheduled: false })}>×</button>
          </span>
        )}
      </div>
      <ErrorState error={fields.error} onRetry={() => fields.refetch()} />
      <ErrorState error={list.error} onRetry={() => list.refetch()} />
      {canWrite && selected.size > 0 && (
        <BulkBar ids={[...selected]} onDone={() => { setSelected(new Set()); qc.invalidateQueries({ queryKey: ["tickets"] }); }} />
      )}
      <TicketTable
        tickets={items}
        loading={list.isLoading}
        sort={{ key: f.sort, dir: f.descending ? "desc" : "asc" }}
        onSort={(s) => set({ sort: s.key, descending: s.dir === "desc" })}
        selected={canWrite ? selected : undefined}
        onToggle={canWrite ? toggle : undefined}
        onToggleAll={(on) => setSelected(on ? new Set(items.map((t) => t.id)) : new Set())}
      />
      {!list.isLoading && (
        <div className="flex items-center justify-between text-sm text-slate-500">
          <span>{total === 0 ? "No tickets" : `${offset + 1}–${Math.min(offset + PAGE, total)} of ${total}`}</span>
          <span className="flex gap-2">
            <Button variant="secondary" disabled={offset === 0} onClick={() => setU({ page: f.page - 1 })}>Previous</Button>
            <Button variant="secondary" disabled={offset + PAGE >= total} onClick={() => setU({ page: f.page + 1 })}>Next</Button>
          </span>
        </div>
      )}
      <NewTicketDialog open={f.new} onClose={() => setU({ new: false })} />
    </div>
  );
}

/** The `fields` URL value: {"<field id>": "<value>"}. Anything else (a hand-edited link) means no filter. */
function parseFieldFilters(raw: string): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(raw || "{}");
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, String(v)]));
  } catch {
    return {};
  }
}

function FieldFilter({ def: d, value, onChange, ...rest }: { def: CustomFieldDef; value: string; onChange: (value: string) => void }) {
  const options = d.field_type === "checkbox" ? [["true", "Yes"], ["false", "No"]] : d.field_type === "dropdown" ? (d.options ?? []).map((o) => [o, o]) : null;
  if (options)
    return (
      <select {...rest} className={inputCls} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Any</option>
        {options.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
      </select>
    );
  return <input {...rest} className={inputCls} type={d.field_type === "text" ? "text" : d.field_type} step="any" value={value} onChange={(e) => onChange(e.target.value)} />;
}

function BulkBar({ ids, onDone }: { ids: number[]; onDone: () => void }) {
  const lk = useLookups();
  const [c, setC] = useState({ status: "", assignee_id: "", queue_id: "", priority_id: "" });
  const [result, setResult] = useState<BulkResult | null>(null);
  const changes = {
    ...(c.status && { status_id: Number(c.status) }),
    ...(c.assignee_id && { assignee_id: Number(c.assignee_id) }),
    ...(c.queue_id && { queue_id: Number(c.queue_id) }),
    ...(c.priority_id && { priority_id: Number(c.priority_id) }),
  };
  const apply = useMutation({
    mutationFn: (ch: object) => api<BulkResult>("/tickets/bulk", { method: "POST", json: { ticket_ids: ids, changes: ch } }),
    onSuccess: (r) => {
      setResult(r);
      if (r.failed.length === 0) onDone();
    },
  });
  const sel = (label: string, key: keyof typeof c, opts: { id: number | string; name: string }[]) => (
    <Field label={label}>
      <select className={inputCls} value={c[key]} onChange={(e) => setC({ ...c, [key]: e.target.value })}>
        <option value="">No change</option>
        {opts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </Field>
  );
  return (
    <div className="space-y-2 rounded-lg border border-blue-300 bg-blue-50 p-3" role="region" aria-label="Bulk actions">
      <div className="flex flex-wrap items-end gap-3">
        <b className="pb-2 text-sm">{ids.length} selected</b>
        {sel("Status", "status", lk.statuses.filter((s) => !s.archived_at).map((s) => ({ id: s.id, name: s.name })))}
        {sel("Assignee", "assignee_id", lk.techs.map((u) => ({ id: u.id, name: u.display_name })))}
        {sel("Queue", "queue_id", lk.queues.map((q) => ({ id: q.id, name: q.name })))}
        {sel("Priority", "priority_id", lk.priorities.map((p) => ({ id: p.id, name: p.name })))}
        <Button disabled={apply.isPending || Object.keys(changes).length === 0} onClick={() => apply.mutate(changes)}>Apply to {ids.length}</Button>
        <Button variant="secondary" disabled={apply.isPending} onClick={() => apply.mutate({ status: "closed" })}>Close {ids.length}</Button>
      </div>
      <ErrorMsg error={apply.error} />
      {result && result.failed.length > 0 && (
        <div className="text-sm text-red-700">
          {result.updated} updated, {result.failed.length} failed:
          <ul className="list-disc pl-5">{result.failed.map((f) => <li key={f.id}>Ticket id {f.id}: {f.error}</li>)}</ul>
          <Button variant="secondary" onClick={onDone}>Dismiss</Button>
        </div>
      )}
    </div>
  );
}
