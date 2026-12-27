import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ReactNode, useState } from "react";
import { CreditMemo, CreditMemoDetail, Invoice, InvoiceDetail, Organization, Page, api } from "../../api";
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
import { money, parseMoney, percent } from "../../money";
import { Button, ErrorMsg, Field, inputCls } from "../../ui";
import TaxChoice, { InvoiceTaxChoice, NO_TAX, useTaxRates } from "./TaxChoice";

const blankLine = { description: "", quantity: "1", price: "", ...NO_TAX, tax_rate_bp: null as number | null };

export default function CreditMemos() {
  const { data: me } = useMe();
  const canIssue = can(me, "billing:finalize");
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const list = useQuery({ queryKey: ["credit-memos"], queryFn: () => api<Page<CreditMemo>>("/credit-memos?limit=100") });
  const grey = (m: CreditMemo, node: ReactNode) => (m.status === "void" ? <span className="text-slate-500">{node}</span> : node);
  const columns: Column<CreditMemo>[] = [
    { key: "number", header: "Number", cell: (m) => grey(m, <b>{m.number}</b>) },
    { key: "date", header: "Date", cell: (m) => grey(m, fmtDate(m.memo_date, "UTC")) },
    { key: "client", header: "Client", cell: (m) => grey(m, m.organization_name) },
    { key: "reason", header: "Reason", cell: (m) => grey(m, m.reason) },
    { key: "total", header: "Total", numeric: true, cell: (m) => <Money cents={m.total_cents} /> },
    { key: "unapplied", header: "Unapplied", numeric: true, cell: (m) => <Money cents={m.unapplied_cents} /> },
    { key: "status", header: "Status", cell: (m) => m.status === "void" && <StatusBadge tone="neutral">Void</StatusBadge> },
    { key: "details", header: "Details", cell: (m) => <button type="button" className="font-medium text-blue-700 hover:underline" aria-label={`Details of ${m.number}`} onClick={() => setSelected(m.id)}>Details</button> },
  ];
  const current = list.data?.items.find((m) => m.id === selected);
  return (
    <div>
      <PageHeader
        title="Credit memos"
        subtitle="A credit memo is a numbered, permanent credit to a client, used to correct an invoice after it was finalized. Apply it to open invoices; whatever is not applied stays as credit on the client's account. Memos are never edited: void one (with a reason) and issue a new one."
        actions={canIssue && !open && <Button onClick={() => setOpen(true)}>Issue credit memo</Button>}
      />
      <div className="space-y-4">
        {canIssue && open && <IssueMemo onClose={() => setOpen(false)} />}
        {current && <MemoPanel m={current} onClose={() => setSelected(null)} />}
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
        {!list.error && <DataTable caption="Credit memos" columns={columns} rows={list.data?.items ?? []} loading={list.isLoading} rowKey={(m) => m.id} empty="No credit memos." />}
      </div>
    </div>
  );
}

function IssueMemo({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const orgs = useQuery({ queryKey: ["orgs", "", false], queryFn: () => api<Page<Organization>>("/organizations?limit=200&include_archived=false&q=") });
  const [orgId, setOrgId] = useState("");
  const [reason, setReason] = useState("");
  const [lines, setLines] = useState([{ ...blankLine }]);
  const [invoiceId, setInvoiceId] = useState("");
  const [confirming, setConfirming] = useState(false);
  const open = useQuery({
    queryKey: ["open-invoices", orgId],
    enabled: !!orgId,
    queryFn: () => api<Page<Invoice>>(`/invoices?organization_id=${orgId}&payment_status=open&limit=200`),
  });
  // The tax rate is only quoted to the user; the server works out the tax and returns the total.
  const rates = useTaxRates(orgId ? Number(orgId) : null);
  // A credit for one invoice uses the rates that invoice charged, not the client's rates of today.
  const corrected = useQuery({ queryKey: ["invoice", Number(invoiceId)], enabled: !!invoiceId, queryFn: () => api<InvoiceDetail>(`/invoices/${invoiceId}`) });
  const invoiceRates = invoiceId && corrected.data ? [...new Set(corrected.data.lines.map((l) => l.tax_rate_bp).filter((bp) => bp > 0))].sort((a, b) => a - b) : null;
  const setLine = (i: number, patch: Partial<typeof blankLine>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const entered = lines.reduce((s, l) => s + Math.round((parseMoney(l.price) ?? 0) * (Number(l.quantity) || 0)), 0);
  const productBp = rates?.product_tax_rate_bp ?? null;
  const bp = productBp === null || productBp === rates?.tax_rate_bp ? rates?.tax_rate_bp : undefined; // undefined = no single rate to quote
  const creditNote = invoiceId
    ? invoiceRates?.length === 0
      ? `Credit ${money(entered)}. The invoice it corrects charged no tax, so no tax applies`
      : `Credit ${money(entered)} plus tax at the invoice's rate${invoiceRates?.length === 1 ? ` (${percent(invoiceRates[0])})` : ""} where lines are taxable`
    : bp === 0
    ? `Credit ${money(entered)}. This client's tax rate is 0%, so no tax applies`
    : `Credit ${money(entered)} plus tax at the client's rate${bp ? ` (${percent(bp)})` : ""} where lines are taxable`;
  const who = orgs.data?.items.find((o) => String(o.id) === orgId)?.name ?? "the client";
  const lineTax = (l: typeof blankLine) => {
    if (!invoiceId) return { taxable: l.taxable, tax_as: l.tax_as };
    const taxable = l.taxable && !!invoiceRates?.length;
    return { taxable, tax_rate_bp: taxable && invoiceRates!.length > 1 ? l.tax_rate_bp : null };
  };
  const parsed = () => lines.map((l) => ({ description: l.description, quantity: l.quantity, unit_price_cents: parseMoney(l.price), ...lineTax(l) }));
  const check = () => {
    if (!orgId) return "Choose a client";
    if (parsed().some((l) => !l.description || !l.unit_price_cents || l.unit_price_cents <= 0)) return "Every line needs a description and a positive price";
    if (invoiceId && !invoiceRates) return "The invoice it corrects has not loaded yet";
    if (invoiceRates && invoiceRates.length > 1 && lines.some((l) => l.taxable && !invoiceRates.includes(l.tax_rate_bp ?? 0))) return "Choose a tax rate for every taxable line";
    return null;
  };
  const issue = useMutation({
    mutationFn: () => {
      const bad = check();
      if (bad) throw new Error(bad);
      return api<CreditMemo>("/credit-memos", { method: "POST", json: { organization_id: Number(orgId), reason, lines: parsed(), invoice_id: invoiceId ? Number(invoiceId) : null } });
    },
    onSuccess: (m) => {
      toast({ message: `Issued ${m.number} for ${who}: ${money(m.total_cents)} including tax.` });
      qc.invalidateQueries();
      onClose();
    },
  });
  return (
    <Panel title="Issue credit memo" onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (!check()) setConfirming(true); else issue.mutate(); }}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Client"><select className={inputCls} required value={orgId} onChange={(e) => { setOrgId(e.target.value); setInvoiceId(""); setConfirming(false); }}><option value="">Select…</option>{orgs.data?.items.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>
          <Field label="Reason (staff only)"><input className={inputCls} required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <Field label="Corrects invoice (optional)"><select className={inputCls} value={invoiceId} onChange={(e) => { setInvoiceId(e.target.value); setConfirming(false); }}><option value="">None</option>{open.data?.items.map((i) => <option key={i.id} value={i.id}>{i.number}</option>)}</select></Field>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-slate-500"><tr><th>Description</th><th className="w-20">Quantity</th><th className="w-32 text-right">Unit price</th><th className="w-20">Taxable</th><th className="w-10"><span className="sr-only">Remove</span></th></tr></thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i} className="border-t border-slate-100">
                  <td className="py-1 pr-2"><input aria-label={`Line ${i + 1} description`} className={inputCls} value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} /></td>
                  <td className="pr-2"><input aria-label={`Line ${i + 1} quantity`} className={`${inputCls} text-right tabular-nums`} value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} /></td>
                  <td className="pr-2"><input aria-label={`Line ${i + 1} unit price ($)`} inputMode="decimal" className={`${inputCls} min-w-24 text-right tabular-nums`} value={l.price} onChange={(e) => setLine(i, { price: e.target.value })} /></td>
                  <td>
                    {invoiceRates
                      ? <InvoiceTaxChoice label={`Line ${i + 1} taxable`} taxable={l.taxable} rate={l.tax_rate_bp} onChange={(t) => setLine(i, t)} rates={invoiceRates} />
                      : <TaxChoice bare label={`Line ${i + 1} taxable`} value={l} onChange={({ taxable, tax_as }) => setLine(i, { taxable, tax_as })} rates={rates} />}
                  </td>
                  <td>{lines.length > 1 && <button type="button" aria-label={`Remove line ${i + 1}`} className="min-h-11 px-2 text-slate-500 hover:text-red-700 sm:min-h-0" onClick={() => setLines(lines.filter((_, j) => j !== i))}>×</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex gap-2"><Button type="button" variant="secondary" onClick={() => { setLines([...lines, { ...blankLine }]); setConfirming(false); }}>Add line</Button></div>
        <p className="text-xs text-slate-500">Amounts are positive; the memo reduces what the client owes. {creditNote}.</p>
        <ErrorMsg error={corrected.error ?? issue.error} />
        {confirming ? (
          <ConfirmInline
            prompt={`Issue a credit memo to ${who}?`}
            summary={`${creditNote}. The server works out the tax; the total is shown once issued.`}
            confirmLabel="Issue credit memo"
            onConfirm={() => issue.mutate()}
            onCancel={() => setConfirming(false)}
          />
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" disabled={issue.isPending}>Issue credit memo</Button>
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          </div>
        )}
      </form>
    </Panel>
  );
}

type Confirm = { kind: "void" } | { kind: "unapply"; id: number; amount: number };

function MemoPanel({ m, onClose }: { m: CreditMemo; onClose: () => void }) {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const detail = useQuery({ queryKey: ["credit-memo", m.id], queryFn: () => api<CreditMemoDetail>(`/credit-memos/${m.id}`) });
  const [target, setTarget] = useState({ invoice_id: "", amount: "" });
  const open = useQuery({ queryKey: ["open-invoices", String(m.organization_id)], enabled: m.unapplied_cents > 0, queryFn: () => api<Page<Invoice>>(`/invoices?organization_id=${m.organization_id}&payment_status=open&limit=200`) });
  const refresh = () => qc.invalidateQueries();
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [reason, setReason] = useState("");
  const done = (message: string) => { setConfirm(null); setReason(""); toast({ message }); refresh(); };
  const apply = useMutation({
    mutationFn: () => { const c = parseMoney(target.amount); if (!c) throw new Error("Enter an amount"); return api(`/credit-memos/${m.id}/apply`, { method: "POST", json: { invoice_id: Number(target.invoice_id), amount_cents: c } }); },
    onSuccess: () => { setTarget({ invoice_id: "", amount: "" }); toast({ message: "Credit applied." }); refresh(); },
  });
  const voidMemo = useMutation({ mutationFn: (why: string) => api(`/credit-memos/${m.id}/void`, { method: "POST", json: { reason: why } }), onSuccess: () => done(`${m.number} voided.`) });
  const unapply = useMutation({ mutationFn: (v: { id: number; reason: string }) => api(`/credit-memo-applications/${v.id}/void`, { method: "POST", json: { reason: v.reason } }), onSuccess: () => done("Application undone.") });
  const finalize = can(me, "billing:finalize");
  return (
    <Panel title={`Credit memo ${m.number}`} onClose={onClose}>
      <div className="space-y-2 text-sm">
        <p>{money(m.total_cents)} to {m.organization_name} on {fmtDate(m.memo_date, "UTC")}: {m.reason} {m.status === "void" && <StatusBadge tone="neutral">Void</StatusBadge>}</p>
        {m.status === "void" && <p>Voided: {m.void_reason}</p>}
        <p><a className="font-medium text-blue-700 hover:underline" href={`/api/v1/credit-memos/${m.id}/pdf`}>Download PDF</a></p>
        {detail.data?.lines.map((l) => <div key={l.position}>{l.description}: {l.quantity} × {money(l.unit_price_cents)} = {money(l.amount_cents)}{l.tax_cents ? ` + tax ${money(l.tax_cents)}` : ""}</div>)}
        {detail.data?.applications.map((a) => (
          <div key={a.id} className={a.voided_at ? "text-slate-500 line-through" : ""}>
            {money(a.amount_cents)} applied to invoice #{a.invoice_id}{a.voided_at ? ` (undone: ${a.void_reason})` : ""}
            {!a.voided_at && finalize && <button type="button" className="ml-2 text-red-700 hover:underline" onClick={() => { setReason(""); setConfirm({ kind: "unapply", id: a.id, amount: a.amount_cents }); }}>Undo</button>}
          </div>
        ))}
        {m.status === "active" && can(me, "payment:write") && m.unapplied_cents > 0 && (
          <div className="flex flex-wrap items-end gap-2">
            <Field label={`Apply credit (${money(m.unapplied_cents)} available)`}>
              <select className={inputCls} value={target.invoice_id} onChange={(e) => { const i = open.data?.items.find((x) => String(x.id) === e.target.value); setTarget({ invoice_id: e.target.value, amount: i ? (Math.min(i.balance_cents ?? 0, m.unapplied_cents) / 100).toFixed(2) : "" }); }}>
                <option value="">Choose an invoice…</option>{open.data?.items.map((i) => <option key={i.id} value={i.id}>{i.number} (owes {money(i.balance_cents ?? 0)})</option>)}
              </select>
            </Field>
            <MoneyInput label="Amount" value={target.amount} onChange={(v) => setTarget({ ...target, amount: v })} />
            <Button disabled={!target.invoice_id} onClick={() => apply.mutate()}>Apply</Button>
          </div>
        )}
        <ErrorMsg error={apply.error ?? voidMemo.error ?? unapply.error} />
        {confirm?.kind === "void" && (
          <ConfirmInline
            danger
            prompt={`Void ${m.number} (${money(m.total_cents)}) for ${m.organization_name}?`}
            summary={m.applied_cents > 0 ? `${money(m.applied_cents)} applied to invoices is taken off them and those invoices owe it again.` : "It is not applied to any invoice."}
            reason={{ label: "Reason for voiding", value: reason, onChange: setReason, required: true }}
            confirmLabel="Void credit memo"
            onConfirm={() => voidMemo.mutate(reason.trim())}
            onCancel={() => setConfirm(null)}
          />
        )}
        {confirm?.kind === "unapply" && (
          <ConfirmInline
            danger
            prompt={`Undo the ${money(confirm.amount)} applied from ${m.number}?`}
            summary={`${money(confirm.amount)} becomes unapplied credit on the memo again.`}
            reason={{ label: "Reason for undoing", value: reason, onChange: setReason, required: true }}
            confirmLabel="Undo application"
            onConfirm={() => unapply.mutate({ id: confirm.id, reason: reason.trim() })}
            onCancel={() => setConfirm(null)}
          />
        )}
        {m.status === "active" && finalize && !confirm && <Button variant="danger" onClick={() => { setReason(""); setConfirm({ kind: "void" }); }}>Void credit memo</Button>}
        <p className="text-xs text-slate-500">Issued {fmtDate(m.created_at)}</p>
      </div>
    </Panel>
  );
}
