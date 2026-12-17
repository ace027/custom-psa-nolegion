import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ForecastBucket, crmApi } from "../../api";
import DataTable, { Column } from "../../components/DataTable";
import PageHeader from "../../components/PageHeader";
import { EmptyState } from "../../components/States";
import { money } from "../../money";
import { ErrorMsg } from "../../ui";
import { SALES_TABS } from "./Sales";

// Same look as StatTile, plus a second line for the count and contract value.
function Tile({ label, value, sub }: { label: string; value: string | number; sub: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-surface px-4 py-3 shadow-card">
      <div className="text-2xl font-bold">{value}</div>
      <div className="text-sm text-slate-500">{label}</div>
      <div className="mt-1 text-xs text-slate-500">{sub}</div>
    </div>
  );
}

const deals = (n: number) => `${n} ${n === 1 ? "deal" : "deals"}`;

type Row = ForecastBucket & { total?: boolean };

export default function Forecast() {
  const q = useQuery({ queryKey: ["crm", "forecast"], queryFn: crmApi.forecast });
  const f = q.data;
  // Only months that hold deals, then the total. Withheld renewal amounts add 0 on the server, so they are not in any figure.
  const rows: Row[] = f ? f.buckets.filter((b) => b.count > 0) : [];
  if (f && rows.length > 0) rows.push({ ...f.total, label: "Total", total: true });
  const strong = (r: Row, v: string | number) => (r.total ? <strong>{v}</strong> : v);
  const cols: Column<Row>[] = [
    { key: "label", header: "Close month", cell: (r) => strong(r, r.label) },
    { key: "count", header: "Opportunities", numeric: true, cell: (r) => strong(r, r.count) },
    { key: "monthly", header: "Monthly", numeric: true, cell: (r) => strong(r, money(r.monthly_cents)) },
    { key: "weighted", header: "Weighted monthly", numeric: true, cell: (r) => strong(r, money(r.weighted_monthly_cents)) },
    { key: "contract", header: "Contract value", numeric: true, cell: (r) => strong(r, money(r.contract_value_cents)) },
  ];
  return (
    <div className="space-y-4">
      <PageHeader title="Forecast" tabs={SALES_TABS} />
      <ErrorMsg error={q.error} />
      {f && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="Won this month (monthly)" value={money(f.won_this_month.monthly_cents)} sub={`${deals(f.won_this_month.count)} · ${money(f.won_this_month.contract_value_cents)} contract`} />
          <Tile label="Won this quarter (monthly)" value={money(f.won_this_quarter.monthly_cents)} sub={`${deals(f.won_this_quarter.count)} · ${money(f.won_this_quarter.contract_value_cents)} contract`} />
          <Tile label="Open pipeline (weighted monthly)" value={money(f.total.weighted_monthly_cents)} sub={`${money(f.total.monthly_cents)} before weighting`} />
          <Tile label="Open deals" value={f.total.count} sub={`${money(f.total.contract_value_cents)} contract`} />
        </div>
      )}
      {(q.isLoading || f) && (
        <DataTable
          caption="Forecast by expected close month"
          columns={cols}
          rows={rows}
          rowKey={(r) => r.key}
          loading={q.isLoading}
          empty={<EmptyState message="No open opportunities to forecast." action={<Link className="text-blue-700 hover:underline" to="/crm/pipeline">Go to Pipeline</Link>} />}
        />
      )}
      {f && <p className="text-xs text-slate-500">Estimates only. Weighted monthly is monthly times the stage probability; renewal amounts withheld from you are not counted; nothing here is billed.</p>}
    </div>
  );
}
