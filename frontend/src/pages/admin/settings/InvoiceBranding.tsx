import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AppSettings, InvoiceNumbering, api } from "../../../api";
import ConfirmInline from "../../../components/ConfirmInline";
import FilePicker from "../../../components/FilePicker";
import SaveStatus from "../../../components/SaveStatus";
import { Button, Card, ErrorMsg, Field, inputCls } from "../../../ui";
import { saveState } from "./TemplateField";

const LOGO_MAX = 2 * 1024 * 1024;

/** What the next number looks like. The server checks the format, and saves it in upper case. */
export function exampleNumber(format: string, n: number, year = new Date().getFullYear()) {
  return format.toUpperCase().replace(/\{(YYYY|YY|N{1,8})\}/g, (_, t: string) => (t.startsWith("N") ? String(n).padStart(t.length, "0") : String(year).slice(-t.length)));
}

export function InvoiceNumberCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["invoice-numbering"], queryFn: () => api<InvoiceNumbering>("/settings/invoice-numbering") });
  const [format, setFormat] = useState<string | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const save = useMutation({
    mutationFn: () => api<InvoiceNumbering>("/settings/invoice-numbering", { method: "PUT", json: { format: format ?? q.data!.format, ...(next !== null ? { next_number: Number(next) } : {}) } }),
    onSuccess: (r) => { setFormat(null); setNext(null); qc.setQueryData(["invoice-numbering"], r); },
  });
  if (!q.data) return q.error ? <Card title="Invoice numbers"><ErrorMsg error={q.error} /></Card> : null;
  const f = format ?? q.data.format;
  const bad = next !== null && !/^[1-9]\d{0,7}$/.test(next);
  const n = next !== null && !bad ? Number(next) : q.data.next_number;
  return (
    <Card title="Invoice numbers">
      <form className="space-y-3 text-sm" aria-label="Invoice numbers" onSubmit={(e) => { e.preventDefault(); if (n > q.data.next_number) setAsking(true); else save.mutate(); }}>
        <p className="text-slate-600">Use <code>{"{NNNN}"}</code> for the number and <code>{"{YYYY}"}</code> or <code>{"{YY}"}</code> for the year. With a year, counting restarts each January. Include a letter, so a check number cannot look like an invoice. Existing invoices keep their numbers.</p>
        <div className="flex flex-wrap items-start gap-3">
          <div className="w-64"><Field label="Format"><input className={inputCls} maxLength={40} required value={f} onChange={(e) => { save.reset(); setAsking(false); setFormat(e.target.value); }} /></Field></div>
          <div className="w-40"><Field label="Next number" error={bad ? "Enter a whole number" : undefined}><input className={`${inputCls} text-right tabular-nums`} inputMode="numeric" value={next ?? String(q.data.next_number)} onChange={(e) => { save.reset(); setAsking(false); setNext(e.target.value); }} /></Field></div>
        </div>
        <p>Next invoice: <b>{format === null && next === null ? q.data.example : exampleNumber(f, n)}</b></p>
        <ErrorMsg error={save.error} />
        {asking && <ConfirmInline prompt={`Skip ahead to ${exampleNumber(f, n)}?`} summary="The next number can never be lowered again." confirmLabel="Skip ahead" onConfirm={() => { setAsking(false); save.mutate(); }} onCancel={() => setAsking(false)} />}
        <div className="flex items-center gap-3">
          <Button type="submit" aria-label="Save invoice numbers" disabled={(format === null && next === null) || bad || save.isPending}>Save</Button>
          <SaveStatus state={saveState(save)} error={save.error} />
        </div>
      </form>
    </Card>
  );
}

export function LogoCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings>("/settings") });
  const [removing, setRemoving] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["lookup", "settings"] });
  const upload = useMutation({ mutationFn: (file: File) => api("/settings/logo", { method: "PUT", body: file, headers: { "Content-Type": file.type } }), onSuccess: refresh });
  const remove = useMutation({ mutationFn: () => api("/settings/logo", { method: "DELETE" }), onSuccess: refresh, onSettled: () => setRemoving(false) });
  if (!q.data) return null;
  const id = q.data.logo_id;
  return (
    <Card title="Logo">
      <div className="space-y-3 text-sm">
        <p className="text-slate-600">Printed at the top of new invoices and of credit memos. Invoices already finalized do not change. PNG or JPEG, up to 2 MB.</p>
        {id && <img alt="Current logo" className="max-h-24 max-w-full rounded border border-slate-200 bg-white p-2" src={`/api/v1/settings/logo?v=${id}`} />}
        <FilePicker accept="image/png,image/jpeg" maxBytes={LOGO_MAX} value={null} onChange={(file) => { if (file) upload.mutate(file); }} label={id ? "Replace logo" : "Add logo"} />
        {upload.isPending && <p role="status">Uploading…</p>}
        <ErrorMsg error={upload.error ?? remove.error} />
        {id && (removing ? (
          <ConfirmInline danger prompt="Remove the logo from new invoices?" summary="Finalized invoices keep the logo they were issued with." confirmLabel="Remove logo" onConfirm={() => remove.mutate()} onCancel={() => setRemoving(false)} />
        ) : (
          <Button type="button" variant="danger" onClick={() => setRemoving(true)}>Remove</Button>
        ))}
      </div>
    </Card>
  );
}
