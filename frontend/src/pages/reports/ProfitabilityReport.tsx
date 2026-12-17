import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ProfitabilityReport as Report, reportsApi } from "../../api";
import { can, useMe } from "../../auth";
import DataTable, { Column } from "../../components/DataTable";
import Money from "../../components/Money";
import { Field, inputCls } from "../../ui";
import { TYPE_LABEL } from "../billing/Agreements";
import ReportLayout, { ReportPeriod, STICKY, dur, pct, periodLabel, useReportRange } from "./ReportLayout";

type Row = Report["rows"][number] & { rowKey: string; isTotal?: boolean };

/** A count where zero is greyed (B1). */
const count = (n: number, text: string | number = n) => <span className={n === 0 ? "text-slate-500" : "text-amber-700"}>{text}</span>;

export default function ProfitabilityReport() {
  const { data: me } = useMe();
  const r = useReportRange();
  const { from, to } = r.range;
  const group = r.u.group === "agreement" ? "agreement" : "client";
  const g = group === "agreement" ? "agreement" : undefined;
  const q = useQuery({ queryKey: ["report", "profitability", from, to, group], queryFn: () => reportsApi.profitability({ from, to, group: g }), placeholderData: keepPreviousData });
  const d = q.data;
  const bold = (x: Row) => (x.isTotal ? "font-semibold" : "");
  const cols: Column<Row>[] = [
    { key: "client", header: "Client", className: STICKY, cell: (x) => <span className={bold(x)}>{x.organization_name}</span> },
    ...(group === "agreement"
      ? [
          { key: "agreement", header: "Agreement", cell: (x: Row) => (x.isTotal ? "" : x.agreement_name ?? "No agreement") },
          { key: "type", header: "Type", cell: (x: Row) => (x.agreement_type ? TYPE_LABEL[x.agreement_type as keyof typeof TYPE_LABEL] ?? x.agreement_type : "") },
        ]
      : []),
    { key: "revenue", header: "Revenue", numeric: true, cell: (x) => <Money cents={x.revenue_cents} className={bold(x)} /> },
    { key: "labour", header: "Labour", numeric: true, cell: (x) => <Money cents={x.labour_cost_cents} className={bold(x)} /> },
    { key: "goods", header: "Goods", numeric: true, cell: (x) => <Money cents={x.goods_cost_cents} className={bold(x)} /> },
    { key: "expenses", header: "Expenses", numeric: true, cell: (x) => <Money cents={x.expense_cost_cents} className={bold(x)} /> },
    { key: "cost", header: "Cost", numeric: true, cell: (x) => <Money cents={x.cost_cents} className={bold(x)} /> },
    { key: "margin", header: "Margin", numeric: true, cell: (x) => <Money cents={x.margin_cents} className="font-semibold" /> },
    { key: "margin_pct", header: "Margin %", numeric: true, cell: (x) => pct(x.margin_bp) },
    { key: "no_rate", header: "No cost rate", numeric: true, cell: (x) => count(x.minutes_without_cost_rate, dur(x.minutes_without_cost_rate)) },
    { key: "charges", header: "Charges without cost", numeric: true, cell: (x) => count(x.charges_without_cost) },
  ];
  const rows: Row[] = d && d.rows.length > 0
    ? [
        ...d.rows.map((x) => ({ ...x, rowKey: `${x.organization_id}-${x.agreement_id ?? "none"}` })),
        { ...d.totals, organization_id: 0, organization_name: "Total", rowKey: "total", isTotal: true },
      ]
    : [];
  const noRate = d?.totals.minutes_without_cost_rate ?? 0;
  return (
    <ReportLayout
      title="Profitability report"
      subtitle={periodLabel(from, to)}
      csv={reportsApi.csv("profitability", { from, to, group: g })}
      q={q}
      activeCount={r.activeCount}
      onReset={r.reset}
      filterError={r.error}
      note="Revenue is finalized invoices excluding tax. Labour uses each technician's cost rate."
      filters={
        <>
          <ReportPeriod r={r} />
          <Field label="Group by">
            <select className={inputCls} value={group} onChange={(e) => r.set({ group: e.target.value === "client" ? "" : e.target.value })}>
              <option value="client">Client</option>
              <option value="agreement">Agreement</option>
            </select>
          </Field>
        </>
      }
    >
      {noRate > 0 && (
        <p role="note" className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {dur(noRate)} of time has no cost rate, so labour and margin are understated. Set cost rates in{" "}
          {can(me, "user:manage") ? <Link className="underline" to="/admin/users">Users</Link> : "Users"}.
        </p>
      )}
      {d && <DataTable columns={cols} rows={rows} rowKey={(x) => x.rowKey} caption="Client profitability" empty="No revenue or cost in this range." />}
      {d && rows.length > 0 && <p className="mt-2 text-xs text-slate-500">Goods delivered but not yet invoiced lower the margin until billed.</p>}
    </ReportLayout>
  );
}
