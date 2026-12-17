import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AgingRow, Receivables as ReceivablesData, api } from "../../api";
import { can, useMe } from "../../auth";
import DataTable, { Column } from "../../components/DataTable";
import Money from "../../components/Money";
import PageHeader from "../../components/PageHeader";
import { ErrorState } from "../../components/States";
import usePhone from "../../components/usePhone";
import { fmtDate } from "../../format";
import { money } from "../../money";
import { StatTile } from "../../ui";
import StatementActions from "./StatementActions";

export function useReceivables(enabled = true) {
  return useQuery({ queryKey: ["receivables"], queryFn: () => api<ReceivablesData>("/receivables"), refetchInterval: 60_000, enabled });
}

type Row = AgingRow & { isTotal?: true };
const pastDue = (r: AgingRow) => Math.abs(r.d1_30_cents + r.d31_60_cents + r.d61_90_cents + r.d90_plus_cents);
const linkCls = "font-medium text-blue-700 hover:underline";
const primaryLinkCls = "rounded-lg bg-blue-600 px-3 py-1.5 text-center text-sm font-medium text-on-accent hover:bg-blue-700";

export default function Receivables() {
  const { data: me } = useMe();
  const phone = usePhone();
  const q = useReceivables();
  const d = q.data;
  const canPay = can(me, "payment:write");
  // Past-due buckets are red only when there is something in them; zeros stay grey ($0.00).
  const bad = (cents: number) => <Money cents={cents} className={cents > 0 ? "text-red-700" : ""} />;
  const rows: Row[] = d ? [...d.rows, ...(d.rows.length > 0 ? [{ ...d.totals, isTotal: true as const }] : [])] : [];
  const columns: Column<Row>[] = [
    {
      key: "client",
      header: "Client",
      cell: (r) =>
        r.isTotal ? (
          <b>Total</b>
        ) : (
          <>
            <Link className={linkCls} to={`/billing/invoices?org=${r.organization_id}&pay=open`}>{r.organization_name}</Link>
            <span className="ml-2 text-xs text-slate-500">{r.open_invoice_count} open{r.oldest_days_past_due > 0 ? `, oldest ${r.oldest_days_past_due}d late` : ""}</span>
          </>
        ),
    },
    { key: "current", header: "Current", numeric: true, cell: (r) => <Money cents={r.current_cents} /> },
    { key: "d1", header: "1–30", numeric: true, cell: (r) => bad(r.d1_30_cents) },
    { key: "d31", header: "31–60", numeric: true, cell: (r) => bad(r.d31_60_cents) },
    { key: "d61", header: "61–90", numeric: true, cell: (r) => bad(r.d61_90_cents) },
    { key: "d90", header: "90+", numeric: true, cell: (r) => bad(r.d90_plus_cents) },
    { key: "total", header: "Total owed", numeric: true, cell: (r) => <Money cents={r.total_open_cents} className="font-semibold" /> },
    { key: "credit", header: "Credit", numeric: true, cell: (r) => <Money cents={r.credit_cents} /> },
    {
      key: "actions",
      header: "Actions",
      cell: (r) =>
        r.isTotal ? null : (
          <span className="flex items-center gap-3">
            {canPay && <Link className={linkCls} to={`/billing/payments?new=1&org=${r.organization_id}`}>Record payment</Link>}
            <StatementActions orgId={r.organization_id} menu />
          </span>
        ),
    },
  ];
  return (
    <div>
      <PageHeader
        title="Receivables"
        subtitle={'What clients owe, by how far past the due date it is. "Credit" is money received but not yet applied to an invoice.'}
      />
      <ErrorState error={q.error} onRetry={() => q.refetch()} />
      {d && (
        <div className="mb-4 grid max-w-2xl grid-cols-2 gap-3">
          <StatTile label="Outstanding" value={money(d.totals.total_open_cents)} tone={d.totals.total_open_cents === 0 ? "text-slate-500" : ""} />
          <StatTile label="Past due" value={money(pastDue(d.totals))} tone={pastDue(d.totals) > 0 ? "text-red-700" : "text-slate-500"} />
          <StatTile label="Overdue invoices" value={String(d.totals.overdue_invoice_count)} tone={d.totals.overdue_invoice_count > 0 ? "text-red-700" : "text-slate-500"} />
          <StatTile label="Unapplied credit" value={money(d.totals.credit_cents)} tone={d.totals.credit_cents === 0 ? "text-slate-500" : ""} />
        </div>
      )}
      {!q.error && phone && d ? (
        <ul className="space-y-3">
          {d.rows.length === 0 && <li className="text-sm text-slate-500">Nothing outstanding.</li>}
          {d.rows.map((r) => (
            <li key={r.organization_id} className="space-y-2 rounded-xl border border-slate-200 bg-surface p-3">
              <Link className={linkCls} to={`/billing/invoices?org=${r.organization_id}&pay=open`}>{r.organization_name}</Link>
              <p className="text-xs text-slate-500">{r.open_invoice_count} open{r.oldest_days_past_due > 0 ? `, oldest ${r.oldest_days_past_due}d late` : ""}</p>
              <dl className="grid grid-cols-3 gap-2 text-xs text-slate-500">
                <div><dt>Total owed</dt><dd className="text-sm text-slate-900"><Money cents={r.total_open_cents} className="!text-left font-semibold" /></dd></div>
                <div><dt>Past due</dt><dd className="text-sm"><Money cents={pastDue(r)} className={`!text-left ${pastDue(r) > 0 ? "text-red-700" : ""}`} /></dd></div>
                <div><dt>Credit</dt><dd className="text-sm"><Money cents={r.credit_cents} className="!text-left" /></dd></div>
              </dl>
              <div className="flex flex-col gap-2">
                {canPay && <Link className={`${primaryLinkCls} w-full`} to={`/billing/payments?new=1&org=${r.organization_id}`}>Record payment</Link>}
                <StatementActions orgId={r.organization_id} menu />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        !q.error && <DataTable caption="Receivables by client" columns={columns} rows={rows} loading={q.isLoading} rowKey={(r) => (r.isTotal ? "total" : r.organization_id)} empty="Nothing outstanding." />
      )}
      {d && <p className="mt-2 text-xs text-slate-500">As of {fmtDate(d.as_of, "UTC")} (your business time zone).</p>}
    </div>
  );
}
