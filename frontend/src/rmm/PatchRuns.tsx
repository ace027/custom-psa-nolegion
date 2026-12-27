import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ApiError } from "../api";
import DataTable, { Column } from "../components/DataTable";
import { EmptyState, ErrorState, Skeleton } from "../components/States";
import StatusBadge from "../components/StatusBadge";
import { fmtDateTime } from "../format";
import { Button, Card } from "../ui";
import { rmmGet } from "./api";
import { OUTCOME, RESTART, RUN_STATUS, updateId, type PatchRun, type PatchRunDetail } from "./patching";
import RmmErrorBanner, { isRmmError } from "./RmmErrorBanner";
import type { RmmPage } from "./types";

/** The outcome of each update in one installation. */
function RunDetail({ run, onClose }: { run: PatchRun; onClose: () => void }) {
  const q = useQuery({ queryKey: ["rmm", "patching", "run", run.id], queryFn: () => rmmGet<PatchRunDetail>(`patch-runs/${encodeURIComponent(run.id)}`) });
  const updates = q.data?.updates ?? [];
  return (
    <Card title={`${run.hostname}, ${fmtDateTime(run.window_starts_at)}`}>
      {run.error && <p className="break-words text-sm text-red-700">{run.error}</p>}
      {q.isLoading ? <Skeleton /> : q.error ? (
        isRmmError(q.error) ? <RmmErrorBanner error={q.error} /> : <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : updates.length === 0 ? <EmptyState message="No updates were part of this. The device was only due for a restart." /> : (
        <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto text-sm">
          {updates.map((u) => (
            <li key={updateId(u)} className="flex flex-wrap items-center gap-2 py-1.5">
              <span className="min-w-0 break-words">{u.title}</span>
              <StatusBadge tone={u.outcome ? (OUTCOME[u.outcome]?.tone ?? "neutral") : "neutral"}>{u.outcome ? (OUTCOME[u.outcome]?.label ?? u.outcome) : "Not reported"}</StatusBadge>
              {u.error && <span className="min-w-0 break-words text-red-700">{u.error}</span>}
            </li>
          ))}
        </ul>
      )}
      <Button type="button" variant="secondary" className="mt-2 min-h-11 sm:min-h-0" onClick={onClose}>Close</Button>
    </Card>
  );
}

/** What was installed at a client, newest first: one row per device and maintenance window. */
export default function PatchRuns({ clientId, clientName }: { clientId: string; clientName: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const q = useInfiniteQuery({
    queryKey: ["rmm", "patching", "runs", clientId],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => rmmGet<RmmPage<PatchRun>>(`clients/${encodeURIComponent(clientId)}/patch-runs`, { cursor: pageParam, limit: "50" }),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    retry: false,
  });
  const rows = q.data?.pages.flatMap((p) => p.items) ?? [];
  const shown = rows.find((r) => r.id === open);
  const columns: Column<PatchRun>[] = [
    { key: "device", header: "Device", cell: (r) => <Link className="text-blue-700 hover:underline" to={`/rmm/devices/${r.device_id}`}>{r.hostname}</Link> },
    { key: "status", header: "Result", cell: (r) => <StatusBadge tone={RUN_STATUS[r.status]?.tone ?? "neutral"}>{RUN_STATUS[r.status]?.label ?? r.status}</StatusBadge> },
    { key: "installed", header: "Installed", numeric: true, cell: (r) => `${r.installed_count} of ${r.update_count}` },
    { key: "failed", header: "Failed", numeric: true, cell: (r) => r.failed_count },
    { key: "restart", header: "Restart", cell: (r) => (r.restart ? (RESTART[r.restart] ?? r.restart) : "—") },
    { key: "window", header: "Window", cell: (r) => fmtDateTime(r.window_starts_at) },
    { key: "error", header: "Problem", cell: (r) => r.error ?? "—" },
    { key: "more", header: "Details", cell: (r) => <Button type="button" variant="secondary" aria-label={`Show updates on ${r.hostname}, ${fmtDateTime(r.window_starts_at)}`} onClick={() => setOpen(r.id)}>Show updates</Button> },
  ];
  if (q.error instanceof ApiError && q.error.status === 404) return <EmptyState message="This RMM version does not install updates." />; // the client is known, so the route is missing
  if (q.error && !q.data) return isRmmError(q.error) ? <RmmErrorBanner error={q.error} /> : <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return (
    <>
      {shown && <RunDetail key={shown.id} run={shown} onClose={() => setOpen(null)} />}
      <DataTable caption={`Installations at ${clientName}`} columns={columns} rows={rows} rowKey={(r) => r.id} loading={q.isLoading} empty={`Nothing has been installed at ${clientName} yet.`} />
      {q.hasNextPage && <Button type="button" variant="secondary" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>{q.isFetchingNextPage ? "Loading…" : "Load more"}</Button>}
    </>
  );
}
