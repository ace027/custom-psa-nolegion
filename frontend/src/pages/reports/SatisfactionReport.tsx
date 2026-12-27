import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { LowRating, SatisfactionGroup, SatisfactionRow, reportsApi } from "../../api";
import { clientRoute } from "../../clientScope";
import DataTable, { Column } from "../../components/DataTable";
import { fmtDate } from "../../format";
import { Card, Field, inputCls } from "../../ui";
import ReportLayout, { ReportPeriod, STICKY, pct, periodLabel, useReportRange } from "./ReportLayout";

const GROUPS: { value: SatisfactionGroup; label: string }[] = [
  { value: "technician", label: "Technician" },
  { value: "organization", label: "Client" },
];
const link = "text-blue-700 hover:underline";

type Row = SatisfactionRow & { rowKey: string };

const LOW_COLS: Column<LowRating>[] = [
  { key: "ticket", header: "Ticket", className: STICKY, cell: (x) => <Link className={link} to={`/tickets/${x.ticket_id}`}>#{x.ticket_number} {x.ticket_subject}</Link> },
  { key: "rating", header: "Rating", numeric: true, cell: (x) => `${x.rating} of 5` },
  { key: "client", header: "Client", cell: (x) => <Link className={link} to={clientRoute(x.organization_id)}>{x.organization_name}</Link> },
  { key: "technician", header: "Technician", cell: (x) => x.technician_name ?? "Unassigned" },
  { key: "answered", header: "Answered", cell: (x) => fmtDate(x.responded_at) },
  { key: "comment", header: "Comment", cell: (x) => (x.comment ? <span title={x.comment}>{x.comment}</span> : "—") },
];

export default function SatisfactionReport() {
  const r = useReportRange();
  const group = GROUPS.find((g) => g.value === r.u.group) ?? GROUPS[0];
  const { from, to } = r.range;
  const query = { from, to, group: group.value };
  const q = useQuery({ queryKey: ["report", "satisfaction", from, to, group.value], queryFn: () => reportsApi.satisfaction(query), placeholderData: keepPreviousData });
  const d = q.data;
  const cols: Column<Row>[] = [
    { key: "group", header: group.label, className: STICKY, cell: (x) => <span className={x.rowKey === "total" ? "font-semibold" : ""}>{x.label}</span> },
    { key: "average", header: "Average", numeric: true, cell: (x) => x.average?.toFixed(2) ?? "—" },
    { key: "low", header: "Low ratings", numeric: true, cell: (x) => x.low },
    { key: "responses", header: "Answered", numeric: true, cell: (x) => x.responses },
    { key: "requested", header: "Surveys sent", numeric: true, cell: (x) => x.requested },
    { key: "rate", header: "Answer rate", numeric: true, cell: (x) => pct(x.response_bp) },
    ...[5, 4, 3, 2, 1].map((n): Column<Row> => ({ key: `r${n}`, header: `Rated ${n}`, numeric: true, cell: (x) => x.distribution[String(n)] ?? 0 })),
  ];
  const rows: Row[] = d && d.rows.length > 0
    ? [...d.rows.map((x) => ({ ...x, rowKey: String(x.key ?? x.label) })), { key: null, label: "Total", ...d.totals, rowKey: "total" }]
    : [];
  return (
    <ReportLayout
      title="Satisfaction report"
      subtitle={`Surveys sent ${periodLabel(from, to)}`}
      csv={reportsApi.csv("satisfaction", query)}
      q={q}
      activeCount={r.activeCount}
      onReset={r.reset}
      filterError={r.error}
      note="Ratings run from 1 (very unhappy) to 5 (very happy); 1 and 2 count as low. A rating belongs to the technician the ticket is assigned to now."
      filters={
        <>
          <ReportPeriod r={r} />
          <Field label="Group by">
            <select className={inputCls} value={group.value} onChange={(e) => r.set({ group: e.target.value === "technician" ? "" : e.target.value })}>
              {GROUPS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
            </select>
          </Field>
        </>
      }
    >
      {d && <DataTable columns={cols} rows={rows} rowKey={(x) => x.rowKey} caption="Satisfaction by group" empty="No satisfaction surveys were sent in this range." />}
      {d && d.totals.responses > 0 && (
        <Card title="Low ratings">
          <DataTable columns={LOW_COLS} rows={d.low_ratings} rowKey={(x) => x.ticket_id} caption="Low ratings" empty="No low ratings in this range." />
        </Card>
      )}
    </ReportLayout>
  );
}
