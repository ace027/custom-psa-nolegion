import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Invoice, Run, RunDetail, api } from "../../api";
import { can, useMe } from "../../auth";
import ConfirmInline from "../../components/ConfirmInline";
import DataTable, { Column } from "../../components/DataTable";
import Money from "../../components/Money";
import PageHeader from "../../components/PageHeader";
import Panel from "../../components/Panel";
import { EmptyState, ErrorState, Skeleton } from "../../components/States";
import StatusBadge, { invoiceBadge, runBadge } from "../../components/StatusBadge";
import { fmtDateTime, fmtPeriod, fmtPeriodLong } from "../../format";
import { money } from "../../money";
import { Button, Card, ErrorMsg, Field, inputCls } from "../../ui";

const linkCls = "font-medium text-blue-700 hover:underline";
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** Today as YYYY-MM-DD in the browser's calendar. */
const isoToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** invoiceBadge for an API invoice (whose balance is null on drafts). */
export const badgeOf = (inv: Invoice) => invoiceBadge({ ...inv, balance_cents: inv.balance_cents ?? undefined });

export type MenuItem = { label: string; onSelect?: () => void; href?: string; to?: string; danger?: boolean };

/** '⋯ More' disclosure menu for a page header. Destructive items go last, in red. */
export function MoreMenu({ items }: { items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>("a, button")?.focus();
  }, [open]);
  if (items.length === 0) return null;
  const close = () => {
    setOpen(false);
    btn.current?.focus();
  };
  const ordered = [...items.filter((i) => !i.danger), ...items.filter((i) => i.danger)];
  const itemCls = (danger?: boolean) =>
    `flex min-h-11 w-full items-center rounded-md px-3 text-left text-sm hover:bg-slate-100 sm:min-h-9 ${danger ? "text-red-700" : "text-slate-700"}`;
  return (
    <div
      className="relative"
      onKeyDown={(e) => e.key === "Escape" && open && close()}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOpen(false)}
    >
      <button
        ref={btn}
        type="button"
        aria-label="More actions"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((o) => !o)}
        className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-1.5 text-sm font-medium hover:bg-slate-100"
      >
        <span aria-hidden="true">⋯ </span>More
      </button>
      {open && (
        <div ref={list} id={listId} className="absolute right-0 top-full z-30 mt-1 w-56 rounded-lg border border-slate-200 bg-surface p-1 shadow-card">
          {ordered.map((i) =>
            i.href ? (
              <a key={i.label} className={itemCls(i.danger)} href={i.href} onClick={() => setOpen(false)}>{i.label}</a>
            ) : i.to ? (
              <Link key={i.label} className={itemCls(i.danger)} to={i.to}>{i.label}</Link>
            ) : (
              <button key={i.label} type="button" className={itemCls(i.danger)} onClick={() => { setOpen(false); i.onSelect?.(); }}>{i.label}</button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

/** This month and the previous two, as YYYY-MM. */
function recentMonths(now = new Date()) {
  return [0, 1, 2].map((back) => {
    const d = new Date(now.getFullYear(), now.getMonth() - back, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
}

export function RunList() {
  const { data: me } = useMe();
  const nav = useNavigate();
  const qc = useQueryClient();
  const months = recentMonths();
  const [open, setOpen] = useState(false);
  const [period, setPeriod] = useState(months[0]);
  const runs = useQuery({ queryKey: ["runs"], queryFn: () => api<Run[]>("/billing-runs") });
  const start = useMutation({
    mutationFn: () => api<RunDetail>("/billing-runs", { method: "POST", json: { period } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["runs"] });
      nav(`/billing/runs/${r.id}`);
    },
  });
  const canStart = can(me, "billing:write");
  const startButton = canStart && <Button onClick={() => setOpen(true)}>Start billing run</Button>;
  const columns: Column<Run>[] = [
    { key: "period", header: "Period", cell: (r) => <Link className={linkCls} to={`/billing/runs/${r.id}`}>{fmtPeriod(r.period_start)}</Link> },
    { key: "status", header: "Status", cell: (r) => { const b = runBadge(r.status); return <StatusBadge tone={b.tone}>{b.label}</StatusBadge>; } },
    { key: "invoices", header: "Invoices", numeric: true, cell: (r) => r.invoice_count },
    { key: "total", header: "Total", numeric: true, cell: (r) => <Money cents={r.total_cents} /> },
    { key: "warnings", header: "Warnings", cell: (r) => r.warnings.length > 0 && <StatusBadge tone="warning">{plural(r.warnings.length, "warning")}</StatusBadge> },
  ];
  return (
    <div>
      <PageHeader
        title="Monthly runs"
        subtitle="Each month: start a run (draft invoices from agreements, billable time and product charges), review the drafts, then finalize to number and freeze them."
        actions={!open && startButton}
      />
      {open && (
        <div className="mb-4">
          <Panel title="Start billing run" onClose={() => setOpen(false)}>
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); start.mutate(); }}>
              <div className="max-w-xs">
                <Field label="Month">
                  <select className={inputCls} value={period} onChange={(e) => setPeriod(e.target.value)}>
                    {months.map((m) => <option key={m} value={m}>{fmtPeriodLong(`${m}-01`)}</option>)}
                  </select>
                </Field>
              </div>
              <p className="text-sm text-slate-600">Builds draft invoices from agreements, unbilled time and charges. Nothing is sent or numbered until you finalize.</p>
              <ErrorMsg error={start.error} />
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button type="submit" disabled={start.isPending}>Start run</Button>
                <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              </div>
            </form>
          </Panel>
        </div>
      )}
      <ErrorState error={runs.error} onRetry={() => runs.refetch()} />
      {!runs.error && (
        <DataTable
          caption="Billing runs"
          columns={columns}
          rows={runs.data ?? []}
          loading={runs.isLoading}
          rowKey={(r) => r.id}
          empty={<EmptyState message="No billing runs yet. Start one to build this month's draft invoices." action={!open && startButton} />}
        />
      )}
    </div>
  );
}

type RunRow = Invoice & { isTotal?: true };

export function RunPage() {
  const id = Number(useParams().id);
  const { data: me } = useMe();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["run", id], queryFn: () => api<RunDetail>(`/billing-runs/${id}`) });
  const [date, setDate] = useState(isoToday);
  const [confirm, setConfirm] = useState<null | "finalize" | "cancel">(null);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const act = useMutation({
    mutationFn: ({ path, json }: { path: string; json?: object }) => api<RunDetail>(`/billing-runs/${id}/${path}`, { method: "POST", json }),
    onSuccess: () => {
      setConfirm(null);
      qc.invalidateQueries();
    },
  });
  const run = q.data;
  if (!run) return q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : <Skeleton lines={6} />;
  const fin = can(me, "billing:finalize");
  const open = run.status === "draft" || run.status === "reviewed";
  const month = fmtPeriodLong(run.period_start);
  const badge = runBadge(run.status);
  const count = plural(run.invoice_count, "invoice");
  const live = run.invoices.filter((i) => i.status !== "void");
  const sum = (k: "subtotal_cents" | "tax_cents" | "total_cents") => live.reduce((s, i) => s + i[k], 0);
  const totalRow = { id: -1, isTotal: true, subtotal_cents: sum("subtotal_cents"), tax_cents: sum("tax_cents"), total_cents: sum("total_cents") } as RunRow;
  const toggle = (invId: number) =>
    setExpanded((s) => {
      const next = new Set(s);
      if (next.has(invId)) next.delete(invId);
      else next.add(invId);
      return next;
    });

  const columns: Column<RunRow>[] = [
    { key: "client", header: "Client", cell: (i) => (i.isTotal ? <b>Total</b> : i.organization_name) },
    {
      key: "invoice",
      header: "Invoice",
      cell: (i) => !i.isTotal && <Link className={linkCls} to={`/billing/invoices/${i.id}`}>{i.number ?? `Draft #${i.id}`}</Link>,
    },
    {
      key: "status",
      header: "Status",
      cell: (i) => { if (i.isTotal) return null; const b = badgeOf(i); return <StatusBadge tone={b.tone}>{b.label}</StatusBadge>; },
    },
    { key: "subtotal", header: "Subtotal", numeric: true, cell: (i) => <Money cents={i.subtotal_cents} className={i.isTotal ? "font-semibold" : ""} /> },
    { key: "tax", header: "Tax", numeric: true, cell: (i) => <Money cents={i.tax_cents} className={i.isTotal ? "font-semibold" : ""} /> },
    { key: "total", header: "Total", numeric: true, cell: (i) => <Money cents={i.total_cents} className="font-semibold" /> },
    {
      key: "warnings",
      header: "Warnings",
      cell: (i) => {
        if (i.isTotal) return null;
        if (i.status === "void") return i.void_reason && <span className="text-slate-500">Voided: {i.void_reason}</span>;
        if (i.warnings.length === 0) return null;
        const shown = expanded.has(i.id);
        return (
          <div className="whitespace-normal">
            <button type="button" aria-expanded={shown} onClick={() => toggle(i.id)} className="rounded-full">
              <StatusBadge tone="warning">{plural(i.warnings.length, "warning")} {shown ? "▴" : "▾"}</StatusBadge>
            </button>
            {shown && <ul className="mt-1 list-disc pl-5 text-xs text-amber-800">{i.warnings.map((w, n) => <li key={n}>{w}</li>)}</ul>}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        breadcrumb={<Link className="hover:underline" to="/billing/runs">← Monthly runs</Link>}
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span>{month} run</span>
            <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
          </span>
        }
        subtitle={`${count} · ${money(run.total_cents)}`}
        actions={
          fin &&
          open && (
            <>
              {run.status === "draft" && <Button disabled={act.isPending} onClick={() => act.mutate({ path: "review" })}>Mark reviewed</Button>}
              {run.status === "reviewed" && <Button onClick={() => setConfirm("finalize")}>Finalize all invoices</Button>}
              <MoreMenu items={[{ label: "Cancel run", danger: true, onSelect: () => setConfirm("cancel") }]} />
            </>
          )
        }
      />
      {fin && run.status === "draft" && (
        <p className="text-sm text-slate-600">Open each invoice, fix anything that looks wrong (quantities, mid-month changes, credits), then mark the run reviewed.</p>
      )}
      {confirm === "finalize" && (
        <ConfirmInline
          prompt={`Finalize ${count} for ${month}, total ${money(run.total_cents)}?`}
          summary={
            <div className="space-y-2">
              <label className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-700">
                Invoice date
                <input type="date" required className={`${inputCls} w-auto`} value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
              <p>Invoices are numbered and can no longer be edited.</p>
            </div>
          }
          confirmLabel={`Finalize ${count}`}
          onConfirm={() => act.mutate({ path: "finalize", json: date ? { invoice_date: date } : {} })}
          onCancel={() => setConfirm(null)}
        />
      )}
      {confirm === "cancel" && (
        <ConfirmInline
          danger
          prompt={`Cancel the ${month} run and discard its ${plural(run.invoice_count, "draft invoice")}?`}
          confirmLabel="Cancel run"
          onConfirm={() => act.mutate({ path: "cancel" })}
          onCancel={() => setConfirm(null)}
        />
      )}
      <ErrorMsg error={act.error} />
      {run.warnings.length > 0 && (
        <Card title={`Warnings (${run.warnings.length}): read before finalizing`}>
          <ul className="list-disc pl-5 text-sm text-amber-800">{run.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </Card>
      )}
      <DataTable
        caption={`Invoices in the ${month} run`}
        columns={columns}
        rows={run.invoices.length > 0 ? [...run.invoices, totalRow] : []}
        rowKey={(i) => i.id}
        empty="This run has no invoices."
      />
      <p className="text-xs text-slate-500">
        Reviewed {fmtDateTime(run.reviewed_at)} · Finalized {fmtDateTime(run.finalized_at)}. Time logged after a run started is not included; use "Add unbilled" on a draft invoice, or it goes on next month's run.
      </p>
    </div>
  );
}
