import { useQuery } from "@tanstack/react-query";
import { PortalMe, PortalSecurity, PortalSecurityReport, api } from "../api";
import DataTable, { Column } from "../components/DataTable";
import PageHeader from "../components/PageHeader";
import { ErrorState, Skeleton } from "../components/States";
import StatusBadge from "../components/StatusBadge";
import usePhone from "../components/usePhone";
import { Card, StatTile } from "../ui";
import DownloadButton from "./DownloadButton";
import { SupportLine } from "./InvoicesPage";
import { pDate } from "./portalFormat";

type Check = PortalSecurity["checks"][number];

const problems = (c: Check) => (c.problems === null ? <span className="text-slate-500">Not measured</span> : c.problems ? <StatusBadge tone="warning">{c.problems}</StatusBadge> : 0);

const columns: Column<Check>[] = [
  { key: "check", header: "Problem", cell: (c) => <span className="whitespace-normal">{c.label}</span> },
  { key: "problems", header: "Devices", numeric: true, cell: problems },
  { key: "accepted", header: "Accepted for now", numeric: true, cell: (c) => c.accepted },
  { key: "unknown", header: "Could not be checked", numeric: true, cell: (c) => c.not_measured ?? "—" },
];

function Reports({ zone }: { zone: string }) {
  const q = useQuery({ queryKey: ["portal", "security", "reports"], queryFn: () => api<PortalSecurityReport[]>("/portal/security/reports") });
  return (
    <Card title="Reports">
      {q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : !q.data ? (
        <Skeleton lines={2} />
      ) : q.data.length ? (
        <ul className="divide-y divide-slate-100">
          {q.data.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span>{pDate(r.created_at, zone)}{r.score !== null && <span className="ml-2 text-slate-500">Score {r.score}</span>}</span>
              <DownloadButton url={`/api/v1/portal/security/reports/${r.id}/pdf`} filename="Security-report.pdf" label="Download PDF" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">No reports yet.</p>
      )}
    </Card>
  );
}

export default function Security({ me }: { me: PortalMe }) {
  const q = useQuery({ queryKey: ["portal", "security"], queryFn: () => api<PortalSecurity>("/portal/security") });
  const phone = usePhone();
  const d = q.data;
  return (
    <div className="space-y-4">
      <PageHeader title="Security" subtitle={d?.as_of && !!d.devices && `Measured ${pDate(d.as_of, me.timezone)}`} />
      {q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : !d ? (
        <Skeleton lines={5} />
      ) : (
        <>
          {!d.devices && <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">We have no devices on record for you yet, so nothing is measured.</p>}
          {d.out_of_date && !!d.devices && <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">These numbers are old. They do not show how your devices are today.</p>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatTile value={d.devices} label="Devices" />
            <StatTile value={d.score ?? "—"} label={d.score === null ? "Score (too little measured)" : "Score out of 100"} />
            <StatTile value={d.coverage === null ? "—" : `${d.coverage} %`} label="Of the score measured" />
          </div>
          <p className="text-sm text-slate-500">
            The score is the share of checked settings that are in order, and important settings count more. There is no score when less than {d.min_coverage} % could be measured. It is our own measurement, not an independent audit or a certificate.
          </p>
          {phone ? (
            <ul className="space-y-2">
              {d.checks.map((c) => (
                <li key={c.check} className="rounded-xl border border-slate-200 bg-surface p-3 text-sm">
                  <div className="flex items-start justify-between gap-3"><span className="font-semibold">{c.label}</span>{problems(c)}</div>
                  <div className="text-slate-500">{[c.not_measured && `${c.not_measured} could not be checked`, c.accepted && `${c.accepted} accepted for now`].filter(Boolean).join(" · ")}</div>
                </li>
              ))}
            </ul>
          ) : (
            <DataTable caption="Security checks" columns={columns} rows={d.checks} rowKey={(c) => c.check} />
          )}
          <Card title="What we do not measure">
            <p className="text-sm text-slate-600">Nothing on this page checks these, so a zero above does not mean they are fine.</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
              {d.not_measured.map((x) => <li key={x}>{x}</li>)}
            </ul>
          </Card>
          <Reports zone={me.timezone} />
          <SupportLine lead="Questions about these results?" tail=" and we will go through them with you" />
        </>
      )}
    </div>
  );
}
