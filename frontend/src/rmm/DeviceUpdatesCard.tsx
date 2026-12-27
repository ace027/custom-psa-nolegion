import { useMutation, useQuery } from "@tanstack/react-query";
import { ApiError } from "../api";
import { EmptyState, ErrorState, Skeleton } from "../components/States";
import StatusBadge from "../components/StatusBadge";
import { fmtRelative } from "../format";
import { Button, Card, ErrorMsg, fmt } from "../ui";
import { rmmGet, rmmPost } from "./api";
import { CLASS_LABEL, SEVERITY, STATE, updateId, type DeviceUpdates } from "./patching";
import RmmErrorBanner, { isRmmError } from "./RmmErrorBanner";

const SOURCES: [string, string][] = [["windows", "Windows"], ["winget", "Apps"]];

/** What one Windows device is missing. */
export default function DeviceUpdatesCard({ deviceId, canScan }: { deviceId: string; canScan: boolean }) {
  const path = `devices/${encodeURIComponent(deviceId)}`;
  const q = useQuery({ queryKey: ["rmm", "patching", "device", deviceId], queryFn: () => rmmGet<DeviceUpdates>(`${path}/updates`), retry: false });
  const scan = useMutation({ mutationFn: () => rmmPost<{ cmd_id: string }>(`${path}/update-scan`) });
  const old = q.error instanceof ApiError && q.error.status === 404; // the page already has the device, so the route is missing
  const { scans = [], updates = [] } = q.data ?? {};
  return (
    <Card title="Missing updates">
      {q.isLoading ? <Skeleton /> : old ? (
        <EmptyState message="This RMM version does not list missing updates." />
      ) : q.error ? (
        isRmmError(q.error) ? <RmmErrorBanner error={q.error} /> : <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <>
          <ul className="text-sm">
            {SOURCES.map(([source, label]) => {
              const s = scans.find((x) => x.source === source);
              return (
                <li key={source} className="flex flex-wrap items-center gap-2 py-0.5">
                  <span className="font-medium">{label}</span>
                  {s?.scanned_at ? <span className="text-slate-600" title={fmt(s.scanned_at)}>checked {fmtRelative(s.scanned_at)}</span> : <span className="text-slate-600">never checked, so what is missing is not known</span>}
                  {s?.error && <span className="break-words text-red-700">Last check failed: {s.error}</span>}
                  {s?.restart_required && <StatusBadge tone="warning">Restart needed</StatusBadge>}
                  {s?.truncated && <span className="text-slate-600">More are missing than listed.</span>}
                </li>
              );
            })}
          </ul>
          {updates.length > 0 ? (
            <ul className="mt-2 max-h-96 divide-y divide-slate-100 overflow-y-auto text-sm">
              {updates.map((u) => (
                <li key={updateId(u)} className="flex flex-wrap items-center gap-2 py-1.5">
                  <span className="min-w-0 break-words">{u.title}</span>
                  <span className="text-slate-500">
                    {CLASS_LABEL[u.classification] ?? u.classification}
                    {u.available_version && ` · ${u.installed_version ? `${u.installed_version} to ` : ""}${u.available_version}`}
                  </span>
                  {u.severity && SEVERITY[u.severity] && <StatusBadge tone={SEVERITY[u.severity].tone}>{SEVERITY[u.severity].label}</StatusBadge>}
                  {u.state && STATE[u.state] && <StatusBadge tone={STATE[u.state].tone}>{STATE[u.state].label}</StatusBadge>}
                </li>
              ))}
            </ul>
          ) : (
            SOURCES.every(([source]) => scans.some((s) => s.source === source && s.scanned_at)) && <EmptyState message="Nothing is missing." />
          )}
          {canScan && <Button type="button" variant="secondary" className="mt-2" disabled={scan.isPending} onClick={() => scan.mutate()}>Check for updates</Button>}
          {scan.isSuccess && <p role="status" className="mt-2 text-sm text-green-800">Check requested. Results can take several minutes.</p>}
          <RmmErrorBanner error={scan.error} />
          {scan.error instanceof ApiError && scan.error.status === 429 ? (
            <p role="alert" className="mt-2 text-sm text-red-700">A check was requested less than a minute ago. Try again shortly.</p>
          ) : scan.error && !isRmmError(scan.error) && <ErrorMsg error={scan.error} />}
        </>
      )}
    </Card>
  );
}
