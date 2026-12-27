import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { CsatSummary, Dashboard as DashboardData, api, reportsApi } from "../api";
import { can, useMe } from "../auth";
import { money } from "../money";
import { fmtDuration, fmtPercent } from "../format";
import { Card, ErrorMsg } from "../ui";
import { daysLeft, useOpenRenewals } from "./crm/Renewals";
import { QueryStatus } from "./reports/SlaReport";
import TicketTable from "./TicketTable";
import { clientRoute } from "../clientScope";

export default function Dashboard() {
  const q = useQuery({ queryKey: ["dashboard"], queryFn: () => api<DashboardData>("/dashboard"), refetchInterval: 60_000 });
  const d = q.data;
  const { data: me } = useMe();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
      <ErrorMsg error={q.error} />
      {d && d.counts.mail_set_aside > 0 && (
        <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {d.counts.mail_set_aside === 1 ? "1 incoming email" : `${d.counts.mail_set_aside} incoming emails`} could not be turned into a ticket.{" "}
          <Link className="font-medium underline" to="/admin/settings/mail">Review</Link>
        </p>
      )}
      {d && (
        <>
          {d.sla_at_risk.length > 0 && (
            <Card title="SLA at risk or breached">
              <TicketTable tickets={d.sla_at_risk} />
            </Card>
          )}
          <Card title="My open tickets">
            <TicketTable tickets={d.my_open} empty="Nothing assigned to you." hideAssignee />
          </Card>
          <Card title="Unassigned">
            <TicketTable tickets={d.unassigned} empty="Everything is assigned." hideAssignee />
          </Card>
        </>
      )}
      <MyWeek counts={d?.counts} noRisk={!!d && d.sla_at_risk.length === 0} />
      {d && <CsatCard />}
      {d && can(me, "crm:read") && <RenewalsCard />}
      {can(me, "report:read") && <Business />}
    </div>
  );
}

function CsatCard() {
  const q = useQuery({ queryKey: ["csat-summary"], queryFn: () => api<CsatSummary>("/csat/summary?days=90") });
  const { data: me } = useMe();
  const s = q.data;
  if (!s || s.requested === 0) return null;
  return (
    <Card title="Customer satisfaction (last 90 days)" actions={can(me, "report:read") && <Link className="text-sm text-blue-700 hover:underline" to="/reports/satisfaction">Full report</Link>}>
      <p className="text-sm">
        <b className="text-2xl">{s.average === null ? "–" : s.average.toFixed(2)}</b>
        <span className="text-slate-500"> / 5 average · {s.responses} of {s.requested} surveys answered</span>
      </p>
      <ul className="mt-2 flex gap-4 text-sm text-slate-600">
        {[5, 4, 3, 2, 1].map((n) => <li key={n}>{n}★ {s.distribution[String(n)] ?? 0}</li>)}
      </ul>
    </Card>
  );
}

function RenewalsCard() {
  const q = useOpenRenewals();
  const rows = (q.data ?? []).slice(0, 5);
  return (
    <Card title="Renewals due" actions={<Link className="text-sm text-blue-700 hover:underline" to="/crm/renewals">All renewals</Link>}>
      <ErrorMsg error={q.error} />
      {q.data && rows.length === 0 && <p className="text-sm text-slate-500">No renewals are due.</p>}
      <ul className="divide-y divide-slate-100 text-sm">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap justify-between gap-2 py-1.5">
            <span><Link className="text-blue-700 hover:underline" to={clientRoute(r.organization_id)}>{r.organization_name}</Link> · {r.agreement_name}</span>
            <span className="text-slate-600">{r.due_on} ({daysLeft(r.due_on)} days)</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// A tile with a page behind it is a link and shows a chevron; a display-only tile has no hover state.
function Tile({ label, value, to, warn }: { label: string; value: string; to?: string; warn?: boolean }) {
  const body = (
    <>
      <div className="text-xl font-semibold tabular-nums">{value}</div>
      <div className="text-slate-500">{label}</div>
      {to && <span aria-hidden="true" className="absolute right-3 top-3 text-slate-400">›</span>}
    </>
  );
  const cls = `relative block rounded-xl border px-4 py-3 shadow-card ${warn ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-surface"}`;
  return to ? <Link to={to} className={`${cls} hover:border-blue-400`}>{body}</Link> : <div className={cls}>{body}</div>;
}

// Whole-number percent from basis points; 'No data yet' when there is nothing to measure.
function pct(bp: number | null | undefined, n?: number) {
  if (bp == null) return "No data yet";
  return fmtPercent(bp / 100) + (n === undefined ? "" : ` of ${n}`);
}

// Whole dollars with a proper minus sign.
const usd = (cents: number) => money(Math.round(cents / 100) * 100).replace(".00", "").replace("-", "−");

function MyWeek({ counts, noRisk }: { counts?: DashboardData["counts"]; noRisk: boolean }) {
  const q = useQuery({ queryKey: ["dashboard-me"], queryFn: reportsApi.myDashboard, refetchInterval: 60_000 });
  const [more, setMore] = useState(false);
  const d = q.data;
  // On phones only the first four tiles show until "More" is pressed.
  const extra = more ? "" : "hidden sm:block";
  return (
    <Card title="My week">
      <QueryStatus q={q} />
      {noRisk && <p className="mb-3 text-sm text-slate-500">Nothing at risk.</p>}
      {d && (
        <div aria-busy={q.isFetching} className={`space-y-3 text-sm ${q.isFetching ? "opacity-60" : ""}`}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <Tile label="My open tickets" value={String(d.open_tickets)} to="/tickets?assignee=me" />
            <Tile label="My SLA at risk" value={String(d.sla_at_risk)} warn={d.sla_at_risk > 0} />
            <Tile label="Appointments today" value={String(d.appointments_today)} to="/dispatch" />
            <Tile label="Logged this week" value={fmtDuration(d.week.logged_minutes)} to="/timesheet" />
            <div className={extra}><Tile label="My SLA breached" value={String(d.sla_breached)} warn={d.sla_breached > 0} /></div>
            <div className={extra}><Tile label="Billable this week" value={fmtDuration(d.week.billable_minutes)} /></div>
            <div className={extra}><Tile label="Capacity this week" value={fmtDuration(d.week.capacity_minutes)} /></div>
            <div className={extra}><Tile label="My utilisation" value={pct(d.week.utilisation_bp)} /></div>
          </div>
          <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="min-h-11 text-blue-700 hover:underline sm:hidden">
            {more ? "Fewer" : "More"}
          </button>
        </div>
      )}
      {counts && (
        <div className="mt-3 grid grid-cols-3 gap-3 text-sm">
          <Tile label="Open" value={String(counts.open)} to="/tickets" />
          <Tile label="Unassigned" value={String(counts.unassigned)} to="/tickets?assignee=none" />
          <Tile label="Needs triage" value={String(counts.needs_triage)} to="/tickets?triage=true" warn={counts.needs_triage > 0} />
        </div>
      )}
    </Card>
  );
}

function Business() {
  const q = useQuery({ queryKey: ["dashboard-business"], queryFn: reportsApi.managerDashboard, refetchInterval: 60_000 });
  const d = q.data;
  return (
    <Card title="Business">
      <QueryStatus q={q} />
      {d && (
        <div aria-busy={q.isFetching} className={`space-y-3 text-sm ${q.isFetching ? "opacity-60" : ""}`}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <Tile label="Revenue month to date" value={usd(d.revenue_mtd_cents)} to="/billing/reports" />
            <Tile label="Margin month to date" value={usd(d.margin_mtd_cents)} to="/reports/profitability" />
            <Tile label="Margin % month to date" value={pct(d.margin_mtd_bp)} to="/reports/profitability" />
            <Tile label="Receivables (AR) total" value={usd(d.ar_total_cents)} to="/reports/aging" />
            <Tile label="Unbilled work" value={usd(d.unbilled_cents)} to="/billing/reports" />
            <Tile label="SLA first response met, 30 days" value={pct(d.sla_30d.first_response_met_bp, d.sla_30d.n)} to="/reports/sla" />
            <Tile label="SLA resolution met, 30 days" value={pct(d.sla_30d.resolution_met_bp, d.sla_30d.n)} to="/reports/sla" />
            <Tile label="Team utilisation last week" value={pct(d.team_utilisation_last_week_bp)} to="/reports/utilisation" />
          </div>
          <div>
            <h3 className="mb-1 font-medium text-slate-700">Receivables by days past due</h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <Tile label="Current" value={usd(d.ar_buckets.current_cents)} to="/reports/aging" />
              <Tile label="1-30" value={usd(d.ar_buckets.d1_30_cents)} to="/reports/aging" />
              <Tile label="31-60" value={usd(d.ar_buckets.d31_60_cents)} to="/reports/aging" />
              <Tile label="61-90" value={usd(d.ar_buckets.d61_90_cents)} to="/reports/aging" />
              <Tile label="90+" value={usd(d.ar_buckets.d90_plus_cents)} to="/reports/aging" warn={d.ar_buckets.d90_plus_cents > 0} />
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
