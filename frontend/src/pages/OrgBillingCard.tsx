import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { OrgBilling, WorkTypeBilling, api } from "../api";
import { can, useMe } from "../auth";
import ConfirmInline from "../components/ConfirmInline";
import DataTable from "../components/DataTable";
import PercentInput from "../components/PercentInput";
import SaveStatus, { SaveState } from "../components/SaveStatus";
import { Skeleton } from "../components/States";
import { useToast } from "../components/Toast";
import { money, parseMoney, percent } from "../money";
import { Button, Card, Field, inputCls } from "../ui";
import { useReceivables } from "./billing/Receivables";
import StatementActions from "./billing/StatementActions";
import { useClientScope } from "../clientScope";

type Flag = "do_not_remind" | "late_fees_enabled" | "auto_send_billing_emails";
const rateText = (cents: number | undefined) => (cents === undefined ? "" : money(cents).replace("$", ""));

export default function OrgBillingCard({ orgName = "this client" }: { orgName?: string }) {
  const { orgId, apiPath } = useClientScope();
  const { data: me } = useMe();
  const canWrite = can(me, "billing:write");
  const qc = useQueryClient();
  const toast = useToast();
  const b = useQuery({ queryKey: ["org-billing", orgId], enabled: orgId !== null, queryFn: () => api<OrgBilling>(apiPath("billing")) });
  const wts = useQuery({ queryKey: ["wt-billing"], queryFn: () => api<WorkTypeBilling[]>("/billing/work-types") });
  const refresh = () => qc.invalidateQueries({ queryKey: ["org-billing", orgId] });
  const [editing, setEditing] = useState(false);
  const [askAutoSend, setAskAutoSend] = useState(false);
  const canSend = can(me, "billing:finalize");
  const [terms, setTerms] = useState("");
  const [taxBp, setTaxBp] = useState(0);
  const [productBp, setProductBp] = useState<number | null>(null);
  const termsDays = /^\d+$/.test(terms) && Number(terms) <= 365 ? Number(terms) : null;
  // Terms and tax: Edit, then Save or Cancel.
  const save = useMutation({
    mutationFn: () => api(apiPath("billing"), { method: "PATCH", json: { payment_terms_days: termsDays, tax_rate_bp: taxBp, product_tax_rate_bp: productBp } }),
    onSuccess: () => { setEditing(false); refresh(); },
  });
  // Tick boxes save on change; the toast names the change and offers Undo.
  const flag = useMutation({
    mutationFn: ({ field, value }: { field: Flag; value: boolean; message: string }) => api(apiPath("billing"), { method: "PATCH", json: { [field]: value } }),
    onSuccess: (_, v) => {
      refresh();
      toast({ message: v.message, undo: () => api(apiPath("billing"), { method: "PATCH", json: { [v.field]: !v.value } }).then(refresh, refresh) });
    },
  });
  const setRate = useMutation({
    mutationFn: ({ wt, text }: { wt: number; text: string; prev: string; name: string }) => {
      if (text.trim() === "") return api(apiPath("billing", "rates", wt), { method: "DELETE" });
      const c = parseMoney(text);
      if (c === null) throw new Error("Enter a valid rate");
      return api(apiPath("billing", "rates", wt), { method: "PUT", json: { rate_cents: c } });
    },
    onSuccess: (_, v) => {
      refresh();
      toast({ message: `${v.name} rate changed for ${orgName}`, undo: () => setRate.mutate({ wt: v.wt, text: v.prev, prev: v.text, name: v.name }) });
    },
  });
  const rec = useReceivables();
  const acct = rec.data?.rows.find((r) => r.organization_id === orgId);
  if (!b.data)
    return (
      <Card title="Billing">
        <Skeleton />
      </Card>
    );
  const overrides = new Map(b.data.rates.map((r) => [r.work_type_id, r.rate_cents]));
  const ms = [save, flag, setRate];
  const state: SaveState = ms.some((m) => m.isPending) ? "saving" : ms.some((m) => m.isError) ? "error" : ms.some((m) => m.isSuccess) ? "saved" : "idle";
  const tick = (field: Flag, value: boolean, on: string, off: string) => flag.mutate({ field, value, message: value ? on : off });
  return (
    <Card title="Billing" actions={<SaveStatus state={state} error={ms.find((m) => m.isError)?.error} />}>
      <p className="mb-3 text-sm">
        Account: <b>{money(acct?.total_open_cents ?? 0)}</b> outstanding
        {acct && acct.overdue_invoice_count > 0 && <span className="text-red-700"> ({acct.overdue_invoice_count} overdue, oldest {acct.oldest_days_past_due} days)</span>}
        {acct && acct.credit_cents > 0 && <span> · <b>{money(acct.credit_cents)}</b> unapplied credit</span>}
      </p>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-sm">
        {orgId !== null && <StatementActions orgId={orgId} />}
        <label className="flex items-center gap-1">
          <input type="checkbox" disabled={!canWrite} checked={b.data.do_not_remind} onChange={(e) => tick("do_not_remind", e.target.checked, `Payment reminders stopped for ${orgName}`, `Payment reminders turned back on for ${orgName}`)} />
          Do not send payment reminders to this client
        </label>
        <label className="flex items-center gap-1">
          <input type="checkbox" disabled={!canWrite} checked={b.data.late_fees_enabled} onChange={(e) => tick("late_fees_enabled", e.target.checked, `Late fees turned on for ${orgName}`, `Late fees turned off for ${orgName}`)} />
          Charge late fees to this client (when approved on Billing → Late fees)
        </label>
        <label className="flex items-center gap-1">
          <input type="checkbox" disabled={!canWrite || (!canSend && !b.data.auto_send_billing_emails)} checked={b.data.auto_send_billing_emails} onChange={(e) => (e.target.checked ? setAskAutoSend(true) : tick("auto_send_billing_emails", false, "", `Automatic billing emails turned off for ${orgName}`))} />
          Send billing emails to this client automatically
        </label>
      </div>
      {askAutoSend && (
        <div className="mb-3">
          <ConfirmInline
            prompt={`Send invoice emails, reminders and statements to ${orgName} without approving each one?`}
            summary="Covers emails prepared from now on, after the wait set in Settings → Billing. It only works while automatic sending is on there."
            confirmLabel="Turn on"
            onConfirm={() => { setAskAutoSend(false); tick("auto_send_billing_emails", true, `Automatic billing emails turned on for ${orgName}`, ""); }}
            onCancel={() => setAskAutoSend(false)}
          />
        </div>
      )}
      {editing ? (
        <form className="flex flex-wrap items-end gap-4" onSubmit={(e) => { e.preventDefault(); if (termsDays !== null) save.mutate(); }}>
          <Field label="Payment terms (days)" error={termsDays === null ? "Enter 0 to 365" : undefined}>
            <input className={inputCls + " w-28 text-right tabular-nums"} inputMode="numeric" value={terms} onChange={(e) => setTerms(e.target.value)} />
          </Field>
          <PercentInput label="Sales tax rate" value={taxBp} onChange={setTaxBp} />
          <label className="flex min-h-9 items-center gap-1.5 text-sm">
            <input type="checkbox" checked={productBp !== null} onChange={(e) => setProductBp(e.target.checked ? taxBp : null)} />
            Different rate for products
          </label>
          {productBp !== null && <PercentInput label="Product tax rate" value={productBp} onChange={setProductBp} />}
          <Button type="submit" disabled={save.isPending || termsDays === null}>Save</Button>
          <Button type="button" variant="secondary" onClick={() => setEditing(false)}>Cancel</Button>
        </form>
      ) : (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span>Payment terms: <b>{b.data.payment_terms_days} days</b></span>
          <span>Sales tax rate: <b>{percent(b.data.tax_rate_bp)}</b></span>
          {b.data.product_tax_rate_bp != null && <span>Products and expenses: <b>{percent(b.data.product_tax_rate_bp)}</b></span>}
          {canWrite && <Button variant="secondary" onClick={() => { setTerms(String(b.data!.payment_terms_days)); setTaxBp(b.data!.tax_rate_bp); setProductBp(b.data!.product_tax_rate_bp ?? null); setEditing(true); }}>Edit</Button>}
        </p>
      )}
      <p className="mb-2 mt-4 text-sm font-medium">Hourly rate overrides (blank = use the default rate)</p>
      <DataTable
        caption="Hourly rate overrides"
        loading={wts.isLoading}
        rows={wts.data?.filter((w) => !w.archived_at) ?? []}
        rowKey={(w) => w.id}
        empty="No work types yet."
        columns={[
          { key: "name", header: "Work type", cell: (w) => w.name },
          { key: "default", header: "Default ($ / h)", numeric: true, cell: (w) => (w.rate_cents === null ? "Not set" : money(w.rate_cents)) },
          {
            key: "override",
            header: "Override ($ / h)",
            numeric: true,
            cell: (w) => {
              const cur = rateText(overrides.get(w.id));
              return (
                <input
                  key={`${w.id}-${cur}`}
                  aria-label={`${w.name} override`}
                  className={inputCls + " w-28 text-right tabular-nums"}
                  inputMode="decimal"
                  disabled={!canWrite}
                  placeholder={w.rate_cents === null ? "" : rateText(w.rate_cents)}
                  defaultValue={cur}
                  onBlur={(e) => { if (e.target.value !== cur) setRate.mutate({ wt: w.id, text: e.target.value, prev: cur, name: w.name }); }}
                />
              );
            },
          },
        ]}
      />
    </Card>
  );
}
