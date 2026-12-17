import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { UtilisationReport as Report, UtilisationTotals, reportsApi } from "../../api";
import DataTable, { Column } from "../../components/DataTable";
import ReportLayout, { ReportPeriod, STICKY, dur, pct, periodLabel, useReportRange } from "./ReportLayout";

type Row = UtilisationTotals & { automation_minutes: number; id: string; name: string; isTotal?: boolean };

export default function UtilisationReport() {
  const r = useReportRange();
  const { from, to } = r.range;
  const q = useQuery({ queryKey: ["report", "utilisation", from, to], queryFn: () => reportsApi.utilisation({ from, to }), placeholderData: keepPreviousData });
  const d: Report | undefined = q.data;
  const bold = (x: Row) => (x.isTotal ? "font-semibold" : "");
  const cols: Column<Row>[] = [
    { key: "name", header: "Technician", className: STICKY, cell: (x) => <span className={bold(x)}>{x.name}</span> },
    { key: "capacity", header: "Capacity", numeric: true, cell: (x) => dur(x.capacity_minutes) },
    { key: "logged", header: "Logged", numeric: true, cell: (x) => dur(x.logged_minutes) },
    { key: "billable", header: "Billable", numeric: true, cell: (x) => dur(x.billable_minutes) },
    { key: "automation", header: "Automation", numeric: true, cell: (x) => dur(x.automation_minutes) },
    { key: "utilisation", header: "Utilisation", numeric: true, cell: (x) => <span className={bold(x)}>{pct(x.utilisation_bp)}</span> },
    { key: "billable_pct", header: "Billable %", numeric: true, cell: (x) => <span className={bold(x)}>{pct(x.billable_bp)}</span> },
  ];
  const rows: Row[] = d && d.rows.length > 0
    ? [
        ...d.rows.map((x) => ({ ...x, id: String(x.user_id) })),
        { ...d.totals, id: "team", name: "Team", isTotal: true, automation_minutes: d.rows.reduce((s, x) => s + x.automation_minutes, 0) },
      ]
    : [];
  return (
    <ReportLayout
      title="Utilisation report"
      subtitle={periodLabel(from, to)}
      csv={reportsApi.csv("utilisation", { from, to })}
      q={q}
      activeCount={r.activeCount}
      onReset={r.reset}
      filterError={r.error}
      note="Percentages are of capacity: working hours minus holidays and time off. Logged includes internal time; billable counts billable ticket time only. Automation time is not counted in utilisation."
      filters={<ReportPeriod r={r} />}
    >
      {d && <DataTable columns={cols} rows={rows} rowKey={(x) => x.id} caption="Technician utilisation" empty="No technicians have capacity or time in this range." />}
    </ReportLayout>
  );
}
