import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ReactNode, useState } from "react";
import { useSearchParams } from "react-router-dom";
import useBusinessToday from "../../useBusinessToday";
import { Invoice, METHODS, Organization, Page, Payment, PaymentDetail, PaymentMethod, api } from "../../api";
import { can, useMe } from "../../auth";
import ConfirmInline from "../../components/ConfirmInline";
import DataTable, { Column } from "../../components/DataTable";
import Money from "../../components/Money";
import MoneyInput from "../../components/MoneyInput";
import PageHeader from "../../components/PageHeader";
import Panel from "../../components/Panel";
import { ErrorState } from "../../components/States";
import StatusBadge from "../../components/StatusBadge";
import { useToast } from "../../components/Toast";
import { fmtDate } from "../../format";
import { money, parseMoney } from "../../money";
import { Button, ErrorMsg, Field, inputCls } from "../../ui";
import BankImport from "./BankImport";
import { methodLabel } from "./paymentMethods";

const MethodSelect = ({ value, onChange }: { value: PaymentMethod; onChange: (m: PaymentMethod) => void }) => (
  <select className={inputCls} value={value} onChange={(e) => onChange(e.target.value as PaymentMethod)}>
    {METHODS.map((m) => <option key={m} value={m}>{methodLabel(m)}</option>)}
  </select>
);

export default function Payments() {
  const { data: me } = useMe();
  const [params] = useSearchParams();
  const canWrite = can(me, "payment:write");
  const [open, setOpen] = useState(params.has("new") || params.has("org") || params.has("invoice"));
  const [importing, setImporting] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const list = useQuery({ queryKey: ["payments"], queryFn: () => api<Page<Payment>>("/payments?limit=100") });
  const grey = (p: Payment, node: ReactNode) => (p.status === "void" ? <span className="text-slate-500">{node}</span> : node);
  const columns: Column<Payment>[] = [
    { key: "received", header: "Received", cell: (p) => grey(p, fmtDate(p.received_on, "UTC")) },
    { key: "client", header: "Client", cell: (p) => grey(p, p.organization_name) },
    { key: "method", header: "Method", cell: (p) => grey(p, methodLabel(p.method)) },
    { key: "reference", header: "Reference", cell: (p) => grey(p, p.reference ?? "") },
    { key: "amount", header: "Amount", numeric: true, cell: (p) => <Money cents={p.amount_cents} /> },
    { key: "unapplied", header: "Unapplied", numeric: true, cell: (p) => <Money cents={p.unapplied_cents} /> },
    { key: "status", header: "Status", cell: (p) => p.status === "void" && <StatusBadge tone="neutral">Void</StatusBadge> },
    { key: "details", header: "Details", cell: (p) => <button type="button" className="font-medium text-blue-700 hover:underline" aria-label={`Details of ${money(p.amount_cents)} payment from ${p.organization_name}`} onClick={() => setSelected(p.id)}>Details</button> },
  ];
  const current = list.data?.items.find((p) => p.id === selected);
  return (
    <div>
      <PageHeader
        title="Payments"
        subtitle="Record money received. Split one payment across several invoices, or leave part of it as credit to apply later. Payments are never edited: if one was entered wrong, void it (with a reason) and record it again."
        actions={canWrite && !open && !importing && <><Button variant="secondary" onClick={() => setImporting(true)}>Import from bank</Button><Button onClick={() => setOpen(true)}>Record payment</Button></>}
      />
      <div className="space-y-4">
        {canWrite && open && <RecordPayment initialOrg={params.get("org") ?? ""} initialInvoice={params.get("invoice") ?? ""} onClose={() => setOpen(false)} />}
        {canWrite && importing && <BankImport onClose={() => setImporting(false)} />}
        {current && <PaymentPanel p={current} onClose={() => setSelected(null)} />}
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
        {!list.error && <DataTable caption="Payments" columns={columns} rows={list.data?.items ?? []} loading={list.isLoading} rowKey={(p) => p.id} empty="No payments recorded." />}
      </div>
    </div>
  );
}

function RecordPayment({ initialOrg, initialInvoice, onClose }: { initialOrg: string; initialInvoice: string; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const orgs = useQuery({ queryKey: ["orgs", "", false], queryFn: () => api<Page<Organization>>("/organizations?limit=200&include_archived=false&q=") });
  const [orgId, setOrgId] = useState(initialOrg);
  const [amount, setAmount] = useState("");
  const [alloc, setAlloc] = useState<Record<number, string>>({});
  // Blank = the business date (the server's today); shown prefilled, sent only when changed.
  const today = useBusinessToday();
  const [f, setF] = useState({ received_on: "", method: "check" as PaymentMethod, reference: "", notes: "" });
  const open = useQuery({
    queryKey: ["open-invoices", orgId],
    enabled: !!orgId,
    queryFn: () => api<Page<Invoice>>(`/invoices?organization_id=${orgId}&payment_status=open&limit=200`),
  });
  const invoices = [...(open.data?.items ?? [])].sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""));
  const cents = parseMoney(amount);
  const applied = invoices.reduce((s, i) => s + (parseMoney(alloc[i.id] ?? "") ?? 0), 0);
  const remaining = (cents ?? 0) - applied;
  const autoApply = () => {
    let left = cents ?? 0;
    const next: Record<number, string> = {};
    for (const i of invoices) {
      const take = Math.min(left, i.balance_cents ?? 0);
      if (take > 0) next[i.id] = (take / 100).toFixed(2);
      left -= take;
    }
    setAlloc(next);
  };
  const save = useMutation({
    mutationFn: () => {
      if (!orgId || !cents || cents <= 0) throw new Error("Choose a client and enter the amount received");
      if (remaining < 0) throw new Error("You applied more than the payment amount");
      const applications = invoices.flatMap((i) => {
        const c = parseMoney(alloc[i.id] ?? "");
        return c && c > 0 ? [{ invoice_id: i.id, amount_cents: c }] : [];
      });
      return api("/payments", { method: "POST", json: { organization_id: Number(orgId), amount_cents: cents, received_on: f.received_on || null, method: f.method, reference: f.reference || null, notes: f.notes || null, applications } });
    },
    onSuccess: () => {
      const who = orgs.data?.items.find((o) => String(o.id) === orgId)?.name;
      toast({ message: `Recorded ${money(cents ?? 0)} payment${who ? ` from ${who}` : ""}.` });
      qc.invalidateQueries();
      onClose();
    },
  });
  // preselect the invoice we came from, once, when its list has loaded
  const [seeded, setSeeded] = useState(false);
  const seedInvoice = initialInvoice ? invoices.find((i) => String(i.id) === initialInvoice) : undefined;
  if (!seeded && seedInvoice) {
    const balance = ((seedInvoice.balance_cents ?? 0) / 100).toFixed(2);
    setSeeded(true);
    setAmount(balance);
    setAlloc({ [seedInvoice.id]: balance });
  }
  return (
    <Panel title="Record payment" onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Client"><select className={inputCls} required value={orgId} onChange={(e) => { setOrgId(e.target.value); setAlloc({}); }}><option value="">Select…</option>{orgs.data?.items.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>
          <MoneyInput label="Amount received" value={amount} onChange={setAmount} />
          <Field label="Date received"><input className={inputCls} type="date" required value={f.received_on || today} onChange={(e) => setF({ ...f, received_on: e.target.value })} /></Field>
          <Field label="Method"><MethodSelect value={f.method} onChange={(method) => setF({ ...f, method })} /></Field>
          <Field label="Reference (check #, ACH id)"><input className={inputCls} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
        </div>
        {orgId && (
          <div>
            <div className="mb-1 flex items-center gap-3"><b className="text-sm">Apply to invoices</b><Button type="button" variant="secondary" onClick={autoApply}>Auto-apply, oldest first</Button></div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-slate-500"><tr><th>Invoice</th><th>Due</th><th className="text-right">Balance</th><th className="w-32">Apply ($)</th></tr></thead>
                <tbody>
                  {invoices.map((i) => (
                    <tr key={i.id} className="border-t border-slate-100">
                      <td className="py-1">{i.number}</td>
                      <td className={i.is_overdue ? "text-red-700" : ""}>{fmtDate(i.due_date, "UTC")}{i.is_overdue ? ` (${i.days_past_due}d late)` : ""}</td>
                      <td><Money cents={i.balance_cents ?? 0} /></td>
                      <td><input aria-label={`Apply to ${i.number}`} className={`${inputCls} text-right tabular-nums`} value={alloc[i.id] ?? ""} onChange={(e) => setAlloc({ ...alloc, [i.id]: e.target.value })} /></td>
                    </tr>
                  ))}
                  {invoices.length === 0 && <tr><td colSpan={4} className="text-slate-500">No open invoices for this client. The payment will be kept as credit.</td></tr>}
                </tbody>
              </table>
            </div>
            {cents !== null && cents > 0 && <p className={`mt-1 text-sm ${remaining < 0 ? "text-red-700" : "text-slate-600"}`}>{remaining < 0 ? `Over-applied by ${money(-remaining)}` : remaining > 0 ? `${money(remaining)} will be kept as credit on the client's account.` : "Fully applied."}</p>}
          </div>
        )}
        <Field label="Notes"><input className={inputCls} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        <ErrorMsg error={save.error} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="submit" disabled={save.isPending}>Record payment</Button>
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Panel>
  );
}

type Confirm = { kind: "void" } | { kind: "refund"; id: number; amount: number };

function PaymentPanel({ p, onClose }: { p: Payment; onClose: () => void }) {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const detail = useQuery({ queryKey: ["payment", p.id], queryFn: () => api<PaymentDetail>(`/payments/${p.id}`) });
  const [target, setTarget] = useState({ invoice_id: "", amount: "" });
  const open = useQuery({ queryKey: ["open-invoices", String(p.organization_id)], enabled: p.unapplied_cents > 0, queryFn: () => api<Page<Invoice>>(`/invoices?organization_id=${p.organization_id}&payment_status=open&limit=200`) });
  const refresh = () => qc.invalidateQueries();
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [reason, setReason] = useState("");
  const done = (message: string) => { setConfirm(null); setReason(""); toast({ message }); refresh(); };
  const [refundForm, setRefundForm] = useState({ amount: "", method: "check" as PaymentMethod, reference: "", reason: "", from: "" });
  const refund = useMutation({
    mutationFn: () => {
      const c = parseMoney(refundForm.amount);
      if (!c) throw new Error("Enter the amount refunded");
      return api(`/payments/${p.id}/refunds`, { method: "POST", json: { amount_cents: c, method: refundForm.method, reference: refundForm.reference || null, reason: refundForm.reason, application_id: from?.id ?? null } });
    },
    onSuccess: () => { setRefundForm({ amount: "", method: "check", reference: "", reason: "", from: "" }); toast({ message: "Refund recorded." }); refresh(); },
  });
  const voidRefund = useMutation({ mutationFn: (v: { id: number; reason: string }) => api(`/refunds/${v.id}/void`, { method: "POST", json: { reason: v.reason } }), onSuccess: () => done("Refund voided.") });
  const voidIt = useMutation({ mutationFn: (why: string) => api(`/payments/${p.id}/void`, { method: "POST", json: { reason: why } }), onSuccess: () => done("Payment voided.") });
  const apply = useMutation({
    mutationFn: () => { const c = parseMoney(target.amount); if (!c) throw new Error("Enter an amount"); return api(`/payments/${p.id}/apply`, { method: "POST", json: { invoice_id: Number(target.invoice_id), amount_cents: c } }); },
    onSuccess: () => { setTarget({ invoice_id: "", amount: "" }); toast({ message: "Credit applied." }); refresh(); },
  });
  const finalize = can(me, "billing:finalize");
  const from = detail.data?.applications.find((a) => String(a.id) === refundForm.from && !a.voided_at);
  const what = `${money(p.amount_cents)} payment from ${p.organization_name} (${fmtDate(p.received_on, "UTC")})`;
  return (
    <Panel title={`Payment from ${p.organization_name}`} onClose={onClose}>
      <div className="space-y-2 text-sm">
        <p>{what}{p.reference ? `, ${methodLabel(p.method)} ${p.reference}` : `, ${methodLabel(p.method)}`} {p.status === "void" && <StatusBadge tone="neutral">Void</StatusBadge>}</p>
        {p.status === "void" && <p>Voided: {p.void_reason}</p>}
        {detail.data?.applications.map((a) => <div key={a.id} className={a.voided_at ? "text-slate-500 line-through" : ""}>{money(a.amount_cents)} applied to invoice #{a.invoice_id}{a.voided_at ? ` (undone: ${a.void_reason})` : ""}{!a.voided_at && p.status === "active" && finalize && <button type="button" className="ml-2 text-blue-700 hover:underline" aria-label={`Refund the ${money(a.amount_cents)} applied to invoice #${a.invoice_id}`} onClick={() => setRefundForm({ ...refundForm, from: String(a.id), amount: (a.amount_cents / 100).toFixed(2) })}>Refund</button>}</div>)}
        {p.notes && <div>Notes: {p.notes}</div>}
        {p.status === "active" && can(me, "payment:write") && p.unapplied_cents > 0 && (
          <div className="flex flex-wrap items-end gap-2">
            <Field label={`Apply credit (${money(p.unapplied_cents)} available)`}>
              <select className={inputCls} value={target.invoice_id} onChange={(e) => { const i = open.data?.items.find((x) => String(x.id) === e.target.value); setTarget({ invoice_id: e.target.value, amount: i ? (Math.min(i.balance_cents ?? 0, p.unapplied_cents) / 100).toFixed(2) : "" }); }}>
                <option value="">Choose an invoice…</option>{open.data?.items.map((i) => <option key={i.id} value={i.id}>{i.number} (owes {money(i.balance_cents ?? 0)})</option>)}
              </select>
            </Field>
            <MoneyInput label="Amount" value={target.amount} onChange={(v) => setTarget({ ...target, amount: v })} />
            <Button disabled={!target.invoice_id} onClick={() => apply.mutate()}>Apply</Button>
          </div>
        )}
        {detail.data?.refunds.map((r) => (
          <div key={r.id} className={r.voided_at ? "text-slate-500 line-through" : ""}>
            Refunded {money(r.amount_cents)} on {fmtDate(r.refunded_on, "UTC")} ({methodLabel(r.method)}{r.reference ? ` ${r.reference}` : ""}): {r.reason}{r.voided_at ? ` (voided: ${r.void_reason})` : ""}
            {!r.voided_at && finalize && <button type="button" className="ml-2 text-red-700 hover:underline" onClick={() => { setReason(""); setConfirm({ kind: "refund", id: r.id, amount: r.amount_cents }); }}>Void refund</button>}
          </div>
        ))}
        {p.status === "active" && finalize && (p.unapplied_cents > 0 || from) && (
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); refund.mutate(); }}>
            <MoneyInput label={`Refund (up to ${money(from ? from.amount_cents : p.unapplied_cents)})`} value={refundForm.amount} onChange={(v) => setRefundForm({ ...refundForm, amount: v })} />
            <Field label="Method"><MethodSelect value={refundForm.method} onChange={(method) => setRefundForm({ ...refundForm, method })} /></Field>
            <Field label="Reference"><input className={inputCls} value={refundForm.reference} onChange={(e) => setRefundForm({ ...refundForm, reference: e.target.value })} /></Field>
            <Field label="Reason"><input className={inputCls} required value={refundForm.reason} onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })} /></Field>
            <Button type="submit" variant="secondary" disabled={refund.isPending}>Record refund</Button>
            {from && <Button type="button" variant="secondary" onClick={() => setRefundForm({ ...refundForm, from: "", amount: "" })}>Cancel</Button>}
            {from && <p className="basis-full text-slate-600">Invoice #{from.invoice_id} will owe the refunded amount again. If the client should not owe it, issue a credit memo too.</p>}
          </form>
        )}
        <ErrorMsg error={apply.error ?? voidIt.error ?? refund.error ?? voidRefund.error} />
        {confirm?.kind === "void" && (
          <ConfirmInline
            danger
            prompt={`Void the ${what}?`}
            summary={p.applied_cents > 0 ? `${money(p.applied_cents)} applied to invoices becomes unapplied and those invoices owe it again.` : "It is not applied to any invoice."}
            reason={{ label: "Reason (e.g. check bounced)", value: reason, onChange: setReason, required: true }}
            confirmLabel="Void payment"
            onConfirm={() => voidIt.mutate(reason.trim())}
            onCancel={() => setConfirm(null)}
          />
        )}
        {confirm?.kind === "refund" && (
          <ConfirmInline
            danger
            prompt={`Void the ${money(confirm.amount)} refund on the ${what}?`}
            summary={`${money(confirm.amount)} becomes unapplied credit on this payment again.`}
            reason={{ label: "Reason for voiding the refund", value: reason, onChange: setReason, required: true }}
            confirmLabel="Void refund"
            onConfirm={() => voidRefund.mutate({ id: confirm.id, reason: reason.trim() })}
            onCancel={() => setConfirm(null)}
          />
        )}
        {p.status === "active" && finalize && !confirm && <Button variant="danger" onClick={() => { setReason(""); setConfirm({ kind: "void" }); }}>Void payment</Button>}
        <p className="text-xs text-slate-500">Recorded {fmtDate(p.created_at)}</p>
      </div>
    </Panel>
  );
}
