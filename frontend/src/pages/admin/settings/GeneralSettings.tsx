import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ReactNode, useState } from "react";
import { AppSettings, api } from "../../../api";
import BusinessHoursFields, { hoursError } from "../../../components/BusinessHoursFields";
import PercentInput from "../../../components/PercentInput";
import SaveStatus from "../../../components/SaveStatus";
import { Button, Card, ErrorMsg, Field, inputCls } from "../../../ui";
import { InvoiceNumberCard, LogoCard } from "./InvoiceBranding";

export default function GeneralSettings() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight">General</h1>
      <BusinessHoursCard />
      <ServiceLevelsCard />
      <BillingCard />
      <InvoicingCard />
      <LogoCard />
      <InvoiceNumberCard />
    </div>
  );
}

/** One settings card: one Save, disabled until something changed, with SaveStatus beside it. Sends only the changed keys. */
function SettingsCard({ title, note, valid = true, problem, children }: { title: string; note?: string; valid?: boolean; problem?: (v: AppSettings) => string | null; children: (v: AppSettings, upd: (patch: Partial<AppSettings>) => void) => ReactNode }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings>("/settings") });
  const [edit, setEdit] = useState<Partial<AppSettings>>({});
  const save = useMutation({
    mutationFn: () => api("/settings", { method: "PATCH", json: edit }),
    onSuccess: () => {
      setEdit({});
      qc.invalidateQueries();
    },
  });
  if (!q.data) return null;
  const values = { ...q.data, ...edit };
  const wrong = problem?.(values) ?? null;
  const state = save.isPending ? "saving" : save.isError ? "error" : save.isSuccess && Object.keys(edit).length === 0 ? "saved" : "idle";
  return (
    <Card title={title}>
      {children(values, (patch) => { save.reset(); setEdit((e) => ({ ...e, ...patch })); })}
      {wrong && <p className="mt-2 text-sm text-red-700">{wrong}</p>}
      {note && <p className="mt-2 text-xs text-slate-500">{note}</p>}
      <div className="mt-3 flex items-center gap-3">
        <Button aria-label={`Save ${title.toLowerCase()}`} disabled={Object.keys(edit).length === 0 || !valid || !!wrong || save.isPending} onClick={() => save.mutate()}>Save</Button>
        <SaveStatus state={state} error={save.error} />
      </div>
    </Card>
  );
}

function BusinessHoursCard() {
  return (
    <SettingsCard title="Business hours" problem={hoursError} note="Changes apply to new tickets and future SLA calculations; existing due dates are recomputed only when a ticket's priority or pause state changes. Holidays work the same way. A client can have its own hours on its Settings tab.">
      {(s, upd) => <BusinessHoursFields value={s} onChange={upd} />}
    </SettingsCard>
  );
}

function ServiceLevelsCard() {
  // Stored as a whole percent (0-100); PercentInput speaks basis points.
  const [over, setOver] = useState(false);
  return (
    <SettingsCard title="Service levels" valid={!over}>
      {(s, upd) => (
        <PercentInput
          label="'At risk' when this share of SLA time is left"
          value={s.sla_at_risk_percent * 100}
          error={over ? "Enter 0 to 100" : undefined}
          onChange={(bp) => { setOver(bp > 10000); upd({ sla_at_risk_percent: Math.round(bp / 100) }); }}
        />
      )}
    </SettingsCard>
  );
}

function BillingCard() {
  return (
    <SettingsCard title="Billing">
      {(s, upd) => (
        <Field label="Billing increment">
          <div className="relative w-28">
            <input className={`${inputCls} pr-10 text-right tabular-nums`} type="number" min={1} value={s.billing_increment_minutes || ""} onChange={(e) => upd({ billing_increment_minutes: Number(e.target.value) })} />
            <span aria-hidden className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-sm text-slate-500">min</span>
          </div>
        </Field>
      )}
    </SettingsCard>
  );
}

function InvoicingCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings>("/settings") });
  const [edit, setEdit] = useState<Partial<AppSettings>>({});
  const save = useMutation({
    mutationFn: () => api("/settings", { method: "PATCH", json: edit }),
    onSuccess: () => { setEdit({}); qc.invalidateQueries(); },
  });
  if (!q.data) return null;
  const v = { ...q.data, ...edit };
  return (
    <Card title="Invoicing: your company details">
      <p className="mb-2 text-sm text-slate-600">Printed on every invoice PDF. They are copied onto each invoice when it is finalized, so later changes never alter old invoices. Finalizing is blocked until a company name is set.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Company name"><input className={inputCls} value={v.company_name ?? ""} onChange={(e) => setEdit({ ...edit, company_name: e.target.value })} /></Field>
        <Field label="Company address"><textarea className={inputCls} rows={2} value={v.company_address ?? ""} onChange={(e) => setEdit({ ...edit, company_address: e.target.value })} /></Field>
        <Field label="Support email"><input className={inputCls} type="email" value={v.support_email ?? ""} onChange={(e) => setEdit({ ...edit, support_email: e.target.value })} /></Field>
        <Field label="Support phone"><input className={inputCls} type="tel" value={v.support_phone ?? ""} onChange={(e) => setEdit({ ...edit, support_phone: e.target.value })} /></Field>
        <div className="sm:col-span-2"><Field label="Invoice footer (payment instructions, thank-you...)"><textarea className={inputCls} rows={2} value={v.invoice_footer ?? ""} onChange={(e) => setEdit({ ...edit, invoice_footer: e.target.value })} /></Field></div>
      </div>
      <ErrorMsg error={save.error} />
      {Object.keys(edit).length > 0 && <div className="mt-2"><Button onClick={() => save.mutate()}>Save</Button></div>}
    </Card>
  );
}
