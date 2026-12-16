import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CLIENT_STATUS_LABEL, Contact, Organization, Page, Site, api } from "../api";
import { can, useMe } from "../auth";
import DataTable, { Column } from "../components/DataTable";
import FilterBar from "../components/FilterBar";
import PageHeader from "../components/PageHeader";
import Panel from "../components/Panel";
import StatusBadge, { Tone } from "../components/StatusBadge";
import { useToast } from "../components/Toast";
import useUrlState from "../components/useUrlState";
import { Button, ErrorMsg, Field, inputCls } from "../ui";
import { clientApiPath, clientRoute } from "../clientScope";

const STATUS_TONE: Record<Organization["status"], Tone> = { active: "neutral", prospect: "info", inactive: "neutral" };
const STATUSES = Object.keys(CLIENT_STATUS_LABEL) as Organization["status"][];

// shortcut: the list API carries no primary contact or site count, so each visible row fetches its own
// (one small request per client); upgrade by adding both to the list response.
function PrimaryContact({ orgId }: { orgId: number }) {
  const q = useQuery({ queryKey: ["org-list-contacts", orgId], queryFn: () => api<Contact[]>(clientApiPath(orgId, "contacts")) });
  const c = q.data?.find((x) => x.is_primary);
  return <>{q.isLoading ? "…" : c ? `${c.name}${c.title ? `, ${c.title}` : ""}` : "—"}</>;
}
function SiteCount({ orgId }: { orgId: number }) {
  const q = useQuery({ queryKey: ["org-list-sites", orgId], queryFn: () => api<Site[]>(clientApiPath(orgId, "sites")) });
  return <>{q.isLoading ? "…" : q.data?.length ?? "—"}</>;
}

function NewClientPanel({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();
  const [name, setName] = useState("");
  const [status, setStatus] = useState<Organization["status"]>("active");
  const create = useMutation({
    mutationFn: () => api<Organization>("/organizations", { method: "POST", json: { name: name.trim(), status } }),
    onSuccess: (o) => {
      qc.invalidateQueries({ queryKey: ["orgs"] });
      toast({ message: "Client created" });
      nav(clientRoute(o.id));
    },
  });
  return (
    <Panel title="New client" onClose={onClose}>
      <form
        className="grid gap-3 sm:grid-cols-[16rem_10rem_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <Field label="Client name">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <Field label="Status">
          <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as Organization["status"])}>
            {STATUSES.map((s) => <option key={s} value={s}>{CLIENT_STATUS_LABEL[s]}</option>)}
          </select>
        </Field>
        <Button type="submit" disabled={create.isPending || !name.trim()}>Create client</Button>
        <div className="sm:col-span-3"><ErrorMsg error={create.error} /></div>
      </form>
    </Panel>
  );
}

export default function Organizations() {
  const { data: me } = useMe();
  const [f, set, reset] = useUrlState({ q: "", status: "", archived: false });
  const [adding, setAdding] = useState(false);
  const list = useQuery({
    queryKey: ["orgs", f.q, f.archived],
    queryFn: () => api<Page<Organization>>(`/organizations?limit=200&include_archived=${f.archived}&q=${encodeURIComponent(f.q)}`),
  });
  const rows = (list.data?.items ?? []).filter((o) => !f.status || o.status === f.status);
  const columns: Column<Organization>[] = [
    { key: "name", header: "Name", cell: (o) => <Link to={clientRoute(o.id)} className="font-medium text-blue-700 hover:underline">{o.name}</Link> },
    {
      key: "status",
      header: "Status",
      cell: (o) => o.archived_at ? <StatusBadge tone="neutral">Archived</StatusBadge> : <StatusBadge tone={STATUS_TONE[o.status]}>{CLIENT_STATUS_LABEL[o.status]}</StatusBadge>,
    },
    { key: "contact", header: "Primary contact", cell: (o) => <PrimaryContact orgId={o.id} /> },
    { key: "sites", header: "Sites", numeric: true, cell: (o) => <SiteCount orgId={o.id} /> },
  ];
  return (
    <div className="space-y-4">
      <PageHeader title="Clients" actions={can(me, "org:write") && <Button onClick={() => setAdding(true)}>New client</Button>} />
      {adding && <NewClientPanel onClose={() => setAdding(false)} />}
      <div>
        <div className="mb-2 sm:w-64">
          <Field label="Search">
            <input className={inputCls} value={f.q} onChange={(e) => set({ q: e.target.value })} />
          </Field>
        </div>
        <FilterBar activeCount={[f.status, f.archived].filter(Boolean).length} onReset={reset}>
          <Field label="Status">
            <select className={inputCls} value={f.status} onChange={(e) => set({ status: e.target.value })}>
              <option value="">Any</option>
              {STATUSES.map((s) => <option key={s} value={s}>{CLIENT_STATUS_LABEL[s]}</option>)}
            </select>
          </Field>
          <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-0 sm:pb-2">
            <input type="checkbox" checked={f.archived} onChange={(e) => set({ archived: e.target.checked })} />
            Show archived
          </label>
        </FilterBar>
      </div>
      <ErrorMsg error={list.error} />
      <DataTable caption="Clients" columns={columns} rows={rows} rowKey={(o) => o.id} loading={list.isLoading} empty="No clients." />
    </div>
  );
}
