import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ALERT_SEVERITY_LABEL, PostureCounts, SECURITY_CHECK_LABEL, SETTING_CHECKS, SecurityCheck, SecurityFinding, SecurityOverview, SecurityUnmeasured, api, isSettingCheck, securityCheckText, securityTabs } from "../api";
import { can, useMe } from "../auth";
import { clientRoute } from "../clientScope";
import ConfirmInline from "../components/ConfirmInline";
import DataTable, { Column } from "../components/DataTable";
import FilterBar from "../components/FilterBar";
import PageHeader from "../components/PageHeader";
import { ErrorState, Skeleton } from "../components/States";
import StatusBadge, { Tone } from "../components/StatusBadge";
import useUrlState from "../components/useUrlState";
import { useToast } from "../components/Toast";
import { fmtDate, fmtDateTime, fmtRelative } from "../format";
import { useAllOrgs } from "../lookups";
import { Button, Card, ErrorMsg, Field, inputCls } from "../ui";
import AcceptRiskForm from "./AcceptRiskForm";
import SecurityHistory from "./SecurityHistory";
import SecurityReports from "./SecurityReports";
import SecurityScore from "./SecurityScore";
import SecuritySharing from "./SecuritySharing";
import SecuritySettings, { NotMeasured, SoftwareRules } from "./SecuritySettings";

const CHECKS: SecurityCheck[] = ["alerts", "os", "silent", "unmanaged", "warranty"];
const FILTERS: SecurityCheck[] = ["alerts", "os", "os_ending", "silent", "unmanaged", "warranty", ...SETTING_CHECKS];
const NOT_MEASURED = ["weaknesses in programs that no rule covers", "network equipment", "services open to the internet", "Microsoft 365 settings", "leaked passwords", "Mac and Linux settings"];
const SEVERITY_TONE: Record<string, Tone> = { CRITICAL: "danger", MAJOR: "danger", MODERATE: "warning" };
const notice = "rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800";
const link = "text-blue-700 hover:underline";

/** Devices the check could not look at, for checks that can miss some of a client's devices. */
const unknown = (c: PostureCounts, k: SecurityCheck) => (k === "os" ? c.os_unknown : k === "silent" ? c.silent_unknown : k === "warranty" ? c.warranty_unknown : 0);

type Client = SecurityOverview["clients"][number];

export default function SecurityPage() {
  const { data: me } = useMe();
  const [f, set, reset] = useUrlState({ org: "", check: "" });
  const orgs = useAllOrgs();
  const orgQs = f.org ? `organization_id=${f.org}` : "";
  const check = FILTERS.find((c) => c === f.check);
  const q = useQuery({ queryKey: ["security", "overview", f.org], queryFn: () => api<SecurityOverview>(`/security/overview${orgQs && `?${orgQs}`}`) });
  const listing = !!(f.org || check);
  const qs = [orgQs, check && `check=${check}`].filter(Boolean).join("&");
  const rows = useQuery({ queryKey: ["security", "findings", qs], enabled: listing, queryFn: () => api<SecurityFinding[]>(`/security/findings?${qs}`) });
  const d = q.data;
  const mayAccept = can(me, "risk:accept");
  const qc = useQueryClient();
  const toast = useToast();
  const [accepting, setAccepting] = useState<SecurityFinding | null>(null);
  const [ending, setEnding] = useState<SecurityFinding | null>(null);
  const withdraw = useMutation({
    mutationFn: (r: SecurityFinding) => api(`/security/accepted-risks/${r.accepted!.id}`, { method: "DELETE" }),
    onSuccess: () => {
      setEnding(null);
      toast({ message: "The problem counts again" });
      return qc.invalidateQueries({ queryKey: ["security"] });
    },
  });
  const ticket = useMutation({
    mutationFn: (r: SecurityFinding) => api<{ ticket_id: number; ticket_number: number }>("/security/tickets", { method: "POST", json: { asset_id: r.asset_id, check: r.check } }),
    onSuccess: (t) => {
      toast({ message: `Ticket #${t.ticket_number} made` });
      return qc.invalidateQueries({ queryKey: ["security", "findings"] });
    },
  });

  const count = (c: PostureCounts, k: SecurityCheck, org: Client) =>
    c[k] === null ? (
      <span className="text-slate-500">Not measured</span>
    ) : c[k] === 0 ? (
      <>0{!!unknown(c, k) && <span className="ml-1 text-xs text-slate-500">{unknown(c, k)} not measured</span>}{accepted(c, k)}</>
    ) : (
      <button type="button" className={link} aria-label={`${c[k]} ${securityCheckText(k)} at ${org.organization_name}`} onClick={() => set({ org: String(org.organization_id), check: k })}>
        {c[k]}
      </button>
    );
  const accepted = (c: PostureCounts, k: SecurityCheck) => !!c.accepted[k] && <span className="ml-1 text-xs text-slate-500">{c.accepted[k]} accepted</span>;
  const client = (id: number, name: string) => <Link className={link} to={clientRoute(id)}>{name}</Link>;
  const clientCols: Column<Client>[] = [
    { key: "client", header: "Client", cell: (c) => client(c.organization_id, c.organization_name) },
    { key: "devices", header: "Devices", numeric: true, cell: (c) => c.devices },
    { key: "score", header: "Score", numeric: true, cell: (c) => <>{c.score ?? "—"}{c.coverage !== null && <span className="ml-1 text-xs text-slate-500">{c.coverage}% measured</span>}</> },
    ...CHECKS.map((k): Column<Client> => ({ key: k, header: SECURITY_CHECK_LABEL[k], numeric: true, cell: (c) => count(c, k, c) })),
  ];

  const device = (r: SecurityFinding | SecurityUnmeasured) =>
    r.rmm_device_id && can(me, "rmm:view") ? <Link className={link} to={`/rmm/devices/${encodeURIComponent(r.rmm_device_id)}`}>{r.asset_name}</Link> : r.asset_name;
  const detail = (r: SecurityFinding) => {
    if (r.check === "alerts")
      return (
        <span title={r.message ?? undefined}>
          <StatusBadge tone={SEVERITY_TONE[r.severity ?? ""] ?? "neutral"}>{ALERT_SEVERITY_LABEL[r.severity ?? ""] ?? r.severity}</StatusBadge> {r.message}
        </span>
      );
    if (r.check === "os") return `${r.os_version}: support ended ${fmtDate(r.os_ends, "UTC")}`;
    if (r.check === "os_ending") return `${r.os_version}: support ends ${fmtDate(r.os_ends, "UTC")}`;
    if (r.check === "silent") return <span title={fmtDateTime(r.since)}>Last checked in {fmtRelative(r.since)}</span>;
    if (r.check === "unmanaged") return `Documented since ${fmtDate(r.since)}, no agent`;
    if (isSettingCheck(r.check)) return r.message;
    return `Ended ${fmtDate(r.warranty_end, "UTC")}`;
  };
  const findingCols: Column<SecurityFinding>[] = [
    { key: "device", header: "Device", cell: device },
    ...(f.org ? [] : [{ key: "client", header: "Client", cell: (r: SecurityFinding) => client(r.organization_id, r.organization_name) }]),
    { key: "check", header: "Problem", cell: (r) => SECURITY_CHECK_LABEL[r.check] },
    { key: "detail", header: "Detail", cell: (r) => <div className="whitespace-normal">{detail(r)}</div> },
    {
      key: "accepted",
      header: "Accepted risk",
      cell: (r) => r.accepted && <span title={`${r.accepted.reason} (${r.accepted.accepted_by}, ${fmtDate(r.accepted.accepted_at)})`}><StatusBadge tone="neutral">Until {fmtDate(r.accepted.expires_on, "UTC")}</StatusBadge> {r.accepted.reason}</span>,
    },
    ...(can(me, "ticket:read")
      ? [{
          key: "ticket",
          header: "Ticket",
          cell: (r: SecurityFinding) =>
            r.ticket_id ? (
              <Link className={link} aria-label={`Open ticket: ${what(r)}`} to={`/tickets/${r.ticket_id}`}>Open ticket</Link>
            ) : r.check === "alerts" || r.accepted || !can(me, "ticket:write") ? null : (
              <Button variant="secondary" disabled={ticket.isPending} aria-label={`Make ticket: ${what(r)}`} onClick={() => ticket.mutate(r)}>Make ticket</Button>
            ),
        }]
      : []),
    ...(mayAccept
      ? [{
          key: "actions",
          header: "Actions",
          cell: (r: SecurityFinding) =>
            r.check === "alerts" || r.check === "software" ? null : r.accepted ? (
              <Button variant="secondary" aria-label={`Stop accepting ${what(r)}`} onClick={() => { setAccepting(null); withdraw.reset(); setEnding(r); }}>Stop accepting</Button>
            ) : (
              <Button variant="secondary" aria-label={`Accept risk: ${what(r)}`} onClick={() => { setEnding(null); setAccepting(r); }}>Accept risk</Button>
            ),
        }]
      : []),
  ];

  const what = (r: SecurityFinding) => `${securityCheckText(r.check)} on ${r.asset_name}`;
  const acceptedTotal = Object.values(d?.totals.accepted ?? {}).reduce((a, n) => a + n, 0);
  const unmeasured = d ? (check ? [check] : [...CHECKS, ...SETTING_CHECKS]).filter((c) => d.totals[c] === null) : [];
  const oldClients = d && !d.rmm_stale ? d.clients.filter((c) => c.rmm_stale).map((c) => c.organization_name) : [];
  const synced = d?.rmm_measured ? <span title={fmtDateTime(d.rmm_synced_at)}>RMM data from {fmtRelative(d.rmm_synced_at)}.</span> : "";
  return (
    <div className="space-y-4">
      <PageHeader title="Security" tabs={securityTabs(f.org)} subtitle={d && <>{d.totals.devices} {d.totals.devices === 1 ? "device" : "devices"}. {synced}</>} />
      {d && !d.rmm_connected && <p role="status" className={notice}>No RMM is connected, so alerts, check-ins and agent coverage are not measured.</p>}
      {d?.rmm_connected && !d.rmm_measured && <p role="status" className={notice}>The RMM has not finished a sync yet, so alerts, check-ins and agent coverage are not measured.</p>}
      {d?.rmm_measured && !d.alerts_on && <p role="status" className={notice}>Alerts are turned off for the RMM in Integrations, so open alerts are not measured.</p>}
      {oldClients.length > 0 && <p role="status" className={notice}>The RMM sync is not updating {oldClients.join(", ")}. Those numbers are old.</p>}
      {d?.rmm_stale && <p role="status" className={notice}>The RMM sync is out of date. These numbers show the last successful sync, not today.</p>}
      <FilterBar activeCount={[f.org, check].filter(Boolean).length} onReset={reset}>
        <Field label="Client">
          <select className={inputCls} value={f.org} onChange={(e) => set({ org: e.target.value })}>
            <option value="">All clients</option>
            {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </Field>
        <Field label="Problem">
          <select className={inputCls} value={check ?? ""} onChange={(e) => set({ check: e.target.value })}>
            <option value="">Any</option>
            {FILTERS.map((c) => <option key={c} value={c}>{SECURITY_CHECK_LABEL[c]}</option>)}
          </select>
        </Field>
      </FilterBar>
      {q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : !d ? (
        <Skeleton lines={5} />
      ) : (
        <>
          {!check && <SecurityScore overview={d} />}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {CHECKS.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={check === c}
                onClick={() => set({ check: check === c ? "" : c })}
                className={`rounded-xl border bg-surface px-4 py-3 text-left shadow-card hover:bg-slate-50 ${check === c ? "border-blue-600" : "border-slate-200"}`}
              >
                <span className={`block text-2xl font-bold ${d.totals[c] ? "text-red-700" : d.totals[c] === null ? "text-slate-500" : ""}`}>{d.totals[c] ?? "—"}</span>
                <span className="block text-sm text-slate-500">{SECURITY_CHECK_LABEL[c]}{d.totals[c] === null && " (not measured)"}</span>
              </button>
            ))}
          </div>
          <p className="text-sm text-slate-500">
            Not checking in means no contact for over {d.silent_after_days} days.
            {!!d.totals.os_ending && <> <button type="button" className={link} onClick={() => set({ check: "os_ending" })}>{d.totals.os_ending} {d.totals.os_ending === 1 ? "device loses" : "devices lose"} Windows support within {d.os_ending_days} days.</button></>}
            {!!d.totals.os_unknown && ` Windows support is not measured on ${d.totals.os_unknown} ${d.totals.os_unknown === 1 ? "device" : "devices"} (unknown version or not Windows).`}
            {d.os_dates_stale && ` Microsoft's support dates were last reviewed ${fmtDate(d.os_dates_reviewed_on, "UTC")} and may be out of date.`}
            {(d.totals.os ?? 0) + (d.totals.os_ending ?? 0) > 0 && " Paid extended updates are not taken into account."}
            {!!d.totals.silent_unknown && ` ${d.totals.silent_unknown} ${d.totals.silent_unknown === 1 ? "device has" : "devices have"} never checked in, so that is not measured for them.`}
            {d.alerts_on && d.alert_min_severity && d.alert_min_severity !== "NONE" && ` Alerts below ${ALERT_SEVERITY_LABEL[d.alert_min_severity].toLowerCase()} are not counted.`}
            {acceptedTotal > 0 && ` ${acceptedTotal} accepted ${acceptedTotal === 1 ? "risk is" : "risks are"} not in these counts.`}
            {d.totals.warranty_unknown > 0 && ` ${d.totals.warranty_unknown} ${d.totals.warranty_unknown === 1 ? "device has" : "devices have"} no warranty date.`}
          </p>
          {accepting && <AcceptRiskForm key={`${accepting.asset_id}-${accepting.check}`} finding={accepting} onClose={() => setAccepting(null)} />}
          {ending && (
            <ConfirmInline
              prompt={`Stop accepting ${what(ending)}? It counts as a problem again.`}
              confirmLabel="Stop accepting"
              onConfirm={() => withdraw.mutate(ending)}
              onCancel={() => setEnding(null)}
            />
          )}
          {withdraw.error && <ErrorMsg error={withdraw.error} />}
          {ticket.error && <ErrorMsg error={ticket.error} />}
          {listing &&
            (rows.error ? (
              <ErrorState error={rows.error} onRetry={() => rows.refetch()} />
            ) : (
              <DataTable
                caption="Problems found"
                columns={findingCols}
                rows={(rows.data ?? []).map((r, i) => ({ ...r, i }))}
                rowKey={(r) => (r as SecurityFinding & { i: number }).i}
                loading={rows.isLoading}
                empty={unmeasured.length ? `Not measured: ${unmeasured.map((c) => securityCheckText(c)).join(", ")}.${check ? "" : " The other checks found no problems."}` : "No problems found by these checks."}
              />
            ))}
          {!listing && (
            <DataTable caption="Security problems by client" columns={clientCols} rows={d.clients} rowKey={(c) => c.organization_id} empty="No active clients." />
          )}
          {isSettingCheck(check) && <NotMeasured check={check} orgQs={orgQs} device={device} />}
          {!check && <SecuritySettings counts={d.totals} onPick={(k) => set({ check: k })} />}
          {(!check || check === "software") && <SoftwareRules rules={d.software_rules} />}
          {f.org && <SecurityHistory orgId={f.org} />}
          {f.org && <SecurityReports orgId={Number(f.org)} />}
          {f.org && can(me, "portal:manage") && <SecuritySharing orgId={Number(f.org)} />}
          <Card title="Not measured yet">
            <p className="text-sm text-slate-600">Nothing on this page checks these, so a zero above does not mean they are fine: {NOT_MEASURED.join(", ")}.</p>
          </Card>
        </>
      )}
    </div>
  );
}
