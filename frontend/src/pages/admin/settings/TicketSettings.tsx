import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ReactNode, useRef, useState } from "react";
import { AppSettings, CannedResponse, CustomFieldDef, FieldType, Lookup, Priority, Queue, TicketStatusRow, api } from "../../../api";
import DataTable from "../../../components/DataTable";
import SettingsList from "../../../components/SettingsList";
import { can, useMe } from "../../../auth";
import { fmtDuration } from "../../../format";
import { Button, Card, ErrorMsg, Field, inputCls } from "../../../ui";

const SECTIONS = [
  ["queues", "Queues"],
  ["categories", "Categories"],
  ["work-types", "Work types"],
  ["priorities", "Priorities"],
  ["statuses", "Statuses"],
  ["types", "Types"],
  ["canned", "Canned responses"],
];

const Section = ({ id, children }: { id: string; children: ReactNode }) => <section id={id} className="scroll-mt-20">{children}</section>;

export default function TicketSettings() {
  const { data: me } = useMe();
  // Ticket types, custom fields and canned responses are written under config:manage, not service:configure.
  const general = can(me, "config:manage");
  const shown = SECTIONS.filter(([id]) => general || !["types", "canned"].includes(id));
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight">Tickets</h1>
      <nav aria-label="On this page" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {shown.map(([id, label]) => <a key={id} href={`#${id}`} className="text-blue-700 hover:underline">{label}</a>)}
      </nav>
      <Section id="queues"><SimpleList title="Queues" path="queues" defaults /></Section>
      <Section id="categories"><SimpleList title="Categories" path="categories" /></Section>
      <Section id="work-types"><SimpleList title="Work types" path="work-types" /></Section>
      <Section id="priorities"><PrioritiesCard /></Section>
      <Section id="statuses"><StatusesCard /></Section>
      {general && <Section id="types"><TicketTypesCard /></Section>}
      {general && <Section id="canned"><CannedCard /></Section>}
    </div>
  );
}

/** '4h 00m', '4h', '30m', '1:30' or bare minutes -> minutes; '' -> null; anything else (or 0) -> undefined. */
export function parseDuration(text: string): number | null | undefined {
  const t = text.trim();
  if (!t) return null;
  let m: RegExpMatchArray | null;
  let minutes: number;
  if ((m = t.match(/^(\d+)\s*h(?:\s*(\d{1,2})\s*m?)?$/i))) minutes = Number(m[1]) * 60 + Number(m[2] ?? 0);
  else if ((m = t.match(/^(\d+)\s*m$/i))) minutes = Number(m[1]);
  else if ((m = t.match(/^(\d+):(\d{2})$/))) minutes = Number(m[1]) * 60 + Number(m[2]);
  else if (/^\d+$/.test(t)) minutes = Number(t);
  else return undefined;
  return minutes > 0 ? minutes : undefined;
}

const round1 = (x: number) => Math.round(x * 10) / 10;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** '≈ 3 business days', or '≈ 6 business hours' under one business day. */
function businessEquivalent(minutes: number | null, perDay: number): string {
  if (!minutes || perDay <= 0) return "";
  return minutes >= perDay ? `≈ ${plural(round1(minutes / perDay), "business day")}` : `≈ ${plural(round1(minutes / 60), "business hour")}`;
}

/** One 'Xh YYm' text field; commits on blur or Enter, and a bad entry stays put with a message. */
function DurationInput({ label, value, perDay, onCommit, className = "" }: { label: string; value: number | null; perDay: number; onCommit: (m: number | null) => void; className?: string }) {
  const show = (m: number | null) => (m === null ? "" : fmtDuration(m));
  const [text, setText] = useState(show(value));
  const [bad, setBad] = useState(false);
  const [seen, setSeen] = useState(value);
  if (seen !== value) { setSeen(value); setText(show(value)); setBad(false); }
  const commit = () => {
    const m = parseDuration(text);
    if (m === undefined) return setBad(true);
    setBad(false);
    setText(show(m));
    if (m !== value) onCommit(m);
  };
  const note = bad ? "Enter hours and minutes like 4h 00m" : businessEquivalent(parseDuration(text) ?? null, perDay);
  return (
    <span className={`flex flex-wrap items-center gap-2 ${className}`}>
      <input
        aria-label={label}
        className={inputCls + " w-28 tabular-nums"}
        placeholder="None"
        value={text}
        aria-invalid={bad || undefined}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), e.currentTarget.blur())}
      />
      <span className={`text-xs ${bad ? "text-red-700" : "text-slate-500"}`}>{note}</span>
    </span>
  );
}

export function SimpleList({ title, path, defaults }: { title: string; path: string; defaults?: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["cfg", path], queryFn: () => api<(Lookup & Partial<Queue>)[]>(`/${path}?include_archived=true`) });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["cfg", path] });
    qc.invalidateQueries({ queryKey: ["lookup"] });
  };
  const add = useMutation({ mutationFn: (name: string) => api(`/${path}`, { method: "POST", json: { name } }), onSuccess: refresh });
  const act = useMutation({
    mutationFn: ({ id, action, json }: { id: number; action?: string; json?: object }) =>
      action ? api(`/${path}/${id}/${action}`, { method: "POST" }) : api(`/${path}/${id}`, { method: "PATCH", json }),
    onSuccess: refresh,
  });
  return (
    <Card title={title}>
      <SettingsList
        items={q.data ?? []}
        getName={(x) => x.name}
        getKey={(x) => x.id}
        isArchived={(x) => !!x.archived_at}
        badges={(x) => x.is_default && <b className="text-xs text-blue-700">default</b>}
        onRename={(x, name) => act.mutate({ id: x.id, json: { name } })}
        onArchive={(x) => act.mutate({ id: x.id, action: "archive" })}
        onRestore={(x) => act.mutate({ id: x.id, action: "unarchive" })}
        onAdd={(name) => add.mutate(name)}
        addLabel={`Add ${title.toLowerCase().replace(/ies$/, "y").replace(/s$/, "")}`}
        extraActions={(x) => (defaults && !x.is_default ? [{ label: "Make default", onClick: () => act.mutate({ id: x.id, json: { is_default: true } }) }] : [])}
      />
      <ErrorMsg error={add.error ?? act.error} />
    </Card>
  );
}

function PrioritiesCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["cfg", "priorities"], queryFn: () => api<Priority[]>("/priorities?include_archived=true") });
  const settings = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings>("/settings") });
  const perDay = settings.data ? settings.data.business_end_minute - settings.data.business_start_minute : 0;
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["cfg", "priorities"] });
    qc.invalidateQueries({ queryKey: ["lookup"] });
  };
  const save = useMutation({ mutationFn: ({ id, json }: { id: number; json: object }) => api(`/priorities/${id}`, { method: "PATCH", json }), onSuccess: refresh });
  const blank = { name: "", rank: "5", fr: null as number | null, res: null as number | null };
  const [n, setN] = useState(blank);
  const [formKey, setFormKey] = useState(0);
  const add = useMutation({
    mutationFn: () => api("/priorities", { method: "POST", json: { name: n.name, rank: Number(n.rank), first_response_minutes: n.fr, resolution_minutes: n.res } }),
    onSuccess: () => { setN(blank); setFormKey((k) => k + 1); refresh(); },
  });
  return (
    <Card title="Priorities and SLA targets (business minutes)">
      <p className="mb-2 text-sm text-slate-600">Targets count business time only. Type hours and minutes, for example 4h 00m; leave blank for no target.</p>
      <DataTable
        caption="Priorities and SLA targets"
        loading={q.isLoading}
        rows={q.data ?? []}
        rowKey={(p) => p.id}
        empty="No priorities yet."
        columns={[
          { key: "name", header: "Priority", cell: (p) => <span className={p.archived_at ? "text-slate-400 line-through" : ""}>{p.name}{p.is_default && <b className="ml-2 text-xs text-blue-700">default</b>}</span> },
          { key: "fr", header: "First response", className: "!max-w-none !overflow-visible", cell: (p) => <DurationInput label={`${p.name} first response`} value={p.first_response_minutes} perDay={perDay} onCommit={(m) => save.mutate({ id: p.id, json: { first_response_minutes: m } })} /> },
          { key: "res", header: "Resolution", className: "!max-w-none !overflow-visible", cell: (p) => <DurationInput label={`${p.name} resolution`} value={p.resolution_minutes} perDay={perDay} onCommit={(m) => save.mutate({ id: p.id, json: { resolution_minutes: m } })} /> },
          {
            key: "more",
            header: "⋯",
            cell: (p) =>
              !p.is_default && !p.archived_at ? (
                <details>
                  <summary aria-label={`Actions for ${p.name}`} className="grid h-11 w-11 cursor-pointer list-none place-items-center rounded-lg text-slate-600 hover:bg-slate-100 sm:h-8 sm:w-8">⋯</summary>
                  <div className="rounded-lg border border-slate-200 bg-surface p-1">
                    <button type="button" className="flex min-h-11 w-full items-center rounded-md px-3 text-left text-sm hover:bg-slate-100" onClick={() => save.mutate({ id: p.id, json: { is_default: true } })}>Make default</button>
                  </div>
                </details>
              ) : null,
          },
        ]}
      />
      <ErrorMsg error={save.error ?? add.error} />
      <form key={formKey} className="mt-3 grid gap-2 sm:flex sm:flex-wrap sm:items-start" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <Field label="Name"><input className={inputCls} required value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} /></Field>
        <div className="sm:w-20"><Field label="Rank"><input className={inputCls} type="number" min={1} value={n.rank} onChange={(e) => setN({ ...n, rank: e.target.value })} /></Field></div>
        <div><span className="mb-1 block text-sm font-medium">First response</span><DurationInput label="New first response" value={n.fr} perDay={perDay} onCommit={(m) => setN((x) => ({ ...x, fr: m }))} /></div>
        <div><span className="mb-1 block text-sm font-medium">Resolution</span><DurationInput label="New resolution" value={n.res} perDay={perDay} onCommit={(m) => setN((x) => ({ ...x, res: m }))} /></div>
        <div className="sm:pt-6"><Button type="submit">Add priority</Button></div>
      </form>
    </Card>
  );
}

const PLACEHOLDERS = ["{{contact_name}}", "{{ticket_number}}"];

function CannedCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["cfg", "canned-responses"], queryFn: () => api<CannedResponse[]>("/canned-responses?include_archived=true") });
  const [f, setF] = useState({ name: "", body: "" });
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["cfg", "canned-responses"] });
    qc.invalidateQueries({ queryKey: ["canned"] });
  };
  const add = useMutation({ mutationFn: () => api("/canned-responses", { method: "POST", json: f }), onSuccess: () => { setF({ name: "", body: "" }); refresh(); } });
  const act = useMutation({ mutationFn: ({ id, action }: { id: number; action: string }) => api(`/canned-responses/${id}/${action}`, { method: "POST" }), onSuccess: refresh });
  const insert = (chip: string) => {
    const el = bodyRef.current;
    const at = el?.selectionStart ?? f.body.length;
    const end = el?.selectionEnd ?? at;
    setF({ ...f, body: f.body.slice(0, at) + chip + f.body.slice(end) });
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + chip.length, at + chip.length); });
  };
  return (
    <Card title="Canned responses">
      <p className="mb-2 text-sm text-slate-600">Reusable replies for the note box. Placeholders fill in when the reply is used; click one to insert it into the text.</p>
      <ul className="divide-y divide-slate-100 text-sm">
        {q.data?.map((x) => (
          <li key={x.id} className="flex items-start justify-between gap-2 py-1.5">
            <span className={x.archived_at ? "text-slate-400 line-through" : ""}><b>{x.name}</b><span className="block whitespace-pre-wrap text-slate-600">{x.body}</span></span>
            <Button variant="secondary" onClick={() => act.mutate({ id: x.id, action: x.archived_at ? "unarchive" : "archive" })}>{x.archived_at ? "Restore" : "Archive"}</Button>
          </li>
        ))}
      </ul>
      <ErrorMsg error={add.error ?? act.error} />
      <form className="mt-2 space-y-2" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <Field label="Name"><input className={inputCls} required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Text"><textarea ref={bodyRef} className={inputCls} rows={3} required value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          Insert:
          {PLACEHOLDERS.map((c) => <button key={c} type="button" className="rounded-full border border-slate-300 px-2 py-1 font-mono hover:bg-slate-100" onClick={() => insert(c)}>{c}</button>)}
        </div>
        <Button type="submit">Add response</Button>
      </form>
    </Card>
  );
}

// S3: sentence-case labels; the note says what the behaviour does.
const BEHAVIOR_LABEL: Record<string, string> = {
  new: "New",
  open: "Open",
  waiting_on_customer: "Waiting on customer",
  resolved: "Resolved",
  closed: "Closed",
};
const BEHAVIOR_NOTE: Record<string, string> = {
  new: "counts as New",
  open: "counts as Open",
  waiting_on_customer: "pauses the SLA clock",
  resolved: "stops the SLA clock",
  closed: "stops the SLA clock",
};

function StatusesCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["cfg", "ticket-statuses"], queryFn: () => api<TicketStatusRow[]>("/ticket-statuses?include_archived=true") });
  const [behavior, setBehavior] = useState("open");
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["cfg", "ticket-statuses"] });
    qc.invalidateQueries({ queryKey: ["lookup"] });
  };
  const add = useMutation({ mutationFn: (name: string) => api("/ticket-statuses", { method: "POST", json: { name, behavior } }), onSuccess: refresh });
  const act = useMutation({ mutationFn: ({ id, action }: { id: number; action: string }) => api(`/ticket-statuses/${id}/${action}`, { method: "POST" }), onSuccess: refresh });
  const rename = useMutation({ mutationFn: ({ id, name }: { id: number; name: string }) => api(`/ticket-statuses/${id}`, { method: "PATCH", json: { name } }), onSuccess: refresh });
  return (
    <Card title="Ticket statuses">
      <p className="mb-2 text-sm text-slate-600">Each status behaves like one of the five built-in states, chosen when you create it and fixed afterwards, so SLA clocks, reopening on customer replies, and the dashboard keep working.</p>
      <SettingsList
        items={q.data ?? []}
        getName={(x) => x.name}
        getKey={(x) => x.id}
        isArchived={(x) => !!x.archived_at}
        badges={(x) => <span className="text-xs text-slate-500">Behaves like: {BEHAVIOR_LABEL[x.behavior] ?? x.behavior}</span>}
        onRename={(x, name) => rename.mutate({ id: x.id, name })}
        onArchive={(x) => act.mutate({ id: x.id, action: "archive" })}
        onRestore={(x) => act.mutate({ id: x.id, action: "unarchive" })}
        onAdd={(name) => add.mutate(name)}
        addLabel="Add status"
      />
      <div className="mt-2 max-w-sm">
        <Field label="New statuses behave like">
          <select className={inputCls} value={behavior} onChange={(e) => setBehavior(e.target.value)}>
            {Object.entries(BEHAVIOR_LABEL).map(([k, v]) => <option key={k} value={k}>{v} ({BEHAVIOR_NOTE[k]})</option>)}
          </select>
        </Field>
      </div>
      <ErrorMsg error={add.error ?? act.error ?? rename.error} />
    </Card>
  );
}

const FIELD_TYPES: FieldType[] = ["text", "number", "date", "dropdown", "checkbox"];

function TicketTypesCard() {
  const qc = useQueryClient();
  const types = useQuery({ queryKey: ["cfg", "ticket-types"], queryFn: () => api<Lookup[]>("/ticket-types?include_archived=true") });
  const [open, setOpen] = useState<number | null>(null);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["cfg"] });
    qc.invalidateQueries({ queryKey: ["lookup"] });
  };
  const add = useMutation({ mutationFn: (name: string) => api("/ticket-types", { method: "POST", json: { name } }), onSuccess: refresh });
  const act = useMutation({ mutationFn: ({ id, action }: { id: number; action: string }) => api(`/ticket-types/${id}/${action}`, { method: "POST" }), onSuccess: refresh });
  const rename = useMutation({ mutationFn: ({ id, name }: { id: number; name: string }) => api(`/ticket-types/${id}`, { method: "PATCH", json: { name } }), onSuccess: refresh });
  const current = types.data?.find((x) => x.id === open);
  return (
    <Card title="Ticket types and custom fields">
      <p className="mb-2 text-sm text-slate-600">A type (for example New hire) carries its own extra fields. Required fields are enforced when a ticket gets the type. Fields can be hidden but never deleted, so old tickets keep their answers. Clients can choose a type on the portal once it has a field marked Show to client, and see and fill in only those fields.</p>
      <SettingsList
        items={types.data ?? []}
        getName={(x) => x.name}
        getKey={(x) => x.id}
        isArchived={(x) => !!x.archived_at}
        onRename={(x, name) => rename.mutate({ id: x.id, name })}
        onArchive={(x) => act.mutate({ id: x.id, action: "archive" })}
        onRestore={(x) => act.mutate({ id: x.id, action: "unarchive" })}
        onAdd={(name) => add.mutate(name)}
        addLabel="Add type"
        extraActions={(x) => [{ label: open === x.id ? "Hide fields" : "Fields", onClick: () => setOpen(open === x.id ? null : x.id) }]}
      />
      <ErrorMsg error={add.error ?? act.error ?? rename.error} />
      {current && <FieldsEditor typeId={current.id} typeName={current.name} />}
    </Card>
  );
}

function FieldsEditor({ typeId, typeName }: { typeId: number; typeName: string }) {
  const qc = useQueryClient();
  const key = ["cfg", "fields", typeId];
  const q = useQuery({ queryKey: key, queryFn: () => api<CustomFieldDef[]>(`/ticket-types/${typeId}/fields?include_archived=true`) });
  const [f, setF] = useState({ field_type: "text" as FieldType, options: "", required: false, client_visible: false });
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const add = useMutation({
    mutationFn: (name: string) => api(`/ticket-types/${typeId}/fields`, {
      method: "POST",
      json: { name, field_type: f.field_type, required: f.required, client_visible: f.client_visible, options: f.field_type === "dropdown" ? f.options.split(",").map((o) => o.trim()).filter(Boolean) : null },
    }),
    onSuccess: refresh,
  });
  const patch = useMutation({ mutationFn: ({ id, json }: { id: number; json: Record<string, unknown> }) => api(`/custom-fields/${id}`, { method: "PATCH", json }), onSuccess: refresh });
  const act = useMutation({ mutationFn: ({ id, action }: { id: number; action: string }) => api(`/custom-fields/${id}/${action}`, { method: "POST" }), onSuccess: refresh });
  return (
    <div className="mt-3 rounded border border-slate-200 p-3">
      <h3 className="mb-1 text-sm font-semibold">Fields of {typeName}</h3>
      <SettingsList
        items={q.data ?? []}
        getName={(d) => d.name}
        getKey={(d) => d.id}
        isArchived={(d) => !!d.archived_at}
        badges={(d) => <span className="text-xs text-slate-500">{d.field_type}{d.options ? ` (${d.options.join(", ")})` : ""}{d.required ? " · required" : ""}{d.client_visible ? " · shown to client" : ""}</span>}
        onRename={(d, name) => patch.mutate({ id: d.id, json: { name } })}
        onArchive={(d) => act.mutate({ id: d.id, action: "archive" })}
        onRestore={(d) => act.mutate({ id: d.id, action: "unarchive" })}
        onAdd={(name) => add.mutate(name)}
        addLabel="Add field"
        extraActions={(d) => [
          { label: d.required ? "Make optional" : "Make required", onClick: () => patch.mutate({ id: d.id, json: { required: !d.required } }) },
          { label: d.client_visible ? "Hide from client" : "Show to client", onClick: () => patch.mutate({ id: d.id, json: { client_visible: !d.client_visible } }) },
        ]}
      />
      <ErrorMsg error={add.error ?? patch.error ?? act.error} />
      <div className="mt-2 flex flex-wrap items-end gap-3">
        <Field label="Kind for new fields">
          <select className={inputCls} value={f.field_type} onChange={(e) => setF({ ...f, field_type: e.target.value as FieldType })}>
            {FIELD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </Field>
        {f.field_type === "dropdown" && <Field label="Options (comma separated)"><input className={inputCls} value={f.options} onChange={(e) => setF({ ...f, options: e.target.value })} /></Field>}
        <label className="flex items-center gap-1 pb-2 text-sm"><input type="checkbox" checked={f.required} onChange={(e) => setF({ ...f, required: e.target.checked })} />Required</label>
        <label className="flex items-center gap-1 pb-2 text-sm"><input type="checkbox" checked={f.client_visible} onChange={(e) => setF({ ...f, client_visible: e.target.checked })} />Show to client</label>
      </div>
    </div>
  );
}
