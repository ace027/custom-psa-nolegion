import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { can, useMe } from "../../auth";
import DataTable, { Column } from "../../components/DataTable";
import FilterBar from "../../components/FilterBar";
import PageHeader from "../../components/PageHeader";
import { EmptyState, ErrorState } from "../../components/States";
import StatusBadge, { Tone } from "../../components/StatusBadge";
import useUrlState from "../../components/useUrlState";
import ActionDialog from "../../rmm/ActionDialog";
import { getRmmContext, rmmGet } from "../../rmm/api";
import { useRmmLive } from "../../rmm/live";
import RmmErrorBanner, { isRmmError } from "../../rmm/RmmErrorBanner";
import type { RmmDevice, RmmPage } from "../../rmm/types";
import { Button, fmt, inputCls } from "../../ui";

const LIMIT = 100;
const BULK_CAP = 50; // the cap the RMM enforces on a bulk action
const STATUS_LABEL: Record<string, string> = { active: "Active", pending_review: "Pending review", flagged: "Flagged", rejected: "Rejected", merged: "Merged", archived: "Removed" };
const STATUS_TONE: Record<string, Tone> = { active: "success", pending_review: "warning", flagged: "danger", rejected: "danger", merged: "neutral", archived: "neutral" };

/** Merged and removed devices are history: nothing can be run on them. */
export const isGone = (d: Pick<RmmDevice, "status">) => d.status === "merged" || d.status === "archived";

/** Status chip text: an active device whose agent is revoked or a suspect clone shows that; else an offline one shows Offline; other statuses keep theirs (the list adds an Offline chip). */
export const deviceStatus = (d: Pick<RmmDevice, "status" | "offline_since" | "agent">) => {
  if (d.status === "active" && d.agent?.status === "revoked") return { label: "Revoked", tone: "danger" as Tone };
  if (d.status === "active" && d.agent?.status === "suspect_clone") return { label: "Suspect clone", tone: "warning" as Tone };
  const offline = !!d.offline_since && d.status === "active";
  return {
    label: offline ? "Offline" : (STATUS_LABEL[d.status] ?? d.status),
    tone: offline ? ("neutral" as Tone) : (STATUS_TONE[d.status] ?? "neutral"),
  };
};

export default function RmmDevices() {
  useRmmLive();
  const [f, set, reset] = useUrlState({ client: "", site: "", status: "" });
  const ctx = useQuery({ queryKey: ["rmm", "context"], queryFn: getRmmContext });
  const clients = ctx.data?.clients ?? [];
  const client = clients.find((c) => c.rmm_client_id === f.client);
  const clientNames = useMemo(() => new Map(clients.map((c) => [c.rmm_client_id, c.name])), [clients]);
  const siteNames = useMemo(() => new Map(clients.flatMap((c) => c.sites.filter((s) => s.rmm_site_id).map((s) => [s.rmm_site_id!, s.name] as const))), [clients]);

  // Offline is "offline_since set", which the RMM cannot filter on, so it is filtered here.
  const apiStatus = f.status && f.status !== "offline" ? f.status : undefined;
  const q = useInfiniteQuery({
    queryKey: ["rmm", "devices", f.client, f.site, apiStatus],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      rmmGet<RmmPage<RmmDevice>>("devices", { client_id: f.client || undefined, site_id: f.site || undefined, status: apiStatus, cursor: pageParam, limit: String(LIMIT) }),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const all = q.data?.pages.flatMap((p) => p.items) ?? [];
  const rows = f.status === "offline" ? all.filter((d) => d.offline_since) : all;

  const { data: me } = useMe();
  const canAct = can(me, "rmm:act");
  const [picked, setPicked] = useState<Map<string, string>>(new Map()); // device id -> client id
  const [bulk, setBulk] = useState<{ clientId: string; deviceIds: string[] } | null>(null); // snapshot, so the result outlives the cleared selection
  const pickedClient = [...picked.values()][0];
  const blocked = (d: RmmDevice) => !picked.has(d.id) && (picked.size >= BULK_CAP || (pickedClient !== undefined && pickedClient !== d.client_id));
  const toggle = (d: RmmDevice) =>
    setPicked((m) => { const n = new Map(m); if (n.has(d.id)) n.delete(d.id); else n.set(d.id, d.client_id); return n; });
  const selectable = rows.filter((d) => !isGone(d));
  const pageClient = pickedClient ?? selectable[0]?.client_id;
  const pageRows = selectable.filter((d) => d.client_id === pageClient); // the rows the page toggle can select
  const allPicked = pageRows.length > 0 && pageRows.every((d) => picked.has(d.id));
  const togglePage = () =>
    setPicked((m) => {
      const n = new Map(m);
      if (allPicked) { pageRows.forEach((d) => n.delete(d.id)); return n; }
      for (const d of pageRows) if (n.size < BULK_CAP) n.set(d.id, d.client_id);
      return n;
    });

  const columns: Column<RmmDevice>[] = [
    ...(canAct
      ? [{ key: "select", header: "Select", cell: (d: RmmDevice) => !isGone(d) && (
          <input type="checkbox" aria-label={`Select ${d.hostname}`} checked={picked.has(d.id)} disabled={blocked(d)} onChange={() => toggle(d)} />
        ) }]
      : []),
    { key: "hostname", header: "Hostname", cell: (d) => <Link className="text-blue-700 hover:underline" to={`/rmm/devices/${d.id}`}>{d.hostname}</Link> },
    { key: "client", header: "Client", cell: (d) => clientNames.get(d.client_id) ?? "Unlinked" },
    { key: "site", header: "Site", cell: (d) => siteNames.get(d.site_id) ?? "Unlinked" },
    { key: "os", header: "OS", cell: (d) => [d.os_family, d.os_version].filter(Boolean).join(" ") },
    { key: "status", header: "Status", cell: (d) => {
      const s = deviceStatus(d);
      return (
        <span className="inline-flex flex-wrap gap-1">
          <StatusBadge tone={s.tone}>{s.label}</StatusBadge>
          {d.offline_since && d.status !== "active" && !isGone(d) && <StatusBadge tone="neutral">Offline</StatusBadge>}
        </span>
      );
    } },
    { key: "updated", header: "Last change", cell: (d) => fmt(d.updated_at) },
  ];

  return (
    <div>
      <PageHeader title="Devices" subtitle="Computers reporting to the RMM" />
      <RmmErrorBanner error={q.error ?? ctx.error} />
      <FilterBar activeCount={[f.client, f.site, f.status].filter(Boolean).length} onReset={reset}>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Client</span>
          <select className={inputCls} value={f.client} onChange={(e) => set({ client: e.target.value, site: "" })}>
            <option value="">All clients</option>
            {clients.map((c) => <option key={c.rmm_client_id} value={c.rmm_client_id}>{c.name}</option>)}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Site</span>
          <select className={inputCls} value={f.site} disabled={!client} onChange={(e) => set({ site: e.target.value })}>
            <option value="">All sites</option>
            {client?.sites.filter((s) => s.rmm_site_id).map((s) => <option key={s.site_id} value={s.rmm_site_id!}>{s.name}</option>)}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Status</span>
          <select className={inputCls} value={f.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">All</option>
            <option value="active">Active</option>
            <option value="pending_review">Pending review</option>
            <option value="flagged">Flagged</option>
            <option value="rejected">Rejected</option>
            <option value="archived">Removed</option>
            <option value="offline">Offline</option>
          </select>
        </label>
      </FilterBar>
      {q.error && !q.isRefetchError && !isRmmError(q.error) ? ( // a failed background refetch keeps the loaded table
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <>
          {canAct && rows.length > 0 && (
            <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={allPicked} disabled={pageRows.length === 0} onChange={togglePage} />
                Select all on this page
              </label>
              <span className="text-slate-500">
                {picked.size} selected. Up to {BULK_CAP} devices of one client; other devices are disabled once the limit or a client is reached.
              </span>
              <Button type="button" disabled={picked.size === 0} onClick={() => setBulk({ clientId: pickedClient!, deviceIds: [...picked.keys()] })}>Run on selected</Button>
              {picked.size > 0 && <Button type="button" variant="secondary" onClick={() => setPicked(new Map())}>Clear selection</Button>}
            </div>
          )}
          <DataTable
            caption="RMM devices"
            columns={columns}
            rows={rows}
            rowKey={(d) => d.id}
            loading={q.isLoading}
            empty={
              q.error ? "Devices could not be loaded." : (
                <EmptyState
                  message={
                    f.status === "offline" && q.hasNextPage
                      ? "No offline devices in the loaded pages. Load more to keep looking."
                      : f.client || f.site || f.status ? "No devices match these filters." : "No devices yet."
                  }
                  action={!f.client && !f.site && !f.status && <Link className="text-sm text-blue-700 hover:underline" to="/admin/integrations">Link clients to the RMM in Integrations</Link>}
                />
              )
            }
          />
          {q.hasNextPage && (
            <div className="mt-3">
              <Button type="button" variant="secondary" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>
                {q.isFetchingNextPage ? "Loading…" : "Load more"}
              </Button>
            </div>
          )}
        </>
      )}
      {bulk && (
        <ActionDialog
          mode="bulk"
          clientId={bulk.clientId}
          deviceIds={bulk.deviceIds}
          onClose={() => setBulk(null)}
          onDone={() => setPicked(new Map())}
        />
      )}
    </div>
  );
}
