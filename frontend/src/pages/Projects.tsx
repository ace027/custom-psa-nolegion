import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BillingMode, api, Organization, Page, PROJECT_STATUSES, PROJECT_STATUS_LABEL, ProjectInput, ProjectStatus, ProjectSummary, projectsApi } from "../api";
import { can, useMe } from "../auth";
import DataTable, { Column } from "../components/DataTable";
import FilterBar from "../components/FilterBar";
import Money from "../components/Money";
import PageHeader from "../components/PageHeader";
import Panel from "../components/Panel";
import StatusBadge, { Tone } from "../components/StatusBadge";
import { Skeleton } from "../components/States";
import { useToast } from "../components/Toast";
import useUrlState from "../components/useUrlState";
import { fmtDuration } from "../format";
import { parseMoney } from "../money";
import { Button, ErrorMsg, Field, inputCls } from "../ui";

export const MODE_LABEL: Record<BillingMode, string> = { fixed_fee: "Fixed fee", tm: "Time & materials" };
export const PROJECT_TONE: Record<ProjectStatus, Tone> = { active: "info", on_hold: "warning", completed: "success", cancelled: "neutral", draft: "neutral" };

export function useOrgOptions() {
  return useQuery({
    queryKey: ["orgs-options"],
    queryFn: () => api<Page<Organization>>("/organizations?limit=200&include_archived=false&q="),
  });
}

/** Thin bar of cost against a budget; danger colour over 100 %. */
export function UsedBar({ cost, cap }: { cost: number; cap: number }) {
  const pct = Math.round((cost / cap) * 100);
  const over = pct > 100;
  return (
    <div className="flex items-center gap-2">
      <div role="progressbar" aria-label="Used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(pct, 100)} className="h-1.5 w-20 rounded-full bg-slate-100">
        <div className={`h-1.5 rounded-full ${over ? "bg-red-600" : "bg-blue-600"}`} style={{ width: `${Math.min(pct, 100)}%` }} />
      </div>
      <span className={`text-xs tabular-nums ${over ? "font-semibold text-red-700" : "text-slate-600"}`}>{pct}%</span>
    </div>
  );
}

type Part = "actual" | "remaining" | "used";
// One query per row, shared by key with the client page; the cell shows a skeleton while it loads.
function BudgetCell({ p, part }: { p: ProjectSummary; part: Part }) {
  const b = useQuery({ queryKey: ["project-budget", p.id], queryFn: () => projectsApi.budget(p.id) });
  if (b.isError) return <span title="Budget unavailable">—</span>;
  if (!b.data) return <Skeleton lines={1} />;
  if (part === "actual") return <>{fmtDuration(b.data.actual_minutes)}</>;
  if (part === "remaining") {
    return (
      <span className="inline-flex items-center justify-end gap-1">
        <Money cents={b.data.remaining_cents} />
        {b.data.over_budget && <StatusBadge tone="danger">Over budget</StatusBadge>}
      </span>
    );
  }
  if (p.billing_mode !== "tm" || !p.budget_cents || b.data.cost_at_rates_cents === null) return <>—</>;
  return <UsedBar cost={b.data.cost_at_rates_cents} cap={p.budget_cents} />;
}

export default function Projects() {
  const { data: me } = useMe();
  const canWrite = can(me, "project:write");
  const showMoney = can(me, "invoice:read");
  const [adding, setAdding] = useState(false);
  const [f, setF, reset] = useUrlState({ client: "", status: "" });
  const orgs = useOrgOptions();
  const list = useQuery({
    queryKey: ["projects", f.client, f.status],
    queryFn: () => projectsApi.list({ organization_id: f.client ? Number(f.client) : undefined, status: f.status as ProjectStatus | "" }),
  });
  const columns: Column<ProjectSummary>[] = [
    { key: "name", header: "Name", cell: (p) => <Link className="text-blue-700 hover:underline" to={`/projects/${p.id}`}>{p.name}</Link> },
    { key: "client", header: "Client", cell: (p) => p.organization_name },
    { key: "status", header: "Status", cell: (p) => <StatusBadge tone={PROJECT_TONE[p.status]}>{PROJECT_STATUS_LABEL[p.status]}</StatusBadge> },
    { key: "mode", header: "Mode", cell: (p) => (p.billing_mode ? MODE_LABEL[p.billing_mode] : "—") },
    ...(showMoney
      ? [{ key: "budget", header: "Budget or fee", numeric: true, cell: (p) => <Money cents={p.billing_mode === "fixed_fee" ? p.fixed_fee_cents : p.billing_mode === "tm" ? p.budget_cents : null} /> } as Column<ProjectSummary>]
      : []),
    { key: "actual", header: "Actual", numeric: true, cell: (p) => <BudgetCell p={p} part="actual" /> },
    ...(showMoney
      ? [
          { key: "remaining", header: "Remaining", numeric: true, cell: (p) => <BudgetCell p={p} part="remaining" /> } as Column<ProjectSummary>,
          { key: "used", header: "Used", cell: (p) => <BudgetCell p={p} part="used" /> } as Column<ProjectSummary>,
        ]
      : []),
  ];
  return (
    <div>
      <PageHeader title="Projects" actions={canWrite && !adding ? <Button onClick={() => setAdding(true)}>New project</Button> : undefined} />
      {adding && (
        <div className="mb-4">
          <Panel title="New project" onClose={() => setAdding(false)}>
            <CreateProject canBill={can(me, "billing:write")} defaultOrg={f.client} />
          </Panel>
        </div>
      )}
      <FilterBar activeCount={(f.client ? 1 : 0) + (f.status ? 1 : 0)} onReset={reset}>
        <Field label="Client">
          <select className={inputCls} value={f.client} onChange={(e) => setF({ client: e.target.value })}>
            <option value="">All clients</option>
            {(orgs.data?.items ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </Field>
        <Field label="Status">
          <select className={inputCls} value={f.status} onChange={(e) => setF({ status: e.target.value })}>
            <option value="">All statuses</option>
            {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{PROJECT_STATUS_LABEL[s]}</option>)}
          </select>
        </Field>
      </FilterBar>
      <ErrorMsg error={list.error} />
      <DataTable caption="All projects" columns={columns} rows={list.data ?? []} loading={list.isLoading} rowKey={(p) => p.id} empty="No projects yet." />
    </div>
  );
}

function CreateProject({ canBill, defaultOrg }: { canBill: boolean; defaultOrg: string }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const orgs = useOrgOptions();
  const [f, setF] = useState({ org: "", name: "", start: "", due: "", description: "", mode: "", fee: "", budget: "", taxable: false });
  const create = useMutation({
    mutationFn: () => {
      const json: ProjectInput = {
        organization_id: Number(f.org || defaultOrg),
        name: f.name,
        description: f.description || null,
        start_date: f.start || null,
        due_date: f.due || null,
      };
      if (canBill && f.mode) {
        json.billing_mode = f.mode as BillingMode;
        json.taxable = f.taxable;
        if (f.mode === "fixed_fee") {
          const c = parseMoney(f.fee);
          if (c === null || c <= 0) throw new Error("Enter the fixed fee, e.g. 2500.00");
          json.fixed_fee_cents = c;
        } else if (f.budget.trim()) {
          const c = parseMoney(f.budget);
          if (c === null || c <= 0) throw new Error("Enter a valid budget, e.g. 1000.00");
          json.budget_cents = c;
        }
      }
      return projectsApi.create(json);
    },
    onSuccess: (p) => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      toast({ message: `Project "${p.name}" created` });
      nav(`/projects/${p.id}`);
    },
  });
  return (
    <form
        className="grid gap-3 sm:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <Field label="Project client">
          <select className={inputCls} required value={f.org || defaultOrg} onChange={(e) => setF({ ...f, org: e.target.value })}>
            <option value="">Choose…</option>
            {(orgs.data?.items ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </Field>
        <Field label="Project name"><input className={inputCls} required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Start date"><input className={inputCls} type="date" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field>
        <Field label="Due date"><input className={inputCls} type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></Field>
        <div className="sm:col-span-2"><Field label="Description"><textarea className={inputCls} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field></div>
        {canBill && (
          <>
            <Field label="Billing mode">
              <select className={inputCls} value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}>
                <option value="">Decide later</option>
                <option value="fixed_fee">Fixed fee</option>
                <option value="tm">Time & materials</option>
              </select>
            </Field>
            {f.mode === "fixed_fee" && <Field label="Fixed fee ($)"><input className={inputCls} value={f.fee} onChange={(e) => setF({ ...f, fee: e.target.value })} /></Field>}
            {f.mode === "tm" && <Field label="Budget ($)"><input className={inputCls} value={f.budget} onChange={(e) => setF({ ...f, budget: e.target.value })} /></Field>}
            {f.mode && (
              <label className="flex items-end gap-1 text-sm"><input type="checkbox" checked={f.taxable} onChange={(e) => setF({ ...f, taxable: e.target.checked })} />Taxable</label>
            )}
          </>
        )}
        <div className="col-span-full space-y-2">
          <ErrorMsg error={create.error} />
          <Button type="submit" disabled={create.isPending}>Create project</Button>
        </div>
    </form>
  );
}
