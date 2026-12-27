import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { can, useMe } from "../../auth";
import ConfirmInline from "../../components/ConfirmInline";
import DataTable, { Column } from "../../components/DataTable";
import FilterBar from "../../components/FilterBar";
import PageHeader from "../../components/PageHeader";
import { EmptyState, ErrorState, Skeleton } from "../../components/States";
import StatusBadge from "../../components/StatusBadge";
import useUrlState from "../../components/useUrlState";
import { fmtDate, fmtDateTime, fmtDuration, fmtRelative } from "../../format";
import { getRmmContext, getTechnicians, rmmDelete, rmmGet, rmmPut } from "../../rmm/api";
import DecisionBar from "../../rmm/DecisionBar";
import PatchRuns from "../../rmm/PatchRuns";
import { blankPolicy, CLASS_LABEL, dayText, decisionOf, deviceState, MAX_LISTED, policyInput, SEVERITY, STATE, updateId, type ClientUpdate, type PatchPolicies, type PatchPolicy, type PatchPolicyInput, type PatchStatus } from "../../rmm/patching";
import RmmErrorBanner, { isRmmError } from "../../rmm/RmmErrorBanner";
import ScheduleForm from "../../rmm/ScheduleForm";
import type { RmmContextClient, RmmPage } from "../../rmm/types";
import { Button, ErrorMsg, inputCls } from "../../ui";

const ROOT = "/rmm/patching";
export type PatchingTab = "devices" | "updates" | "schedules" | "history";

const policiesPath = (clientId: string) => `clients/${encodeURIComponent(clientId)}/patch-policies`;
const usePolicies = (clientId: string) =>
  useQuery({ queryKey: ["rmm", "patching", "policies", clientId], queryFn: () => rmmGet<PatchPolicies>(policiesPath(clientId)), enabled: !!clientId });
const NO_CLIENT: Record<Exclude<PatchingTab, "devices">, string> = {
  updates: "Choose a client to see and approve its updates.",
  schedules: "Choose a client to see its schedules.",
  history: "Choose a client to see what was installed.",
};

/** Missing updates, what may be installed and when. The RMM keeps it all. */
export default function RmmPatching({ tab }: { tab: PatchingTab }) {
  const [f, set] = useUrlState({ client: "", site: "" });
  const ctx = useQuery({ queryKey: ["rmm", "context"], queryFn: getRmmContext });
  const clients = ctx.data?.clients ?? [];
  const client = clients.find((c) => c.rmm_client_id === f.client);
  // Whether the RMM can install is the same for every client, but only a client's schedules say it.
  const policies = usePolicies((client ?? clients[0])?.rmm_client_id ?? "").data;
  const query = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const to = (path: string) => `${ROOT}${path}${query ? `?${query}` : ""}`;
  return (
    <div className="space-y-3">
      <PageHeader
        title="Updates"
        subtitle="Windows and app updates that devices are missing"
        tabs={[{ label: "Devices", to: to("") }, { label: "Approvals", to: to("/approvals") }, { label: "Schedules", to: to("/schedules") }, { label: "History", to: to("/history") }]}
      />
      {policies && !policies.install_ready && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Installing isn't available yet. You can approve updates and set schedules now, but nothing is installed.{policies.install_blocked && ` The RMM says: ${policies.install_blocked}.`}
        </p>
      )}
      <RmmErrorBanner error={ctx.error} />
      {ctx.error && !isRmmError(ctx.error) && <ErrorState error={ctx.error} onRetry={() => ctx.refetch()} />}
      <label className="block text-sm sm:max-w-xs">
        <span className="mb-1 block font-medium text-slate-700">Client</span>
        <select className={inputCls} value={f.client} onChange={(e) => set({ client: e.target.value, site: "" })}>
          <option value="">{tab === "devices" ? "All clients" : "Choose a client…"}</option>
          {f.client && !client && <option value={f.client}>Unlinked client</option>}
          {clients.map((c) => <option key={c.rmm_client_id} value={c.rmm_client_id}>{c.name}</option>)}
        </select>
      </label>
      {(tab === "devices" || tab === "updates") && client && (
        <FilterBar activeCount={f.site ? 1 : 0} onReset={() => set({ site: "" })}>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Site</span>
            <select className={inputCls} value={f.site} onChange={(e) => set({ site: e.target.value })}>
              <option value="">All sites</option>
              {client.sites.filter((s) => s.rmm_site_id).map((s) => <option key={s.site_id} value={s.rmm_site_id!}>{s.name}</option>)}
            </select>
          </label>
        </FilterBar>
      )}
      {tab === "devices" ? <Devices clients={clients} client={f.client} site={f.site} />
        : !client ? (ctx.isLoading ? <Skeleton /> : <EmptyState message={NO_CLIENT[tab]} />)
        : tab === "updates" ? <Updates key={`${f.client}|${f.site}`} client={client} site={f.site} />
        : tab === "history" ? <PatchRuns key={f.client} clientId={f.client} clientName={client.name} />
        : <Schedules key={f.client} client={client} />}
    </div>
  );
}

function Devices({ clients, client, site }: { clients: RmmContextClient[]; client: string; site: string }) {
  const q = useInfiniteQuery({
    queryKey: ["rmm", "patching", "status", client, site],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => rmmGet<RmmPage<PatchStatus>>("patch-status", { client_id: client, site_id: site, cursor: pageParam, limit: "100" }),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const rows = q.data?.pages.flatMap((p) => p.items) ?? [];
  const names = new Map(clients.map((c) => [c.rmm_client_id, c.name]));
  const when = (t: string | null) => (t ? <span title={fmtDateTime(t)}>{fmtRelative(t)}</span> : "Never");
  const windows = (d: PatchStatus, n: number) => (d.windows_scanned_at ? n : "—");
  const columns: Column<PatchStatus>[] = [
    { key: "hostname", header: "Device", cell: (d) => <Link className="text-blue-700 hover:underline" to={`/rmm/devices/${d.device_id}`}>{d.hostname}</Link> },
    { key: "client", header: "Client", cell: (d) => names.get(d.client_id) ?? "Unlinked" },
    { key: "state", header: "State", cell: (d) => {
      const s = deviceState(d);
      return <span className="inline-flex gap-1"><StatusBadge tone={s.tone}>{s.label}</StatusBadge>{d.restart_required && <StatusBadge tone="warning">Restart needed</StatusBadge>}</span>;
    } },
    { key: "security", header: "Security", numeric: true, cell: (d) => windows(d, d.missing_security) },
    { key: "critical", header: "Rated critical", numeric: true, cell: (d) => windows(d, d.missing_critical) },
    { key: "apps", header: "Apps", numeric: true, cell: (d) => (d.winget_scanned_at ? d.missing_apps : "—") },
    { key: "missing", header: "All missing", numeric: true, cell: (d) => (d.windows_scanned_at || d.winget_scanned_at ? d.missing : "—") },
    ...(rows.some((d) => d.pending != null) ? [{ key: "pending", header: "Not decided", numeric: true, cell: (d: PatchStatus) => (d.windows_scanned_at || d.winget_scanned_at ? (d.pending ?? "—") : "—") }] : []),
    { key: "oldest", header: "Oldest security update", cell: (d) => (d.oldest_security_released_at ? fmtDate(d.oldest_security_released_at) : "—") },
    { key: "windows", header: "Windows checked", cell: (d) => when(d.windows_scanned_at) },
    { key: "winget", header: "Apps checked", cell: (d) => when(d.winget_scanned_at) },
  ];
  if (q.error && !q.data) return isRmmError(q.error) ? <RmmErrorBanner error={q.error} /> : <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return (
    <>
      <DataTable caption="Update status of devices" columns={columns} rows={rows} rowKey={(d) => d.device_id} loading={q.isLoading} empty={client ? "No active Windows devices match." : "No active Windows devices yet."} />
      {q.hasNextPage && <Button type="button" variant="secondary" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>{q.isFetchingNextPage ? "Loading…" : "Load more"}</Button>}
    </>
  );
}

function Updates({ client, site }: { client: RmmContextClient; site: string }) {
  const { data: me } = useMe();
  const [f, set, reset] = useUrlState({ kind: "", decision: "", search: "" });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const q = useQuery({
    queryKey: ["rmm", "patching", "updates", client.rmm_client_id, site],
    queryFn: () => rmmGet<ClientUpdate[]>(`clients/${encodeURIComponent(client.rmm_client_id)}/updates`, { site_id: site }),
  });
  const all = q.data ?? [];
  const decides = all.some((u) => u.decision !== undefined); // an older RMM has no approvals
  const canDecide = decides && can(me, "rmm:act");
  const words = f.search.trim().toLowerCase();
  const rows = all.filter(
    (u) =>
      (!f.kind || (f.kind === "security" ? ["security", "critical"].includes(u.classification) : u.source === f.kind)) &&
      (!f.decision || (decisionOf(u) ?? "none") === f.decision) &&
      (!words || `${u.title} ${u.key} ${u.kb.join(" ")}`.toLowerCase().includes(words)),
  );
  // Only updates in view are decided on, so a filter never hides part of a decision.
  const chosen = rows.filter((u) => picked.has(updateId(u)));
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const allPicked = rows.length > 0 && chosen.length === rows.length;
  const columns: Column<ClientUpdate>[] = [
    ...(canDecide ? [{ key: "pick", header: "Pick", cell: (u: ClientUpdate) => <input type="checkbox" aria-label={`Pick ${u.title}`} checked={picked.has(updateId(u))} onChange={() => toggle(updateId(u))} /> }] : []),
    { key: "title", header: "Update", cell: (u) => <span title={[u.title, ...u.kb.map((k) => (/^kb/i.test(k) ? k : `KB${k}`))].join("\n")}>{u.title}</span> },
    ...(decides ? [{ key: "decision", header: "Decision", cell: (u: ClientUpdate) => {
      const decision = decisionOf(u);
      const s = STATE[decision ?? "pending"];
      return (
        <span title={u.note ?? undefined}>
          <StatusBadge tone={s.tone}>{s.label}</StatusBadge>
          {decision === "deferred" && u.defer_until && ` until ${fmtDate(u.defer_until)}`}
          {!decision && !!u.approved_count && ` approved on ${u.approved_count} by schedule`}
          {decision && u.note && ` ${u.note}`}
        </span>
      );
    } }] : []),
    { key: "devices", header: "Devices missing it", numeric: true, cell: (u) => u.device_count },
    { key: "class", header: "Kind", cell: (u) => CLASS_LABEL[u.classification] ?? u.classification },
    { key: "severity", header: "Severity", cell: (u) => (u.severity ? <StatusBadge tone={SEVERITY[u.severity]?.tone ?? "neutral"}>{SEVERITY[u.severity]?.label ?? u.severity}</StatusBadge> : "—") },
    { key: "version", header: "New version", cell: (u) => u.available_version ?? "—" },
    { key: "released", header: "Released", cell: (u) => (u.released_at ? fmtDate(u.released_at) : "—") },
  ];
  if (q.error && !q.data) return isRmmError(q.error) ? <RmmErrorBanner error={q.error} /> : <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return (
    <>
      <label className="block text-sm sm:max-w-xs">
        <span className="mb-1 block font-medium text-slate-700">Search</span>
        <input type="search" className={inputCls} placeholder="Name or KB number" value={f.search} onChange={(e) => set({ search: e.target.value })} />
      </label>
      <FilterBar activeCount={[f.kind, f.decision, f.search].filter(Boolean).length} onReset={reset}>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Kind</span>
          <select className={inputCls} value={f.kind} onChange={(e) => set({ kind: e.target.value })}>
            <option value="">All</option>
            <option value="security">Security and critical</option>
            <option value="windows">Windows</option>
            <option value="winget">Apps</option>
          </select>
        </label>
        {decides && (
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Decision</span>
            <select className={inputCls} value={f.decision} onChange={(e) => set({ decision: e.target.value })}>
              <option value="">All</option>
              <option value="none">Not decided</option>
              <option value="approved">Approved</option>
              <option value="deferred">Deferred</option>
              <option value="declined">Declined</option>
            </select>
          </label>
        )}
      </FilterBar>
      {canDecide && (
        <>
          <p className="text-sm text-slate-500">A decision counts for all of {client.name}, at every site.</p>
          <DecisionBar clientId={client.rmm_client_id} clientName={client.name} picked={chosen} onDone={() => setPicked(new Set())} />
          {rows.length > 0 && (
            <label className="inline-flex min-h-11 items-center gap-2 text-sm sm:min-h-0">
              <input type="checkbox" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(rows.map(updateId)))} />
              Pick all {rows.length} shown
            </label>
          )}
        </>
      )}
      {all.length >= MAX_LISTED && <p className="text-sm text-slate-500">Only the {MAX_LISTED} most widespread updates are listed.</p>}
      <DataTable
        caption={`Updates missing at ${client.name}`}
        columns={columns}
        rows={rows}
        rowKey={updateId}
        loading={q.isLoading}
        empty={all.length > 0 ? "No updates match these filters." : "No missing updates are known. The Devices tab shows which devices have been checked."}
      />
    </>
  );
}

function Schedules({ client }: { client: RmmContextClient }) {
  const { data: me } = useMe();
  const admin = can(me, "rmm:admin");
  const qc = useQueryClient();
  const path = policiesPath(client.rmm_client_id);
  const [edit, setEdit] = useState<{ start: PatchPolicyInput; confirmed: boolean } | null>(null);
  const [starting, setStarting] = useState<{ site: string | null } | null>(null);
  const [removing, setRemoving] = useState<PatchPolicy | null>(null);
  const [newSite, setNewSite] = useState("");
  const q = usePolicies(client.rmm_client_id);
  const people = useQuery({ queryKey: ["rmm", "technicians"], queryFn: getTechnicians, staleTime: 300_000, enabled: admin });
  const remove = useMutation({
    mutationFn: (p: PatchPolicy) => rmmDelete<unknown>(p.site_id ? `${path}?site_id=${encodeURIComponent(p.site_id)}` : path),
    onSuccess: () => { setRemoving(null); return qc.invalidateQueries({ queryKey: ["rmm", "patching"] }); },
  });
  const start = useMutation({
    mutationFn: async (p: PatchPolicy) => {
      // The RMM replaces the whole schedule, so never start one that differs from what is on the screen.
      const now = (await rmmGet<PatchPolicies>(path)).items.find((x) => x.site_id === p.site_id);
      if (now?.updated_at !== p.updated_at) throw new Error("Someone changed this schedule. Check it again before you start.");
      return rmmPut<unknown>(path, { ...policyInput(now), confirm_install: true });
    },
    onSuccess: () => setStarting(null),
    onSettled: () => qc.invalidateQueries({ queryKey: ["rmm", "patching"] }),
  });
  if (q.isLoading) return <Skeleton />;
  if (q.error && !q.data) return isRmmError(q.error) ? <RmmErrorBanner error={q.error} /> : <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const ready = !!q.data?.install_ready;
  const canWinget = q.data?.install_ready !== undefined;
  const items = [...(q.data?.items ?? [])].sort((a, b) => Number(!!a.site_id) - Number(!!b.site_id));
  const sites = client.sites.filter((s) => s.rmm_site_id);
  const place = (id: string | null) => (id ? (sites.find((s) => s.rmm_site_id === id)?.name ?? "an unlinked site") : `all of ${client.name}`);
  const changedBy = (id: string | null) => { const who = people.data?.find((t) => t.id === id); return who ? ` by ${who.name}` : ""; };
  const free = sites.filter((s) => !items.some((p) => p.site_id === s.rmm_site_id));
  const whole = items.find((p) => !p.site_id);
  if (edit) return <ScheduleForm clientId={client.rmm_client_id} place={place(edit.start.site_id)} start={edit.start} confirmed={edit.confirmed} onClose={() => setEdit(null)} />;
  return (
    <>
      {items.length === 0 && <EmptyState message={`${client.name} has no schedule, so nothing would be installed there.${admin ? "" : " An admin can add one."}`} />}
      {items.map((p) => (
        <section key={p.site_id ?? "client"} aria-label={`Schedule for ${place(p.site_id)}`} className="space-y-2 rounded-xl border border-slate-200 bg-surface p-4 text-sm">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">
            {p.site_id ? place(p.site_id) : `All of ${client.name}`}
            <StatusBadge tone={!p.enabled ? "neutral" : p.needs_confirmation ? "warning" : "success"}>{!p.enabled ? "Off" : p.needs_confirmation ? "On, not installing" : "On"}</StatusBadge>
          </h2>
          {p.needs_confirmation && (
            <p className="text-amber-900">{ready ? "Nothing installs here until an admin starts it." : "Nothing installs here. Once installing is available, an admin has to start it."}</p>
          )}
          {p.install_confirmed_at && <p className="text-slate-600">Installing since {fmtDateTime(p.install_confirmed_at)}, started{changedBy(p.install_confirmed_by ?? null) || " by an admin"}.</p>}
          <p>{dayText(p.days)} at {p.start_time} for {fmtDuration(p.duration_minutes)} ({p.timezone}). {p.restart === "never" ? "Never restarts." : "Restarts if an update needs it."}</p>
          {p.enabled && p.window_starts_at && (
            <p className="text-slate-600">{Date.parse(p.window_starts_at) <= Date.now() ? `Open now, until ${fmtDateTime(p.window_ends_at)}` : `Next: ${fmtDateTime(p.window_starts_at)}`} your time.</p>
          )}
          <p className="text-slate-600">
            {!p.enabled && (p.auto_classifications.length > 0 || p.auto_apps.length > 0) && "While this is off, nothing is approved on its own. When on: "}
            {p.auto_classifications.length > 0 ? `Approves on its own after ${p.auto_after_days} ${p.auto_after_days === 1 ? "day" : "days"}: ${p.auto_classifications.map((c) => CLASS_LABEL[c] ?? c).join(", ")}.` : "Every Windows update is approved by hand."}
            {p.auto_apps.length > 0 && ` Keeps up to date: ${p.auto_apps.join(", ")}.`}
          </p>
          {p.winget_enabled !== undefined && <p className="text-slate-600">{p.winget_enabled ? "App updates are on (unproven)." : `App updates are off${p.auto_apps.length > 0 ? ", so the apps above are not updated" : ""}.`}</p>}
          {p.site_id && <p className="text-slate-600">Replaces the client's schedule at this site.</p>}
          <p className="text-xs text-slate-500">Changed {fmtDateTime(p.updated_at)}{changedBy(p.updated_by)}</p>
          {admin && ready && p.needs_confirmation && starting?.site === p.site_id && (
            <>
              <ConfirmInline
                danger
                prompt={`Are you sure? Approved updates will be installed on ${p.site_id ? place(p.site_id) : `${client.name}'s devices, except at sites with their own schedule`}. ${p.window_starts_at && Date.parse(p.window_starts_at) <= Date.now() ? "The window is open, so this can begin within a minute." : `This begins ${p.window_starts_at ? fmtDateTime(p.window_starts_at) : "with the next window"}.`} ${p.restart === "never" ? "Devices are not restarted." : "Devices restart if an update needs it."}`}
                confirmLabel="Start installing"
                onConfirm={() => { if (!start.isPending) start.mutate(p); }}
                onCancel={() => setStarting(null)}
              />
              <RmmErrorBanner error={start.error} />
              {start.error && !isRmmError(start.error) && <ErrorMsg error={start.error} />}
            </>
          )}
          {admin && removing !== p && (
            <div className="flex flex-col gap-2 sm:flex-row">
              {ready && p.needs_confirmation && starting?.site !== p.site_id && (
                <Button type="button" className="min-h-11 sm:min-h-0" onClick={() => { start.reset(); setStarting({ site: p.site_id }); }}>Start installing on this schedule</Button>
              )}
              <Button type="button" variant="secondary" className="min-h-11 sm:min-h-0" onClick={() => setEdit({ start: policyInput(p), confirmed: !!p.install_confirmed_at })}>Edit</Button>
              <Button type="button" variant="danger" className="min-h-11 sm:min-h-0" onClick={() => { remove.reset(); setRemoving(p); }}>Remove</Button>
            </div>
          )}
          {removing === p && (
            <>
              <ConfirmInline
                danger
                prompt={`Remove the schedule for ${place(p.site_id)}? ${p.site_id && whole ? "The site then follows the client's schedule." : "Nothing would be installed there without one."}`}
                confirmLabel="Remove schedule"
                onConfirm={() => remove.mutate(p)}
                onCancel={() => setRemoving(null)}
              />
              <RmmErrorBanner error={remove.error} />
              {remove.error && !isRmmError(remove.error) && <ErrorMsg error={remove.error} />}
            </>
          )}
        </section>
      ))}
      {admin && !whole && <Button type="button" onClick={() => setEdit({ start: blankPolicy(null, canWinget), confirmed: false })}>Add a schedule for all of {client.name}</Button>}
      {admin && free.length > 0 && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">A site with its own schedule</span>
            <select className={inputCls} value={newSite} onChange={(e) => setNewSite(e.target.value)}>
              <option value="">Choose a site…</option>
              {free.map((s) => <option key={s.site_id} value={s.rmm_site_id!}>{s.name}</option>)}
            </select>
          </label>
          <Button
            type="button"
            variant="secondary"
            disabled={!newSite}
            title={newSite ? undefined : "Choose a site first"}
            onClick={() => { setEdit({ start: whole ? { ...policyInput(whole), site_id: newSite } : blankPolicy(newSite, canWinget), confirmed: false }); setNewSite(""); }}
          >
            Add site schedule
          </Button>
        </div>
      )}
    </>
  );
}
