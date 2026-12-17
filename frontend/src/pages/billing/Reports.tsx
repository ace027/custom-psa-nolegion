import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { RecurringReport, RevenueReport, UnbilledReport, api } from "../../api";
import DataTable, { Column } from "../../components/DataTable";
import FilterBar from "../../components/FilterBar";
import Money from "../../components/Money";
import { EmptyState, Skeleton } from "../../components/States";
import useUrlState from "../../components/useUrlState";
import { fmtPeriod } from "../../format";
import { money } from "../../money";
import { Card, ErrorMsg, Field, inputCls } from "../../ui";
import ReportLayout, { PeriodFields, RANGE_ERROR } from "../reports/ReportLayout";

const dl = "text-sm text-blue-700 hover:underline";
const TABS = [["revenue", "Revenue"], ["unbilled", "Unbilled"], ["recurring", "Recurring"], ["export", "Export"]] as const;
const PRESETS: readonly (readonly [string, string])[] = [["month", "This month"], ["last_month", "Last month"], ["quarter", "This quarter"], ["ytd", "Year to date"], ["last12", "Last 12 months"], ["custom", "Custom"]] as const;

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Preset -> inclusive from/to dates (local time). Custom uses the typed dates; blank means the server default. */
function rangeDates(range: string, from: string, to: string, now = new Date()): { from: string; to: string } {
  const y = now.getFullYear();
  const m = now.getMonth();
  switch (range) {
    case "month": return { from: iso(new Date(y, m, 1)), to: iso(new Date(y, m + 1, 0)) };
    case "last_month": return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
    case "quarter": { const q = m - (m % 3); return { from: iso(new Date(y, q, 1)), to: iso(new Date(y, q + 3, 0)) }; }
    case "ytd": return { from: iso(new Date(y, 0, 1)), to: iso(now) };
    case "custom": return { from, to };
    default: return { from: iso(new Date(y, m - 11, 1)), to: iso(now) };
  }
}

export default function Reports() {
  const [u, set, reset] = useUrlState({ tab: "revenue", range: "last12", from: "", to: "" });
  const tab = TABS.some(([k]) => k === u.tab) ? u.tab : "revenue";
  const cur = rangeDates(u.range, u.from, u.to);
  const ok = !cur.from || !cur.to || cur.from <= cur.to;
  const last = useRef(cur);
  if (ok) last.current = cur;
  const r = ok ? cur : last.current;
  const qs = new URLSearchParams({ ...(r.from ? { from: r.from } : {}), ...(r.to ? { to: r.to } : {}) }).toString();
  const dated = tab === "revenue" || tab === "export";
  return (
    <ReportLayout title="Billing reports" subtitle="Figures come from finalized invoices, so they match what clients were billed. Downloads are recorded in the audit log." tabs={false}>
      <div className="space-y-4">
        <div role="tablist" aria-label="Report" className="flex flex-wrap gap-1 border-b border-slate-200">
          {TABS.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => set({ tab: k }, { replace: false })}
              className={`px-3 py-2 text-sm ${tab === k ? "border-b-2 border-blue-600 font-semibold text-slate-900" : "text-slate-500 hover:text-slate-900"}`}>{label}</button>
          ))}
        </div>
        {dated && (
          <FilterBar activeCount={u.range !== "last12" ? 1 : 0} onReset={reset}>
            <PeriodFields presets={PRESETS} range={u.range} from={u.from} to={u.to} onRange={(range) => set({ range, ...(range === "custom" ? { from: r.from, to: r.to } : { from: "", to: "" }) })} onDates={(d) => set(d)} />
          </FilterBar>
        )}
        {dated && !ok && <p role="alert" className="text-sm text-red-700">{RANGE_ERROR}</p>}
        <div role="tabpanel">
          {tab === "revenue" && <RevenueCard qs={qs ? `?${qs}` : ""} />}
          {tab === "unbilled" && <UnbilledCard />}
          {tab === "recurring" && <RecurringCard />}
          {tab === "export" && (
            <Card title="Invoice export for your accountant" actions={<a className={dl} href={`/api/v1/reports/invoices.csv${qs ? `?${qs}` : ""}`}>Download CSV</a>}>
              <p className="text-xs text-slate-500">One row per finalized or voided invoice by invoice date: totals, tax, paid, written off, balance and status, in dollars. Blank dates use the last 12 months.</p>
            </Card>
          )}
        </div>
      </div>
    </ReportLayout>
  );
}

type RevRow = RevenueReport["totals"] & { key: string; name: string; isTotal?: boolean };
const KINDS: [string, string, keyof RevenueReport["totals"]][] = [
  ["time", "Time", "time_cents"], ["product", "Products", "product_cents"], ["agreement", "Agreements", "agreement_cents"],
  ["project", "Projects", "project_cents"], ["manual", "Other", "manual_cents"], ["tax", "Tax", "tax_cents"],
];

function RevenueCard({ qs }: { qs: string }) {
  const [all, setAll] = useState(false);
  const q = useQuery({ queryKey: ["report", "revenue", qs], queryFn: () => api<RevenueReport>(`/reports/revenue${qs}`) });
  const d = q.data;
  const bold = (r: RevRow) => (r.isTotal ? "font-semibold" : "");
  const kinds = d ? KINDS.filter(([, , f]) => all || d.clients.some((c) => c[f] !== 0)) : KINDS;
  const hidden = d ? KINDS.length - kinds.length : 0;
  const cols: Column<RevRow>[] = [
    { key: "client", header: "Client", cell: (r) => <span className={bold(r)}>{r.name}</span> },
    { key: "invoices", header: "Invoices", numeric: true, cell: (r) => <span className={bold(r)}>{r.invoices}</span> },
    ...kinds.map(([key, header, f]): Column<RevRow> => ({ key, header, numeric: true, cell: (r) => <Money cents={r[f] as number} className={bold(r)} /> })),
    { key: "total", header: "Total", numeric: true, cell: (r) => <Money cents={r.total_cents} className="font-semibold" /> },
  ];
  const rows: RevRow[] = d && d.clients.length > 0
    ? [...d.clients.map((c) => ({ ...c, key: String(c.organization_id), name: c.organization_name })), { ...d.totals, key: "total", name: "Total", isTotal: true }]
    : [];
  return (
    <Card title="Revenue" actions={<a className={dl} href={`/api/v1/reports/revenue.csv${qs}`}>Download CSV</a>}>
      <ErrorMsg error={q.error} />
      {!d && !q.error && <Skeleton />}
      {d && (
        <div className="space-y-3">
          <p className="text-xs text-slate-500">Finalized, non-void invoices by invoice date, {d.start} to {d.end}. Excludes tax from the kind columns; Total includes it.</p>
          {(hidden > 0 || all) && (
            <button type="button" className={dl} onClick={() => setAll(!all)}>{all ? "Hide empty columns" : "Show all columns"}</button>
          )}
          <DataTable columns={cols} rows={rows} rowKey={(r) => r.key} caption="Revenue by client" empty="No invoices in this range." />
          <h3 className="text-sm font-medium">By month</h3>
          <ul className="space-y-0.5 text-sm">
            {(() => {
              const max = Math.max(1, ...d.months.map((m) => m.total_cents));
              return d.months.map((m) => m.invoices === 0 && m.total_cents === 0 ? (
                <li key={m.month} className="flex items-center gap-2 text-xs text-slate-500"><span className="w-20">{fmtPeriod(m.month)}</span><span>No invoices</span></li>
              ) : (
                <li key={m.month} className="flex items-center gap-2">
                  <span className="w-20 text-slate-500">{fmtPeriod(m.month)}</span>
                  <span className="h-3 rounded bg-blue-500" style={{ width: `${Math.max(0, (m.total_cents / max) * 60)}%` }} />
                  <span className="tabular-nums">{money(m.total_cents)}</span>
                </li>
              ));
            })()}
          </ul>
        </div>
      )}
    </Card>
  );
}

type UnbRow = UnbilledReport["rows"][number] & { key: string; isTotal?: boolean };

function UnbilledCard() {
  const q = useQuery({ queryKey: ["report", "unbilled"], queryFn: () => api<UnbilledReport>("/reports/unbilled") });
  const d = q.data;
  const hrs = (min: number) => (min / 60).toFixed(2);
  const cols: Column<UnbRow>[] = [
    { key: "client", header: "Client", cell: (r) => <span className={r.isTotal ? "font-semibold" : ""}>{r.organization_name}</span> },
    { key: "hours", header: "Hours", numeric: true, cell: (r) => <>{hrs(r.billable_minutes)}{r.unpriced_minutes > 0 && <span className="ml-1 text-amber-700" title="Hours with no hourly rate set">({hrs(r.unpriced_minutes)} unpriced)</span>}</> },
    { key: "time", header: "Time", numeric: true, cell: (r) => <Money cents={r.time_value_cents} /> },
    { key: "charges", header: "Charges", numeric: true, cell: (r) => <Money cents={r.charges_cents} /> },
    { key: "expenses", header: "Expenses", numeric: true, cell: (r) => <Money cents={r.expenses_cents} /> },
    { key: "total", header: "Total", numeric: true, cell: (r) => <Money cents={r.total_cents} className="font-semibold" /> },
    { key: "oldest", header: "Oldest", className: "text-slate-500", cell: (r) => r.isTotal ? "" : r.oldest_work_date },
  ];
  const rows: UnbRow[] = d && d.rows.length > 0
    ? [...d.rows.map((r) => ({ ...r, key: String(r.organization_id) })), { ...(d.totals as UnbRow), key: "total", organization_name: "Total", isTotal: true }]
    : [];
  return (
    <Card title="Unbilled work" actions={<a className={dl} href="/api/v1/reports/unbilled.csv">Download CSV</a>}>
      <ErrorMsg error={q.error} />
      {!d && !q.error && <Skeleton />}
      {d && (
        <div className="space-y-3">
          <p className="text-xs text-slate-500">Billable time, one-off charges and client expenses not yet on an invoice, up to {d.through}. Time is priced at today's rates before tax; time with no rate is shown as hours, not dollars.</p>
          <DataTable columns={cols} rows={rows} rowKey={(r) => r.key} caption="Unbilled work by client" empty="Nothing unbilled." />
        </div>
      )}
    </Card>
  );
}

function RecurringCard() {
  const [months, setMonths] = useState(12);
  const q = useQuery({ queryKey: ["report", "recurring", months], queryFn: () => api<RecurringReport>(`/reports/recurring?months=${months}`) });
  const cols: Column<RecurringReport["months"][number]>[] = [
    { key: "month", header: "Month", cell: (m) => fmtPeriod(m.month) },
    { key: "clients", header: "Clients", numeric: true, cell: (m) => m.clients },
    { key: "agreements", header: "Agreements", numeric: true, cell: (m) => m.agreements },
    { key: "contracted", header: "Contracted", numeric: true, cell: (m) => <Money cents={m.contracted_cents} /> },
    { key: "invoiced", header: "Invoiced", numeric: true, cell: (m) => <Money cents={m.invoiced_cents} /> },
  ];
  return (
    <Card title="Recurring revenue" actions={<a className={dl} href={`/api/v1/reports/recurring.csv?months=${months}`}>Download CSV</a>}>
      <div className="w-32"><Field label="Months"><input className={inputCls} type="number" min={1} max={36} value={months} onChange={(e) => setMonths(Math.min(36, Math.max(1, Number(e.target.value) || 1)))} /></Field></div>
      <ErrorMsg error={q.error} />
      <p className="my-2 text-xs text-slate-500"><b>Contracted</b> applies today's quantity and price to every month (what the monthly run would bill); <b>invoiced</b> is what agreement lines were actually billed for that month.</p>
      {!q.data && !q.error && <Skeleton />}
      {q.data && <DataTable columns={cols} rows={q.data.months} rowKey={(m) => m.month} caption="Recurring revenue by month" empty={<EmptyState message="No recurring revenue in this period." />} />}
    </Card>
  );
}
