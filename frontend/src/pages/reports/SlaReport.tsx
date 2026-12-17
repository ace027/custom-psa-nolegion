import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { SlaClock, SlaGroup, SlaRow, reportsApi } from "../../api";
import DataTable, { Column } from "../../components/DataTable";
import { Button, ErrorMsg, Field, inputCls } from "../../ui";
import ReportLayout, { ReportPeriod, STICKY, dur, pct, periodLabel, useReportRange } from "./ReportLayout";

/** Loading and error (with Retry) status for a query; used by the dashboards. */
export function QueryStatus({ q }: { q: { isLoading: boolean; error: unknown; refetch: () => unknown } }) {
  return (
    <>
      {q.isLoading && <p role="status" className="my-2 text-sm text-slate-500">Loading...</p>}
      {q.error != null && (
        <div className="flex flex-wrap items-center gap-2">
          <ErrorMsg error={q.error} />
          <Button type="button" variant="secondary" onClick={() => q.refetch()}>Retry</Button>
        </div>
      )}
    </>
  );
}

const GROUPS: { value: SlaGroup; label: string }[] = [
  { value: "priority", label: "Priority" },
  { value: "organization", label: "Client" },
  { value: "assignee", label: "Assignee" },
];

type Row = SlaRow & { rowKey: string };

const met = (c: SlaClock) => (
  <>
    <div>{pct(c.met_bp)}</div>
    <div className="text-xs text-slate-500">of {c.met + c.breached}</div>
  </>
);

export default function SlaReport() {
  const r = useReportRange();
  const group = (GROUPS.find((g) => g.value === r.u.group)?.value ?? "priority") as SlaGroup;
  const { from, to } = r.range;
  const q = useQuery({ queryKey: ["report", "sla", from, to, group], queryFn: () => reportsApi.sla({ from, to, group }), placeholderData: keepPreviousData });
  const d = q.data;
  const clock = (name: string, pick: (x: Row) => SlaClock): Column<Row>[] => [
    { key: `${name}-met`, header: `${name} met`, numeric: true, cell: (x) => met(pick(x)) },
    { key: `${name}-breached`, header: `${name} breached`, numeric: true, cell: (x) => pick(x).breached },
    { key: `${name}-pending`, header: `${name} pending`, numeric: true, cell: (x) => pick(x).pending },
    { key: `${name}-p50`, header: `${name} p50`, numeric: true, cell: (x) => dur(pick(x).p50_minutes) },
    { key: `${name}-p90`, header: `${name} p90`, numeric: true, cell: (x) => dur(pick(x).p90_minutes) },
  ];
  const cols: Column<Row>[] = [
    { key: "group", header: GROUPS.find((g) => g.value === group)?.label ?? "Priority", className: STICKY, cell: (x) => <span className={x.rowKey === "total" ? "font-semibold" : ""}>{x.label}</span> },
    { key: "n", header: "Tickets", numeric: true, cell: (x) => x.n },
    ...clock("First response", (x) => x.first_response),
    ...clock("Resolution", (x) => x.resolution),
  ];
  const rows: Row[] = d && d.rows.length > 0
    ? [...d.rows.map((x) => ({ ...x, rowKey: String(x.key ?? x.label) })), { key: null, label: "Total", ...d.totals, rowKey: "total" }]
    : [];
  return (
    <ReportLayout
      title="SLA report"
      subtitle={`Tickets created ${periodLabel(from, to)}`}
      csv={reportsApi.csv("sla", { from, to, group })}
      q={q}
      activeCount={r.activeCount}
      onReset={r.reset}
      filterError={r.error}
      note="Percentages count met and breached tickets only; pending tickets and tickets with no SLA are excluded. Durations are business time (p50 is the middle ticket, p90 the slowest tenth)."
      filters={
        <>
          <ReportPeriod r={r} />
          <Field label="Group by">
            <select className={inputCls} value={group} onChange={(e) => r.set({ group: e.target.value === "priority" ? "" : e.target.value })}>
              {GROUPS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
            </select>
          </Field>
        </>
      }
    >
      {d && <DataTable columns={cols} rows={rows} rowKey={(x) => x.rowKey} caption="SLA performance by group" empty="No tickets were created in this range." />}
    </ReportLayout>
  );
}
