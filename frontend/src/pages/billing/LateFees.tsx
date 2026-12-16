import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { LateFeePreview, LateFeeRow, api } from "../../api";
import { can, useMe } from "../../auth";
import ConfirmInline from "../../components/ConfirmInline";
import DataTable, { Column } from "../../components/DataTable";
import Money from "../../components/Money";
import PageHeader from "../../components/PageHeader";
import { EmptyState, ErrorState } from "../../components/States";
import { useToast } from "../../components/Toast";
import { fmtDate } from "../../format";
import { money, percent } from "../../money";
import { Button, ErrorMsg } from "../../ui";

export default function LateFees() {
  const { data: me } = useMe();
  const canApply = can(me, "billing:finalize");
  const qc = useQueryClient();
  const toast = useToast();
  const preview = useQuery({ queryKey: ["late-fees"], queryFn: () => api<LateFeePreview>("/late-fees/preview") });
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const p = preview.data;
  const rows = p?.rows ?? [];
  const chosen = rows.filter((r) => picked.has(r.invoice_id));
  const total = chosen.reduce((s, r) => s + r.fee_cents, 0); // fees come from the server
  const count = `${chosen.length} late fee${chosen.length === 1 ? "" : "s"}`;
  const apply = useMutation({
    mutationFn: () => api("/late-fees/apply", { method: "POST", json: { invoice_ids: [...picked] } }),
    onSuccess: () => {
      toast({ message: `Charged ${count} (${money(total)}). They go on the clients' next invoices.` });
      setPicked(new Set());
      setConfirming(false);
      qc.invalidateQueries({ queryKey: ["late-fees"] });
      qc.invalidateQueries({ queryKey: ["charges"] });
    },
  });
  const toggle = (id: number) => { const n = new Set(picked); if (n.has(id)) n.delete(id); else n.add(id); setPicked(n); setConfirming(false); };
  const allPicked = rows.length > 0 && chosen.length === rows.length;
  const columns: Column<LateFeeRow>[] = [
    { key: "pick", header: "Select", cell: (r) => <input type="checkbox" aria-label={`Charge ${r.invoice_number}`} disabled={!canApply} checked={picked.has(r.invoice_id)} onChange={() => toggle(r.invoice_id)} /> },
    { key: "invoice", header: "Invoice", cell: (r) => <Link className="font-medium text-blue-700 hover:underline" to={`/billing/invoices/${r.invoice_id}`}>{r.invoice_number}</Link> },
    { key: "client", header: "Client", cell: (r) => r.organization_name },
    { key: "due", header: "Due", cell: (r) => fmtDate(r.due_date, "UTC") },
    { key: "late", header: "Days late", numeric: true, cell: (r) => r.days_overdue },
    { key: "balance", header: "Balance", numeric: true, cell: (r) => <Money cents={r.balance_cents} /> },
    { key: "fee", header: "Fee", numeric: true, cell: (r) => <><Money cents={r.fee_cents} className="font-medium" />{r.fees_so_far > 0 && <span className="text-xs text-slate-500">({r.fees_so_far} already)</span>}</> },
  ];
  return (
    <div>
      <PageHeader
        title="Late fees"
        subtitle="Invoices past due beyond the grace period for clients with late fees turned on. Nothing is charged until you tick invoices and charge them; the fee is then added to the client's next invoice."
      />
      <ErrorState error={preview.error} onRetry={() => preview.refetch()} />
      {p && !p.configured ? (
        <EmptyState
          message="Late fees are off. Add a percent or a flat fee in Settings to charge fees on overdue invoices."
          action={<Link className="font-medium text-blue-700 hover:underline" to="/admin/settings/billing">Set up late fees</Link>}
        />
      ) : (
        !preview.error && (
          <div className="space-y-3">
            {p && <p className="text-sm">Rule: {percent(p.percent_bp)} of balance{p.flat_cents > 0 && <> + {money(p.flat_cents)} flat</>}, after {p.grace_days} grace days, at most {p.max_per_invoice} per invoice.</p>}
            {canApply && rows.length > 0 && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={allPicked} onChange={() => { setPicked(allPicked ? new Set() : new Set(rows.map((r) => r.invoice_id))); setConfirming(false); }} />
                Select all
              </label>
            )}
            <DataTable caption="Invoices that qualify for a late fee" columns={columns} rows={rows} loading={preview.isLoading} rowKey={(r) => r.invoice_id} empty="No invoices qualify right now." />
            <ErrorMsg error={apply.error} />
            {canApply && chosen.length > 0 && (
              <div className="sticky bottom-0 z-20 -mx-1 space-y-2 border-t border-slate-200 bg-surface px-1 py-3">
                {confirming ? (
                  <ConfirmInline
                    prompt={`Charge ${count} totalling ${money(total)}?`}
                    summary="Each fee is added to that client's next invoice."
                    confirmLabel={`Charge ${count}`}
                    onConfirm={() => apply.mutate()}
                    onCancel={() => setConfirming(false)}
                  />
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-sm font-medium">{chosen.length} selected · {money(total)} in fees</span>
                    <Button onClick={() => setConfirming(true)}>Charge late fees</Button>
                  </div>
                )}
              </div>
            )}
          </div>
        )
      )}
    </div>
  );
}
