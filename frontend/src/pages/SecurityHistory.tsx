import { useQuery } from "@tanstack/react-query";
import { SECURITY_CHECK_LABEL, SETTING_CHECKS, SecurityCheck, SecurityDay, api } from "../api";
import DataTable, { Column } from "../components/DataTable";
import { ErrorState, Skeleton } from "../components/States";
import { fmtDate } from "../format";
import Sparkline from "../rmm/Sparkline";
import { Card } from "../ui";

const DAYS = 90;
const CHECKS: SecurityCheck[] = ["alerts", "os", "silent", "unmanaged", "warranty"];

/** One client's saved counts: the first and latest saved day of the last 90, and the line between.
 * The line includes accepted risks, so accepting a problem does not look like fixing it. */
export default function SecurityHistory({ orgId }: { orgId: string }) {
  const q = useQuery({ queryKey: ["security", "history", orgId], queryFn: () => api<SecurityDay[]>(`/security/history?organization_id=${orgId}&days=${DAYS}`) });
  const days = q.data ?? [];
  const first = days[0];
  const last = days[days.length - 1];
  const value = (d: SecurityDay, k: SecurityCheck) =>
    d[k] === null ? (
      <span className="text-slate-500">Not measured</span>
    ) : (
      <>{d[k]}{!!d.accepted[k] && <span className="ml-1 text-xs text-slate-500">+ {d.accepted[k]} accepted</span>}</>
    );
  const trend = (k: SecurityCheck) => {
    const points = days.flatMap((d) => (d[k] === null ? [] : [{ t: d.day, avg: (d[k] as number) + (d.accepted[k] ?? 0) }]));
    if (points.length < 2) return "—";
    const label = `${SECURITY_CHECK_LABEL[k]}: ${points[0].avg} on ${fmtDate(points[0].t, "UTC")}, ${points[points.length - 1].avg} on ${fmtDate(points[points.length - 1].t, "UTC")}`;
    return <Sparkline points={points} label={label} />;
  };
  const rows = [...CHECKS, ...SETTING_CHECKS.filter((k) => days.some((d) => d[k] !== null))];
  const cols: Column<SecurityCheck>[] = [
    { key: "check", header: "Problem", cell: (k) => SECURITY_CHECK_LABEL[k] },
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
          <p className="mt-2 text-sm text-slate-500">The line includes accepted risks, so it only drops when a problem is gone. Days that were not measured are left out.</p>
        </>
      )}
    </Card>
  );
}
