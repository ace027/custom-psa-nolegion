import { useQuery } from "@tanstack/react-query";
import { SECURITY_CHECK_LABEL, SETTING_CHECKS, SecurityCheck, SecurityDay, api } from "../api";
import DataTable, { Column } from "../components/DataTable";
import { ErrorState, Skeleton } from "../components/States";
import { fmtDate } from "../format";
import Sparkline from "../rmm/Sparkline";
import { Card } from "../ui";

const DAYS = 90;
const NUMBERS = { score: "Score", coverage: "Share of checks measured (%)" };
type Row = SecurityCheck | keyof typeof NUMBERS;
const isNumber = (k: Row): k is keyof typeof NUMBERS => k in NUMBERS;
const CHECKS: SecurityCheck[] = ["alerts", "os", "silent", "unmanaged", "warranty"];

/** One client's saved counts: the first and latest saved day of the last 90, and the line between.
 * The line includes accepted risks, so accepting a problem does not look like fixing it. */
export default function SecurityHistory({ orgId }: { orgId: string }) {
  const q = useQuery({ queryKey: ["security", "history", orgId], queryFn: () => api<SecurityDay[]>(`/security/history?organization_id=${orgId}&days=${DAYS}`) });
  const days = q.data ?? [];
  const first = days[0];
  const last = days[days.length - 1];
  const name = (k: Row) => (isNumber(k) ? NUMBERS[k] : SECURITY_CHECK_LABEL[k]);
  const accepted = (d: SecurityDay, k: Row) => (isNumber(k) ? 0 : (d.accepted[k] ?? 0));
  const value = (d: SecurityDay, k: Row) =>
    d[k] === null ? (
      <span className="text-slate-500">Not measured</span>
    ) : (
      <>{d[k]}{!!accepted(d, k) && <span className="ml-1 text-xs text-slate-500">+ {accepted(d, k)} accepted</span>}</>
    );
  const trend = (k: Row) => {
    const points = days.flatMap((d) => (d[k] === null ? [] : [{ t: d.day, avg: (d[k] as number) + accepted(d, k) }]));
    if (points.length < 2) return "—";
    const label = `${name(k)}: ${points[0].avg} on ${fmtDate(points[0].t, "UTC")}, ${points[points.length - 1].avg} on ${fmtDate(points[points.length - 1].t, "UTC")}`;
    return <Sparkline points={points} label={label} />;
  };
  const rows: Row[] = [...(days.some((d) => d.coverage !== null) ? (["score", "coverage"] as const) : []), ...CHECKS, ...SETTING_CHECKS.filter((k) => days.some((d) => d[k] !== null))];
  const cols: Column<Row>[] = [
    { key: "check", header: "Problem", cell: name },
    { key: "first", header: fmtDate(first?.day, "UTC"), numeric: true, cell: (k) => value(first, k) },
    { key: "last", header: fmtDate(last?.day, "UTC"), numeric: true, cell: (k) => value(last, k) },
    { key: "trend", header: "Trend", cell: trend },
  ];
  return (
    <Card title={`History, last ${DAYS} days`}>
      {q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : q.isLoading ? (
        <Skeleton lines={3} />
      ) : days.length < 2 ? (
        <p className="text-sm text-slate-600">Counts are saved once a day. The trend shows here after the second day.</p>
      ) : (
        <>
          <DataTable caption="Security history" columns={cols} rows={rows} rowKey={(k) => k} />
          <p className="mt-2 text-sm text-slate-500">The lines include accepted risks, so a problem line only drops when a problem is gone. A higher score is better, but compare scores only when a similar share was measured. Days that were not measured are left out.</p>
        </>
      )}
    </Card>
  );
}
