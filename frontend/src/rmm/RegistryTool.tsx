import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import ConfirmInline from "../components/ConfirmInline";
import DataTable, { Column } from "../components/DataTable";
import { ErrorState, Skeleton } from "../components/States";
import { Button, ErrorMsg, Field, fmtBytes, inputCls } from "../ui";
import PickedPanel from "./PickedPanel";
import { childPath, parentPath, parseReg, REG_TYPE_HINT, REG_TYPE_LABEL, regEditText, regText, type RegKey, type RegType, type RegValue, type ToolCall } from "./tools";

const SHOWN = 300; // a key can have 20,000 subkeys; past this, find them by name
const nameOf = (name: string) => name || "(Default)";

export default function RegistryTool({ sessionId, call }: { sessionId: string; call: ToolCall }) {
  const [path, setPath] = useState("");
  const [typed, setTyped] = useState("");
  const go = (to: string) => { setPath(to); setTyped(to); };
  return (
    <div className="space-y-3 text-sm">
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => { e.preventDefault(); go(typed.trim().replace(/\\+$/, "")); }}
      >
        <input aria-label="Registry key" placeholder="HKLM\SOFTWARE\…" className={`${inputCls} font-mono`} value={typed} onChange={(e) => setTyped(e.target.value)} />
        <Button type="submit" variant="secondary" className="min-h-11 sm:min-h-0">Go</Button>
        <Button type="button" variant="secondary" className="min-h-11 sm:min-h-0" disabled={!path} title={path ? undefined : "This is the top"} onClick={() => go(parentPath(path))}>Up</Button>
      </form>
      {/* Keyed by path: no edit or confirmation may carry over to another key. */}
      <KeyView key={path} path={path} sessionId={sessionId} call={call} go={go} />
    </div>
  );
}

function KeyView({ path, sessionId, call, go }: { path: string; sessionId: string; call: ToolCall; go: (path: string) => void }) {
  const qc = useQueryClient();
  const base = ["rmm", "tools", sessionId, "registry"];
  const [find, setFind] = useState("");
  const [editing, setEditing] = useState<RegValue | "new" | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<"key" | "tree" | null>(null);
  // Values can hold secrets: nothing is kept once the page moves on.
  const q = useQuery({ queryKey: [...base, path], queryFn: () => call<RegKey>("registry.list", { path }), retry: false, gcTime: 0, refetchOnWindowFocus: false });
  const refresh = () => qc.invalidateQueries({ queryKey: base });
  const create = useMutation({ mutationFn: (name: string) => call("registry.create_key", { path: childPath(path, name) }), onSuccess: (_, name) => go(childPath(path, name)) });
  const remove = useMutation({
    mutationFn: (recursive: boolean) => call("registry.delete_key", { path, recursive }),
    onSuccess: () => go(parentPath(path)),
    onError: () => { setDeleting(null); refresh(); },
  });
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Skeleton lines={5} />;

  const text = find.trim().toLowerCase();
  const keys = q.data.subkeys.filter((k) => !text || k.toLowerCase().includes(text));
  const values = q.data.values.filter((v) => !text || nameOf(v.name).toLowerCase().includes(text));
  const columns: Column<RegValue>[] = [
    { key: "name", header: "Value", cell: (v) => <button type="button" className="font-medium text-blue-700 hover:underline" title={nameOf(v.name)} onClick={() => setEditing(v)}>{nameOf(v.name)}</button> },
    { key: "type", header: "Type", cell: (v) => (v.type === "OTHER" ? `Other (${v.data.code})` : v.type) },
    { key: "data", header: "Data", cell: (v) => `${regText(v)}${v.truncated ? "…" : ""}` },
    { key: "size", header: "Size", numeric: true, cell: (v) => fmtBytes(v.size) },
  ];
  const deep = path.includes("\\"); // a root cannot be deleted
  return (
    <div className="space-y-3">
      {q.data.incomplete && <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">This key holds more than the device can list. Type a longer path to reach the rest.</p>}
      {editing && <ValueEditor key={editing === "new" ? "new" : `v:${editing.name}`} path={path} value={editing === "new" ? null : editing} taken={q.data.values.map((v) => v.name.toLowerCase())} call={call} onDone={() => { setEditing(null); refresh(); }} onCancel={() => setEditing(null)} />}
      <input type="search" aria-label="Find in this key" placeholder="Find in this key" className={inputCls} value={find} onChange={(e) => setFind(e.target.value)} />
      <section aria-label="Subkeys" className="space-y-1">
        <h3 className="font-semibold">Subkeys ({keys.length})</h3>
        <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
          {keys.slice(0, SHOWN).map((k) => (
            <li key={k}><button type="button" className="min-h-11 w-full break-all px-3 py-1.5 text-left text-blue-700 hover:bg-slate-100 sm:min-h-0" onClick={() => go(childPath(path, k))}>{k}</button></li>
          ))}
          {keys.length === 0 && <li className="px-3 py-1.5 text-slate-500">None.</li>}
        </ul>
        {keys.length > SHOWN && <p className="text-slate-500">The first {SHOWN} are shown. Find the others by name.</p>}
      </section>
      {path && (
        <>
          <section aria-label="Values" className="space-y-1">
            <h3 className="font-semibold">Values ({values.length})</h3>
            <DataTable caption="Registry values" columns={columns} rows={values.slice(0, SHOWN)} rowKey={(v) => v.name} empty="No values." />
            {values.length > SHOWN && <p className="text-slate-500">The first {SHOWN} are shown. Find the others by name.</p>}
          </section>
          {adding !== null ? (
            <form className="space-y-2 rounded-lg border border-slate-200 p-3" onSubmit={(e) => { e.preventDefault(); if (adding.trim()) create.mutate(adding.trim()); }}>
              <Field label="New key name" required hint={`Created under ${path}`}>
                <input autoFocus className={inputCls} value={adding} onChange={(e) => setAdding(e.target.value)} />
              </Field>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button type="submit" className="min-h-11 sm:min-h-0" disabled={!adding.trim() || create.isPending} title={adding.trim() ? undefined : "Enter a name first"}>Create key</Button>
                <Button type="button" variant="secondary" className="min-h-11 sm:min-h-0" onClick={() => { setAdding(null); create.reset(); }}>Cancel</Button>
              </div>
              <ErrorMsg error={create.error} />
            </form>
          ) : deleting ? (
            <ConfirmInline
              danger
              prompt={deleting === "tree" ? `Delete ${path} and all its ${q.data.subkeys.length} subkeys?` : `Delete ${path}?`}
              summary="Its values are deleted too. This cannot be undone here; the RMM's audit log keeps the old content."
              confirmLabel="Delete key"
              onConfirm={() => remove.mutate(deleting === "tree")}
              onCancel={() => setDeleting(null)}
            />
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button type="button" variant="secondary" className="min-h-11 sm:min-h-0" onClick={() => setEditing("new")}>New value</Button>
              <Button type="button" variant="secondary" className="min-h-11 sm:min-h-0" onClick={() => setAdding("")}>New key</Button>
              {deep && <Button type="button" variant="danger" className="min-h-11 sm:min-h-0" disabled={remove.isPending} onClick={() => { remove.reset(); setDeleting(q.data.subkeys.length > 0 ? "tree" : "key"); }}>Delete this key</Button>}
            </div>
          )}
          <ErrorMsg error={remove.error} />
        </>
      )}
    </div>
  );
}

function ValueEditor({ path, value, taken, call, onDone, onCancel }: {
  path: string;
  /** null: a new value */
  value: RegValue | null;
  taken: string[];
  call: ToolCall;
  onDone: () => void;
  onCancel: () => void;
}) {
  // The list cuts large values: read the whole one before it can be edited.
  const full = useQuery({
    queryKey: ["rmm", "tools", "value", path, value?.name],
    queryFn: () => call<RegValue>("registry.get_value", { path, name: value!.name }),
    enabled: !!value?.truncated, retry: false, gcTime: 0, staleTime: 0, refetchOnWindowFocus: false,
  });
  const current = value?.truncated ? full.data : value;
  const [name, setName] = useState("");
  const [type, setType] = useState<RegType>("REG_SZ");
  const [edited, setEdited] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const save = useMutation({ mutationFn: (v: unknown) => call("registry.set_value", { path, name: value ? value.name : name, value: v }), onSuccess: onDone });
  const remove = useMutation({ mutationFn: () => call("registry.delete_value", { path, name: value!.name }), onSuccess: onDone, onError: () => setDeleting(false) });

  const original = current ? regEditText(current) : "";
  const kind = current && current.type !== "OTHER" ? current.type : type;
  const crlf = !!current && (current.type === "REG_SZ" || current.type === "REG_EXPAND_SZ") && current.data.includes("\r\n");
  const parsed = parseReg(kind, edited ?? original ?? "", crlf);
  const nameError = !value && taken.includes(name.toLowerCase()) ? (name ? "This key already has a value of that name." : "This key already has a default value. Enter a name.") : undefined;
  const busy = save.isPending || remove.isPending;
  const title = value ? nameOf(value.name) : "New value";
  return (
    <PickedPanel label={title}>
      <h3 className="break-all font-semibold">{title}</h3>
      {full.error ? <ErrorState error={full.error} onRetry={() => full.refetch()} /> : value && !current ? <Skeleton lines={2} /> : original === null ? (
        <>
          <p className="max-h-40 overflow-y-auto break-all font-mono text-xs">{regText(current!)}</p>
          <p className="text-slate-600">This page cannot edit this value without changing how it is stored.</p>
        </>
      ) : (
        <form className="space-y-3" noValidate onSubmit={(e) => { e.preventDefault(); setTried(true); if ("value" in parsed && !nameError) save.mutate(parsed.value); }}>
          {!value && (
            <>
              <Field label="Name" hint="Empty for the key's default value." error={tried && nameError}>
                <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <Field label="Type">
                <select className={inputCls} value={type} onChange={(e) => setType(e.target.value as RegType)}>
                  {(Object.keys(REG_TYPE_LABEL) as RegType[]).map((t) => <option key={t} value={t}>{REG_TYPE_LABEL[t]}</option>)}
                </select>
              </Field>
            </>
          )}
          <Field label={value ? `Data, ${REG_TYPE_LABEL[kind]}` : "Data"} hint={REG_TYPE_HINT[kind]} error={tried && "error" in parsed && parsed.error}>
            <textarea className={`${inputCls} font-mono`} rows={kind === "REG_MULTI_SZ" || kind === "REG_BINARY" ? 6 : 2} value={edited ?? original} onChange={(e) => setEdited(e.target.value)} />
          </Field>
          {!deleting && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button type="submit" className="min-h-11 sm:min-h-0" disabled={busy || (!!value && edited === null)} title={value && edited === null ? "Change the data first" : undefined}>{save.isPending ? "Saving…" : "Save value"}</Button>
            </div>
          )}
        </form>
      )}
      {deleting ? (
        <ConfirmInline danger prompt={`Delete the value ${title}?`} summary="The RMM's audit log keeps the old data." confirmLabel="Delete value" onConfirm={() => remove.mutate()} onCancel={() => setDeleting(false)} />
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="button" variant="secondary" className="min-h-11 sm:min-h-0" disabled={busy} onClick={onCancel}>Cancel</Button>
          {value && <Button type="button" variant="danger" className="min-h-11 sm:min-h-0" disabled={busy} onClick={() => setDeleting(true)}>Delete value</Button>}
        </div>
      )}
      <ErrorMsg error={save.error ?? remove.error} />
    </PickedPanel>
  );
}
