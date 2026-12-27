import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ApiError } from "../../api";
import { can, useMe } from "../../auth";
import ConfirmInline from "../../components/ConfirmInline";
import PageHeader from "../../components/PageHeader";
import { EmptyState, ErrorState, Skeleton } from "../../components/States";
import StatusBadge, { Tone } from "../../components/StatusBadge";
import { getDevicePsa, getRmmContext, rmmGet, rmmPost } from "../../rmm/api";
import ActionDialog from "../../rmm/ActionDialog";
import DeviceUpdatesCard from "../../rmm/DeviceUpdatesCard";
import { fetchRecording, saveRecording } from "../../rmm/asciicast";
import { useRmmLive } from "../../rmm/live";
import RecordingPlayer from "../../rmm/RecordingPlayer";
import RmmErrorBanner, { isRmmError } from "../../rmm/RmmErrorBanner";
import RmmShell from "../../rmm/RmmShell";
import RmmTools from "../../rmm/RmmTools";
import ShellDialog, { rmmStatusQuery } from "../../rmm/ShellDialog";
import Sparkline from "../../rmm/Sparkline";
import { SHELL_OPEN_ACTION, type ActionRun, type CatalogItem, type RmmAuditItem, type RmmDeviceDetail, type RmmEvent, type RmmMetrics, type RmmPage, type RunItem, type RunStatus } from "../../rmm/types";
import { Button, Card, ErrorMsg, fmt, fmtBytes } from "../../ui";
import { deviceStatus, isGone } from "./RmmDevices";

// Metric names the agent reports (custom-rmm rmm-proto telemetry.rs). disk.free_bytes:<mount> and
// uptime_s are left out: the metrics API only accepts [a-z0-9_.] names, so a mount cannot be asked for.
const pct = (n: number) => `${n.toFixed(1)}%`;
const METRICS: { name: string; label: string; format: (n: number) => string }[] = [
  { name: "cpu.usage_pct", label: "CPU usage", format: pct },
  { name: "mem.used_bytes", label: "Memory used", format: fmtBytes },
];

const POLL_MS = 5_000;
const POLL_MAX_MS = 10 * 60_000;
const RUN_TONE: Record<RunStatus, Tone> = { queued: "info", succeeded: "success", failed: "danger", rolled_back: "warning", rejected: "danger", expired: "neutral" };
const runLabel = (s: string): string => { const t = s.replace("_", " "); return t[0].toUpperCase() + t.slice(1); };

// The RMM sends "hidden": true in place of registry data to anyone but an admin.
const showHidden = (_: string, v: unknown) => {
  if (typeof v !== "object" || v === null || (v as { hidden?: unknown }).hidden !== true) return v;
  const { hidden: _hidden, ...rest } = v as Record<string, unknown>;
  return { ...rest, data: "hidden, admins only" };
};
const brief = (v: unknown): string => (v == null ? "—" : typeof v === "string" ? v : JSON.stringify(v, showHidden));

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap gap-x-2 py-1 text-sm">
      <dt className="w-full shrink-0 text-slate-500 sm:w-40">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

const sessionOf = (a: RmmAuditItem): string | null => {
  const sid = (a.detail as { session_id?: unknown } | null)?.session_id;
  return typeof sid === "string" ? sid : null;
};
/** A live tools session has no terminal to record; its changes are in the audit. */
const isTools = (a: RmmAuditItem) => (a.detail as { shell?: unknown } | null)?.shell === "tools";

function RunRow({ run, title }: { run: RunItem; title: string }) {
  const [open, setOpen] = useState(false);
  const detail = useQuery({ queryKey: ["rmm", "run", run.cmd_id], enabled: open, queryFn: () => rmmGet<ActionRun>(`action-runs/${run.cmd_id}`) });
  const stages = Array.isArray(detail.data?.stages) ? detail.data!.stages! : [];
  const reason = detail.data?.reason ?? run.reason;
  return (
    <li className="py-1.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <button type="button" className="font-medium text-blue-700 hover:underline" aria-expanded={open} onClick={() => setOpen(!open)}>{title}</button>
        <StatusBadge tone={RUN_TONE[run.status] ?? "neutral"}>{runLabel(run.status)}</StatusBadge>
        <span className="text-slate-500">{fmt(run.created_at)}</span>
      </div>
      {open && (
        <div className="mt-1 pl-2 text-slate-600">
          {detail.isLoading ? <Skeleton lines={1} /> : detail.error ? <ErrorState error={detail.error} onRetry={() => detail.refetch()} /> : (
            <>
              {reason && <p>Reason: {reason}</p>}
              {stages.length === 0 ? <p>No stage details yet.</p> : (
                <ul>
                  {stages.map((s, i) => <li key={i}>{s.stage}: {s.ok ? "ok" : "failed"}{s.detail ? ` (${s.detail})` : ""}</li>)}
                </ul>
              )}
              {detail.data?.finished_at && <p>Finished {fmt(detail.data.finished_at)}</p>}
            </>
          )}
        </div>
      )}
    </li>
  );
}

function MetricRow({ deviceId, metric }: { deviceId: string; metric: (typeof METRICS)[number] }) {
  const q = useQuery({
    queryKey: ["rmm", "metrics", deviceId, metric.name],
    queryFn: () => {
      const to = new Date();
      return rmmGet<RmmMetrics>(`devices/${deviceId}/metrics`, { metric: metric.name, from: new Date(to.getTime() - 86_400_000).toISOString(), to: to.toISOString() });
    },
  });
  const pts = q.data?.points ?? [];
  return (
    <li className="py-2">
      <h3 className="text-sm font-medium">{metric.label}</h3>
      {q.isLoading ? (
        <Skeleton lines={1} />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : pts.length === 0 ? (
        <p className="text-sm text-slate-500">No data in the last 24 hours</p>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Sparkline points={pts} label={`${metric.label}, last 24 hours`} />
          <span className="text-sm tabular-nums text-slate-600">
            min {metric.format(Math.min(...pts.map((p) => p.min)))} · avg {metric.format(pts.reduce((a, p) => a + p.avg, 0) / pts.length)} · max {metric.format(Math.max(...pts.map((p) => p.max)))}
          </span>
        </div>
      )}
    </li>
  );
}

// Keyed by id: merge and its links move between devices on this route, and no confirm, error or shell may follow.
export default function RmmDevice() {
  const { id = "" } = useParams();
  return <DevicePage key={id} id={id} />;
}

function DevicePage({ id }: { id: string }) {
  useRmmLive();
  // Polled: a heartbeat that only moves agent.last_seen sends no webhook, so no stream event.
  // Only once loaded: a refetch with no data would flash the skeleton over the error or 404 page.
  const dev = useQuery({ queryKey: ["rmm", "device", id], queryFn: () => rmmGet<RmmDeviceDetail>(`devices/${id}`), retry: false, refetchInterval: (q) => (q.state.data ? 10_000 : false) });
  const ctx = useQuery({ queryKey: ["rmm", "context"], queryFn: getRmmContext });
  const psa = useQuery({ queryKey: ["rmm", "psa", id], queryFn: () => getDevicePsa(id) });
  const events = useInfiniteQuery({
    queryKey: ["rmm", "events", id],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => rmmGet<RmmPage<RmmEvent>>(`devices/${id}/events`, { cursor: pageParam, limit: "50" }),
    getNextPageParam: (l) => l.next_cursor ?? undefined,
  });
  const d = dev.data;
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [confirm, setConfirm] = useState<"reject" | "revoke" | "merge" | "remove" | null>(null);
  const navigate = useNavigate();
  const act = useMutation({
    mutationFn: (path: string) => rmmPost<{ device_id: string } | undefined>(path),
    onSettled: () => { setConfirm(null); qc.invalidateQueries({ queryKey: ["rmm", "device", id] }); },
  });
  const canAct = can(me, "rmm:act");
  // A held re-enrollment has an original to merge into; a merged device points at where it went.
  const duplicate = d?.status === "pending_review" || d?.status === "flagged";
  const otherId = (duplicate ? d?.possible_clone_of : d?.status === "merged" ? d.merged_into : null) ?? null;
  const other = useQuery({ queryKey: ["rmm", "device", otherId], enabled: !!otherId, retry: false, queryFn: () => rmmGet<RmmDeviceDetail>(`devices/${otherId}`) });
  const [acting, setActing] = useState(false);
  const pollStart = useRef<number | null>(null);
  const runs = useInfiniteQuery({
    queryKey: ["rmm", "runs", id, d?.client_id],
    initialPageParam: undefined as string | undefined,
    // The RMM requires client_id with device_id.
    enabled: !!d?.client_id,
    queryFn: ({ pageParam }) => rmmGet<RmmPage<RunItem>>("action-runs", { client_id: d!.client_id, device_id: id, cursor: pageParam, limit: "20" }),
    getNextPageParam: (l) => l.next_cursor ?? undefined,
    // Poll every 5 s while any run is queued, for at most 10 minutes from the first poll.
    refetchInterval: (query) => {
      if (!query.state.data?.pages.some((p) => p.items.some((r) => r.status === "queued"))) { pollStart.current = null; return false; }
      pollStart.current ??= Date.now();
      return Date.now() - pollStart.current < POLL_MAX_MS ? POLL_MS : false;
    },
  });
  const catalog = useQuery({ queryKey: ["rmm", "catalog"], enabled: canAct, queryFn: () => rmmGet<CatalogItem[]>("catalog") });
  const titles = new Map((catalog.data ?? []).map((c) => [c.content_id, c.title]));
  const runRows = runs.data?.pages.flatMap((p) => p.items) ?? [];
  const scan = useMutation({ mutationFn: () => rmmPost<{ cmd_id: string }>(`devices/${id}/inventory-scan`) });
  const [shellDialog, setShellDialog] = useState<"shell" | "tools" | null>(null);
  const [session, setSession] = useState<{ session_id: string; ws_url: string } | null>(null);
  const [tools, setTools] = useState<typeof session>(null);
  const rmmStatus = useQuery({ ...rmmStatusQuery, enabled: !!session || !!tools });
  // The audit has no agent filter, so this pages through the client's shell.open rows and keeps this device's.
  const shells = useInfiniteQuery({
    queryKey: ["rmm", "shell-sessions", d?.client_id],
    enabled: !!d?.agent,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => rmmGet<RmmPage<RmmAuditItem>>("audit", { client_id: d!.client_id, action: SHELL_OPEN_ACTION, cursor: pageParam, limit: "100" }),
    getNextPageParam: (l) => l.next_cursor ?? undefined,
  });
  const recording = useMutation({ mutationFn: async (sid: string) => saveRecording(sid, await fetchRecording(sid)) });
  const [playing, setPlaying] = useState<string | null>(null);
  const audit = useInfiniteQuery({
    queryKey: ["rmm", "audit", d?.client_id],
    enabled: !!d,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => rmmGet<RmmPage<RmmAuditItem>>("audit", { client_id: d!.client_id, cursor: pageParam, limit: "100" }),
    getNextPageParam: (l) => l.next_cursor ?? undefined,
  });

  if (dev.error instanceof ApiError && dev.error.status === 404)
    return (
      <div>
        <PageHeader title="Device not found" breadcrumb={<Link className="text-blue-700 hover:underline" to="/rmm/devices">Devices</Link>} />
        <EmptyState message="The RMM has no device with this id. It may have been removed." />
      </div>
    );
  // A failed background refetch keeps the page: replacing it would close an open shell or dialog.
  if (dev.error && !d)
    return (
      <div>
        <PageHeader title="Device" breadcrumb={<Link className="text-blue-700 hover:underline" to="/rmm/devices">Devices</Link>} />
        <RmmErrorBanner error={dev.error} />
        {!isRmmError(dev.error) && <ErrorState error={dev.error} onRetry={() => dev.refetch()} />}
      </div>
    );
  if (!d)
    return (
      <div>
        <PageHeader title="Device" />
        <Skeleton lines={4} />
      </div>
    );

  const client = ctx.data?.clients.find((c) => c.rmm_client_id === d.client_id);
  const site = client?.sites.find((s) => s.rmm_site_id === d.site_id);
  const st = deviceStatus(d);
  const gone = isGone(d); // merged or removed: history only, no actions
  const live = !gone && !!d.agent && d.agent.status !== "revoked"; // a revoked agent cannot be reached, so no shell, action or second revoke
  const isAdmin = can(me, "rmm:admin");
  const canSystem = can(me, "rmm:shell_system");
  const canShell = live && canAct && (canSystem || d.os_family.toLowerCase() === "windows"); // elsewhere every shell has full access
  const canTools = live && canAct && canSystem && d.os_family.toLowerCase() === "windows"; // always with full access
  const canMerge = isAdmin && duplicate && !!otherId;
  const canRemove = isAdmin && d.status === "active" && (!!d.offline_since || !live);
  const otherLink = other.data && <Link className="text-blue-700 hover:underline" to={`/rmm/devices/${otherId}`}>{other.data.hostname}</Link>;
  // The device leaves this page's place in the list, so refresh what names it and move on.
  const retire = (action: "merge" | "archive") =>
    act.mutate(`devices/${d.id}/${action}`, {
      onSuccess: (res) => {
        for (const queryKey of [["rmm", "devices"], ["rmm", "psa"], ...(res ? [["rmm", "device", res.device_id]] : [])]) qc.invalidateQueries({ queryKey });
        if (res) navigate(`/rmm/devices/${res.device_id}`, { replace: true });
        else navigate("/rmm/devices");
      },
    });
  const auditRows = (audit.data?.pages.flatMap((p) => p.items) ?? []).filter((a) => a.target != null && ([d.id, `device:${d.id}`, d.agent?.id, d.agent && `agent:${d.agent.id}`].includes(a.target)));
  const shellRows = d.agent ? (shells.data?.pages.flatMap((p) => p.items) ?? []).filter((a) => a.action === SHELL_OPEN_ACTION && a.target === `agent:${d.agent!.id}` && sessionOf(a)) : [];
  const eventRows = events.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title={d.hostname}
        subtitle={[d.os_family, d.os_version].filter(Boolean).join(" ")}
        breadcrumb={<Link className="text-blue-700 hover:underline" to="/rmm/devices">Devices</Link>}
      />

      <Card title="Summary">
        <dl>
          <Row label="Status"><StatusBadge tone={st.tone}>{st.label}</StatusBadge></Row>
          <Row label="Offline since">{d.offline_since ? fmt(d.offline_since) : gone ? "—" : "Online"}</Row>
          <Row label="Agent">{d.agent ? `Version ${d.agent.version}, ${d.agent.status}${d.agent.last_seen ? `, last seen ${fmt(d.agent.last_seen)}` : ""}` : "No agent"}</Row>
          <Row label="Client">{client?.name ?? "Unlinked"}</Row>
          <Row label="Site">{site?.name ?? "Unlinked"}</Row>
        </dl>
        {duplicate && otherId && <p className="mt-2 text-sm text-amber-800">Possible duplicate of {otherLink ?? "another device"}</p>}
        {d.status === "merged" && (
          <p className="mt-2 text-sm text-slate-700">
            {otherId ? <>Merged into {otherLink ?? <Link className="text-blue-700 hover:underline" to={`/rmm/devices/${otherId}`}>another device</Link>}</> : "Merged into another device"}
          </p>
        )}
        {d.status === "archived" && <p className="mt-2 text-sm text-slate-700">Removed</p>}
        <RmmErrorBanner error={dev.error ?? (gone ? null : act.error)} />
        {dev.error && !isRmmError(dev.error) && <ErrorMsg error={dev.error} />}
        {/* The RMM can commit a merge or archive and still fail on disconnecting the old agent. */}
        {act.error && gone ? (
          <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">The change was made, but the RMM may not have disconnected the old agent.</p>
        ) : act.error && !isRmmError(act.error) && <ErrorMsg error={act.error} />}
        <RmmErrorBanner error={scan.error} />
        {scan.error instanceof ApiError && scan.error.status === 429 ? (
          <p role="alert" className="text-sm text-red-700">A scan was requested recently; try again later</p>
        ) : !isRmmError(scan.error) && <ErrorMsg error={scan.error} />}
        {scan.isSuccess && <p role="status" className="mt-2 text-sm text-green-800">Inventory scan requested.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {d.status === "pending_review" && canAct && <Button type="button" disabled={act.isPending} onClick={() => act.mutate(`devices/${d.id}/approve`)}>Approve</Button>}
          {duplicate && canAct && <Button type="button" variant="danger" disabled={act.isPending} onClick={() => setConfirm("reject")}>Reject</Button>}
          {live && canAct && <Button type="button" onClick={() => setActing(true)}>Run action</Button>}
          {canShell && <Button type="button" variant="secondary" disabled={!!session} onClick={() => setShellDialog("shell")}>Open shell</Button>}
          {canTools && <Button type="button" variant="secondary" disabled={!!tools} onClick={() => setShellDialog("tools")}>Live tools</Button>}
          {canAct && !gone && <Button type="button" variant="secondary" disabled={scan.isPending} onClick={() => scan.mutate()}>Scan inventory</Button>}
          {live && isAdmin && (
            <Button type="button" variant="danger" disabled={act.isPending} onClick={() => setConfirm("revoke")}>Revoke agent</Button>
          )}
          {canMerge && <Button type="button" disabled={act.isPending} onClick={() => setConfirm("merge")}>Merge into the original</Button>}
          {canRemove && <Button type="button" variant="danger" disabled={act.isPending} onClick={() => setConfirm("remove")}>Remove</Button>}
        </div>
        {confirm === "reject" && (
          <div className="mt-3">
            <ConfirmInline danger prompt={`Reject ${d.hostname}? It will not be admitted to the RMM.`} confirmLabel="Reject device" onConfirm={() => act.mutate(`devices/${d.id}/reject`)} onCancel={() => setConfirm(null)} />
          </div>
        )}
        {confirm === "merge" && canMerge && (
          <div className="mt-3">
            <ConfirmInline prompt={`Merge ${d.hostname} into ${other.data?.hostname ?? "the original"}? The original keeps its history, this enrollment becomes its agent, and this entry goes away.`} confirmLabel="Merge devices" onConfirm={() => retire("merge")} onCancel={() => setConfirm(null)} />
          </div>
        )}
        {confirm === "remove" && canRemove && (
          <div className="mt-3">
            <ConfirmInline danger prompt={`Remove ${d.hostname}? It leaves the device list, its agent is revoked and the machine must be enrolled again to come back.`} confirmLabel="Remove device" onConfirm={() => retire("archive")} onCancel={() => setConfirm(null)} />
          </div>
        )}
        {confirm === "revoke" && d.agent && (
          <div className="mt-3">
            <ConfirmInline danger prompt={`Revoke the agent on ${d.hostname}? It will stop reporting until it enrolls again.`} confirmLabel="Revoke agent" onConfirm={() => act.mutate(`agents/${d.agent!.id}/revoke`)} onCancel={() => setConfirm(null)} />
          </div>
        )}
      </Card>

      {session && rmmStatus.data?.ws_base && (
        <RmmShell
          wsBase={rmmStatus.data.ws_base}
          wsUrl={session.ws_url}
          sessionId={session.session_id}
          onClose={() => { setSession(null); qc.invalidateQueries({ queryKey: ["rmm", "shell-sessions", d.client_id] }); }}
        />
      )}

      {tools && rmmStatus.data?.ws_base && (
        <RmmTools
          key={tools.session_id}
          wsBase={rmmStatus.data.ws_base}
          wsUrl={tools.ws_url}
          sessionId={tools.session_id}
          onClose={() => { setTools(null); qc.invalidateQueries({ queryKey: ["rmm", "shell-sessions", d.client_id] }); }}
        />
      )}

      {d.agent && (
        <Card title="Shell sessions">
          <RmmErrorBanner error={recording.error} />
          {recording.error && !isRmmError(recording.error) && <ErrorMsg error={recording.error} />}
          {shells.isLoading ? <Skeleton /> : shells.error ? <ErrorState error={shells.error} onRetry={() => shells.refetch()} /> : shellRows.length === 0 ? (
            <EmptyState message={shells.hasNextPage ? "No shell sessions on this device in the loaded pages. Load more to keep looking." : "No shell sessions on this device."} />
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {shellRows.map((a) => {
                const sid = sessionOf(a)!;
                return (
                  <li key={a.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
                    <span className="text-slate-500">{fmt(a.at)}</span>
                    <span>by {a.actor}</span>
                    <span className="break-all font-mono text-xs text-slate-600">{sid}</span>
                    {isTools(a) ? <span className="text-slate-500 sm:ml-auto">Live tools, no recording</span> : canAct && (
                      <span className="flex flex-wrap gap-2 sm:ml-auto">
                        <Button type="button" variant="secondary" aria-label={`Play recording ${sid}`} onClick={() => setPlaying(sid)}>
                          Play recording
                        </Button>
                        <Button type="button" variant="secondary" aria-label={`Download recording ${sid}`} disabled={recording.isPending} onClick={() => recording.mutate(sid)}>
                          Download recording
                        </Button>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {shells.hasNextPage && (
            <Button type="button" variant="secondary" className="mt-2" disabled={shells.isFetchingNextPage} onClick={() => shells.fetchNextPage()}>Load more sessions</Button>
          )}
        </Card>
      )}

      <Card title="Action runs">
        {runs.isLoading ? <Skeleton /> : runs.error ? <ErrorState error={runs.error} onRetry={() => runs.refetch()} /> : runRows.length === 0 ? (
          <EmptyState message="No action runs for this device." />
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {runRows.map((r) => <RunRow key={r.cmd_id} run={r} title={titles.get(r.definition_content_id) ?? `Action ${r.definition_content_id.slice(0, 8)}`} />)}
          </ul>
        )}
        {runs.hasNextPage && (
          <Button type="button" variant="secondary" className="mt-2" disabled={runs.isFetchingNextPage} onClick={() => runs.fetchNextPage()}>Load more runs</Button>
        )}
      </Card>

      <Card title="Inventory">
        <dl>
          <Row label="CPU">{d.cpu_model ?? "—"}</Row>
          <Row label="Cores">{d.cpu_cores ?? "—"}</Row>
          <Row label="Memory">{fmtBytes(d.ram_bytes)}</Row>
          <Row label="Disk">{d.disk_total_bytes != null ? `${fmtBytes(d.disk_free_bytes)} free of ${fmtBytes(d.disk_total_bytes)}` : "—"}</Row>
          <Row label="Last boot">{fmt(d.last_boot)}</Row>
          <Row label="Inventory taken">{fmt(d.inventory_at)}</Row>
        </dl>
        {d.volumes.length > 0 && (
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {d.volumes.map((v, i) => (
              <li key={v.mount ?? i} className="py-1">
                {v.mount ?? "Volume"}: {fmtBytes(v.free_bytes)} free of {fmtBytes(v.total_bytes)}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {!gone && d.os_family.toLowerCase() === "windows" && <DeviceUpdatesCard deviceId={d.id} canScan={live && canAct} />}

      <Card title="Metrics (last 24 hours)">
        <ul className="divide-y divide-slate-100">
          {METRICS.map((m) => <MetricRow key={m.name} deviceId={d.id} metric={m} />)}
        </ul>
      </Card>

      <Card title="Events">
        {events.isLoading ? <Skeleton /> : events.error ? <ErrorState error={events.error} onRetry={() => events.refetch()} /> : eventRows.length === 0 ? (
          <EmptyState message="No events yet." />
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {eventRows.map((e) => (
              <li key={e.id} className="py-1.5">
                <span className="text-slate-500">{fmt(e.at)}</span> <b className="font-medium">{e.type}</b>
                {(e.before != null || e.after != null) && <span className="break-words text-slate-600"> {brief(e.before)} → {brief(e.after)}</span>}
              </li>
            ))}
          </ul>
        )}
        {events.hasNextPage && (
          <Button type="button" variant="secondary" className="mt-2" disabled={events.isFetchingNextPage} onClick={() => events.fetchNextPage()}>Load more events</Button>
        )}
      </Card>

      <Card title="Audit">
        {audit.isLoading ? <Skeleton /> : audit.error ? <ErrorState error={audit.error} onRetry={() => audit.refetch()} /> : auditRows.length === 0 ? (
          <EmptyState message={audit.hasNextPage ? "No matching entries in the loaded pages. Load more audit entries to keep looking." : "No audit entries for this device."} />
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {auditRows.map((a) => (
              <li key={a.id} className="py-1.5">
                <span className="text-slate-500">{fmt(a.at)}</span> <b className="font-medium">{a.action}</b> by {a.actor}
                {a.detail != null && <span className="break-words text-slate-600"> {brief(a.detail)}</span>}
              </li>
            ))}
          </ul>
        )}
        {audit.hasNextPage && (
          <Button type="button" variant="secondary" className="mt-2" disabled={audit.isFetchingNextPage} onClick={() => audit.fetchNextPage()}>Load more audit entries</Button>
        )}
      </Card>

      <Card title="PSA">
        {psa.isLoading ? <Skeleton lines={2} /> : psa.error ? <ErrorState error={psa.error} onRetry={() => psa.refetch()} /> : psa.data && (
          <dl>
            <Row label="Client">
              {psa.data.organization ? <Link className="text-blue-700 hover:underline" to={`/organizations/${psa.data.organization.id}`}>{psa.data.organization.name}</Link> : "Not linked"}
            </Row>
            <Row label="Asset">
              {psa.data.asset ? (
                psa.data.organization ? <Link className="text-blue-700 hover:underline" to={`/organizations/${psa.data.organization.id}?tab=devices`}>{psa.data.asset.name}</Link> : psa.data.asset.name
              ) : "No asset yet"}
            </Row>
            <Row label="Open tickets">
              {psa.data.open_tickets.length === 0 ? "None" : (
                <ul>
                  {psa.data.open_tickets.map((t) => (
                    <li key={t.id}><Link className="text-blue-700 hover:underline" to={`/tickets/${t.id}`}>#{t.id} {t.subject}</Link> <span className="text-slate-500">({t.status})</span></li>
                  ))}
                </ul>
              )}
            </Row>
          </dl>
        )}
      </Card>
      {shellDialog && d.agent && (
        <ShellDialog
          agentId={d.agent.id}
          osFamily={d.os_family}
          canSystem={canSystem}
          tools={shellDialog === "tools"}
          onClose={() => setShellDialog(null)}
          onOpened={(s) => { setShellDialog(null); (shellDialog === "tools" ? setTools : setSession)(s); }}
        />
      )}
      {playing && <RecordingPlayer sessionId={playing} onClose={() => setPlaying(null)} />}
      {acting && d.agent && (
        <ActionDialog
          mode="device"
          agentId={d.agent.id}
          onClose={() => setActing(false)}
          onDone={() => { pollStart.current = null; setActing(false); qc.invalidateQueries({ queryKey: ["rmm", "runs", id] }); }}
        />
      )}
    </div>
  );
}
