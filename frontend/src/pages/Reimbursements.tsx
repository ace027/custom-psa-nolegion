import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Expense, api } from "../api";
import ConfirmInline from "../components/ConfirmInline";
import DataTable, { Column } from "../components/DataTable";
import Money from "../components/Money";
import { fmtDate } from "../format";
import { money } from "../money";
import { Button, Card, ErrorMsg, Field, inputCls } from "../ui";

type Listing = { items: Expense[]; count: number; total_cents: number };
const plural = (n: number) => `${n} expense${n === 1 ? "" : "s"}`;
const what = (e: Expense) => `${e.kind === "mileage" ? `Mileage, ${e.miles} mi` : e.category_name}: ${e.description}`;
const sum = (rows: Expense[]) => rows.reduce((n, e) => n + e.amount_cents, 0);

/** Admins: what people are owed for expenses in approved weeks, and recording that it was paid. */
export default function Reimbursements({ today }: { today: string }) {
  const qc = useQueryClient();
  const [paid, setPaid] = useState(false);
  const [off, setOff] = useState<Set<number>>(new Set()); // everything starts ticked
  const [person, setPerson] = useState("");
  const [day, setDay] = useState(today);
  const [reference, setReference] = useState("");
  const [confirming, setConfirming] = useState<"mark" | number | null>(null);
  const q = useQuery({ queryKey: ["reimbursements", paid], queryFn: () => api<Listing>(`/reimbursements?reimbursed=${paid}`) });
  const items = q.data?.items ?? [];
  const people = [...new Map(items.map((e) => [String(e.user_id), e.user_name]))];
  const shown = items.filter((e) => !person || String(e.user_id) === person);
  const picked = paid ? [] : shown.filter((e) => !off.has(e.id));
  const names = new Set(picked.map((e) => e.user_name));
  const done = () => {
    setConfirming(null);
    qc.invalidateQueries({ queryKey: ["reimbursements"] });
    qc.invalidateQueries({ queryKey: ["expenses"] });
  };
  const mark = useMutation({
    mutationFn: () => api("/reimbursements", { method: "POST", json: { expense_ids: picked.map((e) => e.id), reimbursed_on: day, reference: reference.trim() || null } }),
    onSuccess: () => { setReference(""); setOff(new Set()); },
    onSettled: done,
  });
  const undo = useMutation({ mutationFn: (id: number) => api("/reimbursements/undo", { method: "POST", json: { expense_ids: [id] } }), onSettled: done });
  const undoing = items.find((e) => e.id === confirming);
  const switchTo = (v: boolean) => { setPaid(v); setPerson(""); setConfirming(null); mark.reset(); undo.reset(); };
  const tick = (id: number, on: boolean) => {
    const next = new Set(off);
    if (on) next.delete(id);
    else next.add(id);
    setOff(next);
    setConfirming(null);
  };

  const columns: Column<Expense>[] = [
    ...(paid ? [] : [{ key: "on", header: "Include", cell: (e: Expense) => <input type="checkbox" aria-label={`Include ${e.user_name}, ${e.description}`} checked={!off.has(e.id)} onChange={(ev) => tick(e.id, ev.target.checked)} /> }]),
    { key: "person", header: "Person", cell: (e) => e.user_name },
    { key: "date", header: "Date", cell: (e) => fmtDate(`${e.expense_date}T00:00:00`) },
    { key: "what", header: "What", cell: what },
    { key: "receipts", header: "Receipts", cell: (e) => e.receipts.map((r) => <a key={r.id} className="mr-2 text-blue-700 hover:underline" href={`/api/v1/expense-receipts/${r.id}/download`}>{r.filename}</a>) },
    { key: "amount", header: "Amount", numeric: true, cell: (e) => <Money cents={e.amount_cents} /> },
    ...(paid
      ? [
          { key: "paid", header: "Reimbursed", cell: (e: Expense) => fmtDate(`${e.reimbursed_on}T00:00:00`) },
          { key: "reference", header: "Reference", cell: (e: Expense) => e.reimbursement_reference ?? "—" },
          { key: "undo", header: "", cell: (e: Expense) => <Button variant="secondary" aria-label={`Undo ${e.description}`} onClick={() => { undo.reset(); setConfirming(e.id); }}>Undo</Button> },
        ]
      : []),
  ];

  return (
    <Card title="Expense reimbursements">
      <div className="space-y-3 text-sm">
        <p className="text-slate-600">Expenses people are owed, from approved weeks. Pay them the way you do now, then record it here so the payroll download does not list them again.</p>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Show">
            <select className={inputCls} value={paid ? "paid" : "owed"} onChange={(e) => switchTo(e.target.value === "paid")}>
              <option value="owed">Owed</option>
              <option value="paid">Reimbursed</option>
            </select>
          </Field>
          <Field label="Person">
            <select className={inputCls} value={person} onChange={(e) => { setPerson(e.target.value); setConfirming(null); }}>
              <option value="">Everyone</option>
              {people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </Field>
        </div>
        <ErrorMsg error={q.error ?? mark.error ?? undo.error} />
        {undoing && (
          <ConfirmInline
            prompt={`Mark ${undoing.description} (${money(undoing.amount_cents)}, ${undoing.user_name}) as not reimbursed?`}
            summary="It goes back on the owed list and in the payroll download."
            confirmLabel="Undo reimbursement"
            onConfirm={() => undo.mutate(undoing.id)}
            onCancel={() => setConfirming(null)}
          />
        )}
        {!q.error && <DataTable caption={paid ? "Reimbursed expenses" : "Expenses owed"} columns={columns} rows={shown} loading={q.isLoading} rowKey={(e) => e.id} empty={paid ? "Nothing reimbursed yet." : "Nobody is owed anything."} />}
        {q.data && q.data.count > items.length && <p className="text-amber-800">Showing {items.length} of {q.data.count}. {paid ? "Older ones are not listed." : "The rest appear once these are recorded."}</p>}
        {!paid && shown.length > 0 && (
          <>
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Paid on"><input className={inputCls} type="date" max={today} value={day} onChange={(e) => { setDay(e.target.value); setConfirming(null); }} /></Field>
              <Field label="Reference (optional)"><input className={inputCls} maxLength={100} placeholder="Payroll run or check number" value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
              {confirming !== "mark" && <Button type="button" disabled={!picked.length || !day || mark.isPending} onClick={() => { mark.reset(); setConfirming("mark"); }}>Mark {plural(picked.length)} reimbursed</Button>}
            </div>
            {confirming === "mark" && (
              <ConfirmInline
                prompt={`Record ${money(sum(picked))} as paid to ${names.size === 1 ? [...names][0] : `${names.size} people`} for ${plural(picked.length)}?`}
                summary="This only keeps the record. It does not send any money."
                confirmLabel="Record as paid"
                onConfirm={() => mark.mutate()}
                onCancel={() => setConfirming(null)}
              />
            )}
          </>
        )}
      </div>
    </Card>
  );
}
