import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { BankDeposit, BankPreview, METHODS, PaymentMethod, api } from "../../api";
import ConfirmInline from "../../components/ConfirmInline";
import DataTable, { Column } from "../../components/DataTable";
import FilePicker from "../../components/FilePicker";
import Money from "../../components/Money";
import Panel from "../../components/Panel";
import StatusBadge from "../../components/StatusBadge";
import { useToast } from "../../components/Toast";
import { fmtDate } from "../../format";
import { money } from "../../money";
import { Button, ErrorMsg, inputCls } from "../../ui";
import { methodLabel } from "./paymentMethods";

const WHY: Record<BankDeposit["match"], string> = {
  invoice_number: "Invoice number in the description",
  name_and_amount: "Client name and amount match",
  amount: "Only the amount matches: check it",
  name: "Only the client name matches: check it",
  none: "No match: choose a client",
};
// Only the strong matches start ticked; everything else waits for a person to choose it.
const sure = (d: BankDeposit) => d.invoice_id !== null && !d.similar_payment && (d.match === "invoice_number" || d.match === "name_and_amount");

type Choice = { on: boolean; org: string; method: PaymentMethod; to: string }; // to: "oldest", "credit" or an invoice id
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export default function BankImport({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [choices, setChoices] = useState<Record<number, Choice>>({});
  const [confirming, setConfirming] = useState(false);
  const load = useMutation({
    mutationFn: async (f: File) => api<BankPreview>("/payments/bank-import/preview", { method: "POST", json: { csv_text: await f.text() } }),
    onSuccess: (p) =>
      setChoices(Object.fromEntries(p.deposits.map((d) => [d.line, { on: !d.already_recorded && sure(d), org: String(d.organization_id ?? ""), method: d.method, to: String(d.invoice_id ?? "oldest") }]))),
  });
  const p = load.data;
  const pick = (f: File | null) => {
    setFile(f);
    setConfirming(false);
    save.reset();
    load.reset();
    if (f) load.mutate(f);
  };
  const set = (line: number, patch: Partial<Choice>) => {
    setConfirming(false);
    setChoices((all) => ({ ...all, [line]: { ...all[line], ...patch } }));
  };
  const picked = (p?.deposits ?? []).filter((d) => choices[d.line]?.on);
  const total = picked.reduce((s, d) => s + d.amount_cents, 0);
  const missing = picked.filter((d) => !choices[d.line].org).length;
  const save = useMutation({
    mutationFn: () =>
      api<{ payment_ids: number[]; total_cents: number }>("/payments/bank-import", {
        method: "POST",
        json: {
          rows: picked.map((d) => {
            const c = choices[d.line];
            const invoice = c.to !== "oldest" && c.to !== "credit";
            return {
              organization_id: Number(c.org), amount_cents: d.amount_cents, received_on: d.received_on, method: c.method, reference: d.reference,
              description: d.description, same_recorded: d.same_recorded, apply_to: invoice ? "invoice" : c.to, invoice_id: invoice ? Number(c.to) : null,
            };
          }),
        },
      }),
    onSuccess: (r) => {
      toast({ message: `Recorded ${plural(r.payment_ids.length, "payment")}: ${money(r.total_cents)}.` });
      qc.invalidateQueries();
      onClose();
    },
    onSettled: () => setConfirming(false),
  });
  const columns: Column<BankDeposit>[] = [
    {
      key: "on",
      header: "Record",
      cell: (d) => <input type="checkbox" aria-label={`Record line ${d.line}`} disabled={d.already_recorded} checked={!!choices[d.line]?.on} onChange={(e) => set(d.line, { on: e.target.checked })} />,
    },
    { key: "date", header: "Date", cell: (d) => fmtDate(d.received_on, "UTC") },
    { key: "amount", header: "Amount", numeric: true, cell: (d) => <Money cents={d.amount_cents} /> },
    {
      key: "description",
      header: "Description",
      cell: (d) => (
        <div title={d.description}>
          <div className="truncate">{d.description || d.reference}</div>
          {d.already_recorded ? (
            <StatusBadge tone="neutral">Already recorded</StatusBadge>
          ) : d.similar_payment ? (
            <span title={d.similar_payment} className="text-xs text-amber-800">Maybe recorded by hand: {d.similar_payment}</span>
          ) : (
            <span className="text-xs text-slate-500">{WHY[d.match]}</span>
          )}
        </div>
      ),
    },
    {
      key: "client",
      header: "Client",
      cell: (d) => !d.already_recorded && (
        <select aria-label={`Client for line ${d.line}`} className={`${inputCls} min-w-40`} value={choices[d.line]?.org ?? ""} onChange={(e) => set(d.line, { org: e.target.value, to: "oldest", on: !!e.target.value })}>
          <option value="">Choose…</option>
          {p?.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      ),
    },
    {
      key: "to",
      header: "Apply to",
      cell: (d) => !d.already_recorded && (
        <select aria-label={`Apply line ${d.line} to`} className={`${inputCls} min-w-44`} disabled={!choices[d.line]?.org} title={choices[d.line]?.org ? undefined : "Choose a client first"} value={choices[d.line]?.to ?? "oldest"} onChange={(e) => set(d.line, { to: e.target.value })}>
          <option value="oldest">Oldest invoices first</option>
          <option value="credit">Keep as credit</option>
          {p?.invoices.filter((i) => String(i.organization_id) === choices[d.line]?.org).map((i) => <option key={i.id} value={i.id}>{i.number} (owes {money(i.balance_cents)})</option>)}
        </select>
      ),
    },
    {
      key: "method",
      header: "Method",
      cell: (d) => !d.already_recorded && (
        <select aria-label={`Method for line ${d.line}`} className={`${inputCls} min-w-24`} value={choices[d.line]?.method} onChange={(e) => set(d.line, { method: e.target.value as PaymentMethod })}>
          {METHODS.map((m) => <option key={m} value={m}>{methodLabel(m)}</option>)}
        </select>
      ),
    },
  ];
  return (
    <Panel title="Import from bank" onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-600">Download your account activity as a CSV from your bank and choose it here. Nothing is recorded until you check the list and confirm. The file itself is not kept.</p>
        <FilePicker accept=".csv,text/csv" maxBytes={2_000_000} value={file} onChange={pick} label="Choose CSV file" />
        {load.isPending && <p role="status">Reading the file…</p>}
        <ErrorMsg error={load.error} />
        {p && (
          <>
            <DataTable caption="Deposits in the file" columns={columns} rows={p.deposits} rowKey={(d) => d.line} empty="No deposits in this file." />
            {p.withdrawals > 0 && <p className="text-slate-500">{plural(p.withdrawals, "withdrawal")} ignored.</p>}
            {p.skipped.length > 0 && (
              <div className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">
                <p>{plural(p.skipped.length, "row")} could not be read. Record these by hand if they are payments:</p>
                <ul className="list-disc pl-5">{p.skipped.map((s) => <li key={s.line}>Line {s.line}: {s.reason}</li>)}</ul>
              </div>
            )}
            <ErrorMsg error={save.error} />
            {confirming ? (
              <ConfirmInline
                prompt={`Record ${plural(picked.length, "payment")} for ${money(total)}?`}
                summary="Payments cannot be edited afterwards, only voided. Anything above what an invoice owes is kept as the client's credit."
                confirmLabel="Record payments"
                onConfirm={() => save.mutate()}
                onCancel={() => setConfirming(false)}
              />
            ) : (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Button type="button" disabled={!picked.length || missing > 0 || save.isPending} onClick={() => setConfirming(true)}>Record {plural(picked.length, "payment")}</Button>
                <span className="text-slate-600">{missing > 0 ? `Choose a client for ${plural(missing, "ticked deposit")}.` : picked.length ? `${money(total)} in total` : "Tick the deposits to record."}</span>
              </div>
            )}
          </>
        )}
      </div>
    </Panel>
  );
}
