import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { QuoteReportRow, reportsApi } from "../../api";
import DataTable, { Column } from "../../components/DataTable";
import Money from "../../components/Money";
import ReportLayout, { ReportPeriod, STICKY, pct, periodLabel, useReportRange } from "./ReportLayout";

const monthLabel = (m: string) => (m === "Total" ? m : format(new Date(`${m}-01T00:00:00`), "MMM yyyy"));

const cols: Column<QuoteReportRow>[] = [
  { key: "month", header: "Month sent", className: STICKY, cell: (r) => <span className={r.month === "Total" ? "font-semibold" : ""}>{monthLabel(r.month)}</span> },
  { key: "sent", header: "Sent", numeric: true, cell: (r) => r.sent },
  { key: "open", header: "Open", numeric: true, cell: (r) => r.open },
  { key: "accepted", header: "Accepted", numeric: true, cell: (r) => r.accepted },
  { key: "declined", header: "Declined", numeric: true, cell: (r) => r.declined },
  { key: "expired", header: "Expired", numeric: true, cell: (r) => r.expired },
  { key: "withdrawn", header: "Withdrawn", numeric: true, cell: (r) => r.withdrawn },
  {
    key: "win",
    header: "Win rate",
    numeric: true,
    cell: (r) => (
      <>
        <div>{pct(r.win_bp)}</div>
        <div className="text-xs text-slate-500">of {r.accepted + r.declined + r.expired}</div>
      </>
    ),
  },
  { key: "days", header: "Days to answer", numeric: true, cell: (r) => r.median_days ?? "—" },
  { key: "open_value", header: "Open per month", numeric: true, cell: (r) => <Money cents={r.open_cents} /> },
  { key: "won_value", header: "Won per month", numeric: true, cell: (r) => <Money cents={r.accepted_cents} /> },
];

export default function QuoteReport() {
  const r = useReportRange();
  const { from, to } = r.range;
  const q = useQuery({ queryKey: ["report", "quotes", from, to], queryFn: () => reportsApi.quotes({ from, to }), placeholderData: keepPreviousData });
  const d = q.data;
  return (
    <ReportLayout
      title="Quote report"
      subtitle={`Quotes sent ${periodLabel(from, to)}`}
      csv={reportsApi.quotesCsv({ from, to })}
      q={q}
      activeCount={r.activeCount}
      onReset={r.reset}
      filterError={r.error}
      note="Win rate is accepted out of accepted, declined and expired quotes. Withdrawn quotes were cancelled or replaced while still valid. Days to answer is the middle quote. Values are monthly prices; a repriced agreement counts only the change in price."
      filters={<ReportPeriod r={r} />}
    >
      {d && <DataTable columns={cols} rows={d.rows.length ? [...d.rows, d.totals] : []} rowKey={(x) => x.month} caption="Quotes by month sent" empty="No quotes were sent in this period." />}
    </ReportLayout>
  );
}
