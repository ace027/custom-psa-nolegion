import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import ConfirmInline from "../../components/ConfirmInline";
import DataTable, { Column } from "../../components/DataTable";
import FilterBar from "../../components/FilterBar";
import PageHeader from "../../components/PageHeader";
import { EmptyState, ErrorState } from "../../components/States";
import StatusBadge, { Tone } from "../../components/StatusBadge";
import useUrlState from "../../components/useUrlState";
import { can, useMe } from "../../auth";
import { getRmmContext, rmmGet, rmmPost } from "../../rmm/api";
import RmmErrorBanner, { isRmmError } from "../../rmm/RmmErrorBanner";
import type { RmmContextClient, RmmPage } from "../../rmm/types";
import { Button, ErrorMsg, Field, fmt, inputCls } from "../../ui";

const LIMIT = 100;
const STATES = ["active", "expired", "revoked", "used_up"];
const STATE_TONE: Record<string, Tone> = { active: "success", expired: "neutral", revoked: "danger", used_up: "neutral" };
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])';

interface EnrollmentToken {
  id: string;
  client_id: string;
  site_id: string;
  state: string;
  uses: number;
  max_uses: number;
  expires_at: string;
  revoked: boolean;
  allow_reattach: boolean;
  created_at: string;
  created_by: string | null;
}
interface CreatedToken { token_id: string; token: string; expires_at: string }

const syncedSites = (c: RmmContextClient | undefined) => c?.sites.filter((s) => s.rmm_site_id) ?? [];
const inRange = (v: string, lo: number, hi: number) => /^\d+$/.test(v) && Number(v) >= lo && Number(v) <= hi;

function NewTokenDialog({ clients, defaultClient, defaultSite, onClose }: { clients: RmmContextClient[]; defaultClient: string; defaultSite: string; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [form, setForm] = useState({ client: defaultClient, site: defaultSite, hours: "24", uses: "1", reattach: false });
  const [submitted, setSubmitted] = useState(false);
  const [copied, setCopied] = useState(false);
  const create = useMutation({
    mutationFn: () =>
      rmmPost<CreatedToken>("enrollment-tokens", {
        client_id: form.client, site_id: form.site, expires_in_hours: Number(form.hours), max_uses: Number(form.uses), allow_reattach: form.reattach,
      }),
  });
  const client = clients.find((c) => c.rmm_client_id === form.client);
  const sites = syncedSites(client);
  const errors = {
    client: form.client ? undefined : "Choose a client.",
    site: form.site ? undefined : "Choose a site.",
    hours: inRange(form.hours, 1, 720) ? undefined : "Enter a whole number from 1 to 720.",
    uses: inRange(form.uses, 1, 1000) ? undefined : "Enter a whole number from 1 to 1000.",
  };

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("select, input")?.focus();
    return () => back?.focus?.();
  }, []);
  const token = create.data?.token;
  // The form (and its focused submit button) unmounts when the token appears; keep focus inside the dialog.
  useEffect(() => { if (token) ref.current?.focus(); }, [token]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== "Tab" || !ref.current) return;
    const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const [first, last] = [items[0], items[items.length - 1]];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!Object.values(errors).some(Boolean)) create.mutate();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 sm:grid sm:place-items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        className="h-full w-full overflow-y-auto bg-surface p-5 sm:h-auto sm:max-h-[90vh] sm:max-w-lg sm:rounded-xl sm:border sm:border-slate-200 sm:shadow-card"
      >
        <h2 id={titleId} className="mb-3 text-lg font-semibold">New enrollment token</h2>
        {token ? (
          <div className="space-y-3">
            <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Copy this token now. It will not be shown again.</p>
            <code className="block break-all rounded-lg border border-slate-200 bg-slate-50 p-2 text-sm" data-testid="enrollment-token">{token}</code>
            <p className="text-xs text-slate-500">Expires {fmt(create.data!.expires_at)}</p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="secondary" onClick={onClose}>Close</Button>
              <Button type="button" onClick={() => navigator.clipboard?.writeText(token).then(() => setCopied(true), () => setCopied(false))}>{copied ? "Copied" : "Copy token"}</Button>
            </div>
          </div>
        ) : (
          <form className="space-y-3" noValidate onSubmit={submit}>
            <Field label="Client" required error={submitted && errors.client}>
              <select className={inputCls} value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value, site: "" })}>
                <option value="">Select…</option>
                {clients.map((c) => <option key={c.rmm_client_id} value={c.rmm_client_id}>{c.name}</option>)}
              </select>
            </Field>
            <Field
              label="Site"
              required
              error={submitted && errors.site}
              hint={client && sites.length === 0 ? "This client's sites have not synced to the RMM yet. Try again after the next sync." : undefined}
            >
              <select className={inputCls} value={form.site} disabled={!client || sites.length === 0} onChange={(e) => setForm({ ...form, site: e.target.value })}>
                <option value="">Select…</option>
                {sites.map((s) => <option key={s.site_id} value={s.rmm_site_id!}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="Expires in (hours)" required error={submitted && errors.hours} hint="1 to 720">
              <input className={inputCls} inputMode="numeric" value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} />
            </Field>
            <Field label="Maximum uses" required error={submitted && errors.uses} hint="1 to 1000">
              <input className={inputCls} inputMode="numeric" value={form.uses} onChange={(e) => setForm({ ...form, uses: e.target.value })} />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.reattach} onChange={(e) => setForm({ ...form, reattach: e.target.checked })} />
              Allow re-attaching an existing device
            </label>
            <RmmErrorBanner error={create.error} />
            {!isRmmError(create.error) && <ErrorMsg error={create.error} />}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
              <Button type="submit" disabled={create.isPending || (!!client && sites.length === 0)}>Create token</Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function RmmEnrollment() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const canAct = can(me, "rmm:act");
  const [f, set, reset] = useUrlState({ client: "", site: "", state: "" });
  const [creating, setCreating] = useState(false);
  const [confirm, setConfirm] = useState<EnrollmentToken | null>(null);
  const ctx = useQuery({ queryKey: ["rmm", "context"], queryFn: getRmmContext });
  const clients = ctx.data?.clients ?? [];
  const clientId = f.client || clients[0]?.rmm_client_id || "";
  const client = clients.find((c) => c.rmm_client_id === clientId);
  const clientNames = useMemo(() => new Map(clients.map((c) => [c.rmm_client_id, c.name])), [clients]);
  const siteNames = useMemo(() => new Map(clients.flatMap((c) => syncedSites(c).map((s) => [s.rmm_site_id!, s.name] as const))), [clients]);
  const anySynced = clients.some((c) => syncedSites(c).length > 0);

  const q = useInfiniteQuery({
    queryKey: ["rmm", "enrollment-tokens", clientId, f.site, f.state],
    enabled: !!clientId,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      rmmGet<RmmPage<EnrollmentToken>>("enrollment-tokens", { client_id: clientId, site_id: f.site || undefined, state: f.state || undefined, cursor: pageParam, limit: String(LIMIT) }),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const rows = q.data?.pages.flatMap((p) => p.items) ?? [];
  const refetchList = () => qc.invalidateQueries({ queryKey: ["rmm", "enrollment-tokens"] });
  const revoke = useMutation({
    mutationFn: (id: string) => rmmPost<void>(`enrollment-tokens/${id}/revoke`),
    onSuccess: () => { setConfirm(null); refetchList(); },
  });

  const columns: Column<EnrollmentToken>[] = [
    { key: "client", header: "Client", cell: (t) => clientNames.get(t.client_id) ?? "Unlinked" },
    { key: "site", header: "Site", cell: (t) => siteNames.get(t.site_id) ?? "Unlinked" },
    { key: "state", header: "State", cell: (t) => { const s = t.revoked ? "revoked" : t.state; return <StatusBadge tone={STATE_TONE[s] ?? "neutral"}>{(s[0].toUpperCase() + s.slice(1)).replace("_", " ")}</StatusBadge>; } },
    { key: "uses", header: "Uses", numeric: true, cell: (t) => `${t.uses} / ${t.max_uses}` },
    { key: "expires", header: "Expires", cell: (t) => fmt(t.expires_at) },
    { key: "by", header: "Created by", cell: (t) => t.created_by ?? "—" },
    ...(canAct
      ? [{ key: "actions", header: "Actions", cell: (t: EnrollmentToken) => (
          <Button type="button" variant="danger" aria-label={`Revoke token for ${siteNames.get(t.site_id) ?? "site"}`} disabled={t.revoked || revoke.isPending} onClick={() => setConfirm(t)}>Revoke</Button>
        ) }]
      : []),
  ];

  return (
    <div className="space-y-3">
      <PageHeader
        title="Enrollment"
        subtitle="Tokens that let new devices enroll with the RMM"
        actions={canAct && <Button type="button" disabled={!anySynced} title={anySynced ? undefined : "No site has synced to the RMM yet"} onClick={() => setCreating(true)}>New token</Button>}
      />
      {canAct && ctx.data && !anySynced && <p className="text-sm text-slate-600">New token is unavailable until a site has synced to the RMM.</p>}
      <RmmErrorBanner error={q.error ?? ctx.error ?? revoke.error} />
      {revoke.error && !isRmmError(revoke.error) && <ErrorMsg error={revoke.error} />}
      <FilterBar activeCount={[f.client, f.site, f.state].filter(Boolean).length} onReset={reset}>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Client</span>
          <select className={inputCls} value={clientId} onChange={(e) => set({ client: e.target.value, site: "" })}>
            {clients.map((c) => <option key={c.rmm_client_id} value={c.rmm_client_id}>{c.name}</option>)}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Site</span>
          <select className={inputCls} value={f.site} disabled={!client} onChange={(e) => set({ site: e.target.value })}>
            <option value="">All sites</option>
            {syncedSites(client).map((s) => <option key={s.site_id} value={s.rmm_site_id!}>{s.name}</option>)}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">State</span>
          <select className={inputCls} value={f.state} onChange={(e) => set({ state: e.target.value })}>
            <option value="">All</option>
            {STATES.map((s) => <option key={s} value={s}>{(s[0].toUpperCase() + s.slice(1)).replace("_", " ")}</option>)}
          </select>
        </label>
      </FilterBar>
      {confirm && (
        <ConfirmInline
          danger
          prompt={`Revoke the enrollment token for ${siteNames.get(confirm.site_id) ?? "this site"} (${confirm.uses} / ${confirm.max_uses} used)? Devices can no longer enroll with it.`}
          confirmLabel="Revoke token"
          onConfirm={() => revoke.mutate(confirm.id)}
          onCancel={() => setConfirm(null)}
        />
      )}
      {q.error && !isRmmError(q.error) ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <>
          <DataTable
            caption="Enrollment tokens"
            columns={columns}
            rows={rows}
            rowKey={(t) => t.id}
            loading={q.isLoading}
            empty={q.error ? "Tokens could not be loaded." : <EmptyState message={f.site || f.state ? "No tokens match these filters." : "No enrollment tokens yet."} />}
          />
          {q.hasNextPage && (
            <Button type="button" variant="secondary" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>
              {q.isFetchingNextPage ? "Loading…" : "Load more"}
            </Button>
          )}
        </>
      )}
      {creating && (
        <NewTokenDialog
          clients={clients}
          defaultClient={clientId}
          defaultSite={f.site}
          onClose={() => { setCreating(false); refetchList(); }}
        />
      )}
    </div>
  );
}
