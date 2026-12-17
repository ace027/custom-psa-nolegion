import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { AuditEntry, Page, User, api } from "../api";
import FilterBar from "../components/FilterBar";
import PageHeader from "../components/PageHeader";
import { EmptyState, Skeleton } from "../components/States";
import useUrlState from "../components/useUrlState";
import { fmtDateTime, fmtRelative } from "../format";
import { Button, ErrorMsg, Field, inputCls } from "../ui";
import { ACTION_OPTIONS, createdWith, isCreate, sentence, who } from "./auditLabels";

const show = (v: unknown) => (v === null || v === undefined || v === "" ? "(empty)" : typeof v === "object" ? JSON.stringify(v) : String(v));

function Entry({ a }: { a: AuditEntry }) {
  const [raw, setRaw] = useState(false);
  const [open, setOpen] = useState(false);
  const text = sentence(a);
  const created = isCreate(a);
  const withFields = created ? createdWith(a) : "";
  const n = a.changes.length;
  return (
    <li className="space-y-1 px-3 py-2 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <time dateTime={a.occurred_at} title={fmtDateTime(a.occurred_at)} className="w-24 shrink-0 text-xs text-slate-500">{fmtRelative(a.occurred_at)}</time>
        <span className="font-medium">{who(a)}</span>
        <span>{text}</span>
      </div>
      {withFields && <p className="break-words pl-0 text-xs text-slate-600 sm:pl-[6.75rem]">Created with: {withFields}</p>}
      <div className="flex flex-wrap items-center gap-3 sm:pl-[6.75rem]">
        {!created && n > 0 && (
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-[32px] rounded px-1 text-xs text-blue-700 underline focus-visible:outline focus-visible:outline-2">
            {n} {n === 1 ? "change" : "changes"}
          </button>
        )}
        <button type="button" aria-expanded={raw} onClick={() => setRaw(!raw)} aria-label={`Raw data for ${who(a)} ${text}`} className="min-h-[32px] rounded px-1 text-xs text-blue-700 underline focus-visible:outline focus-visible:outline-2">{raw ? "Hide raw" : "Show raw"}</button>
      </div>
      {open && (
        <ul className="space-y-0.5 text-xs sm:pl-[6.75rem]">
          {a.changes.map((c) => <li key={c.field} className="break-words">{c.label}: {show(c.before)} → {show(c.after)}</li>)}
        </ul>
      )}
      {raw && <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded bg-slate-100 p-2 text-xs">{JSON.stringify({ before: a.before, after: a.after, detail: a.detail }, null, 2)}</pre>}
    </li>
  );
}

export default function Audit() {
  const [f, set, reset] = useUrlState({ action: "", actor: "", type: "", from: "", to: "" });
  const [offset, setOffset] = useState(0);
  const limit = 50;
  const users = useQuery({ queryKey: ["users"], queryFn: () => api<User[]>("/users") });
  const types = useQuery({ queryKey: ["audit-entity-types"], queryFn: () => api<{ value: string; label: string }[]>("/audit/entity-types") });
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  for (const [k, v] of Object.entries({ action: f.action, actor_id: f.actor, entity_type: f.type, date_from: f.from, date_to: f.to })) if (v) params.set(k, v);
  const q = useQuery({ queryKey: ["audit", params.toString()], queryFn: () => api<Page<AuditEntry>>(`/audit?${params}`), placeholderData: keepPreviousData });
  const change = (key: keyof typeof f) => (e: { target: { value: string } }) => { set({ [key]: e.target.value }); setOffset(0); };
  const active = Object.values(f).filter(Boolean).length;
  return (
    <div className="space-y-4">
      <PageHeader title="Audit log" subtitle="Who changed what, newest first." />
      <FilterBar activeCount={active} onReset={() => { reset(); setOffset(0); }}>
        <Field label="Person">
          <select className={inputCls} value={f.actor} onChange={change("actor")}>
            <option value="">Anyone</option>
            {users.data?.map((u) => <option key={u.id} value={u.id}>{u.display_name}</option>)}
          </select>
        </Field>
        <Field label="Record type">
          <select className={inputCls} value={f.type} onChange={change("type")}>
            <option value="">Any</option>
            {types.data?.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </Field>
        <Field label="From"><input type="date" max={f.to || undefined} className={inputCls} value={f.from} onChange={change("from")} /></Field>
        <Field label="To"><input type="date" min={f.from || undefined} className={inputCls} value={f.to} onChange={change("to")} /></Field>
        <Field label="Action">
          <select className={inputCls} value={f.action} onChange={change("action")}>
            <option value="">Any</option>
            {ACTION_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
      </FilterBar>
      <ErrorMsg error={q.error} />
      <ErrorMsg error={types.error} />
      <div className="rounded-xl border border-slate-200 bg-surface shadow-card">
        {q.isLoading && <div className="p-3"><Skeleton lines={5} /></div>}
        {q.data && q.data.items.length === 0 ? (
          <div className="px-3"><EmptyState message="No audit entries match these filters." /></div>
        ) : (
          <ul className="divide-y divide-slate-100">{q.data?.items.map((a) => <Entry key={a.id} a={a} />)}</ul>
        )}
      </div>
      <nav aria-label="Audit paging" className="flex items-center gap-3 text-sm">
        <Button variant="secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}><span aria-hidden="true">← </span>Newer</Button>
        <span aria-live="polite">{q.data && q.data.total > 0 ? `${offset + 1}–${Math.min(offset + limit, q.data.total)} of ${q.data.total}` : ""}</span>
        <Button variant="secondary" disabled={!q.data || offset + limit >= q.data.total} onClick={() => setOffset(offset + limit)}>Older<span aria-hidden="true"> →</span></Button>
      </nav>
    </div>
  );
}
