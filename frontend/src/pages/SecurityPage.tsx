import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { PostureCounts, SecurityCheck, SecurityFinding, SecurityOverview, api } from "../api";
import { can, useMe } from "../auth";
import { clientRoute } from "../clientScope";
import DataTable, { Column } from "../components/DataTable";
import FilterBar from "../components/FilterBar";
import PageHeader from "../components/PageHeader";
import { ErrorState, Skeleton } from "../components/States";
import StatusBadge, { Tone } from "../components/StatusBadge";
import usePhone from "../components/usePhone";
import useUrlState from "../components/useUrlState";
import { fmtDate, fmtRelative } from "../format";
import { useAllOrgs } from "../lookups";
import { Card, Field, inputCls } from "../ui";

const CHECKS: SecurityCheck[] = ["alerts", "silent", "unmanaged", "warranty"];
const LABEL: Record<SecurityCheck, string> = {
  alerts: "Open alerts",
  silent: "Not checking in",
  unmanaged: "Without our agent",
  warranty: "Warranty expired",
};
const NOT_MEASURED = ["Disk encryption", "Antivirus", "Firewall", "Missing updates", "Unsupported Windows versions", "Local administrators", "Software vulnerabilities"];
const SEVERITY_TONE: Record<string, Tone> = { CRITICAL: "danger", MAJOR: "danger", MODERATE: "warning" };
const link = "text-blue-700 hover:underline";

type Client = SecurityOverview["clients"][number];

export default function SecurityPage() {
  const { data: me } = useMe();
  const phone = usePhone();
  const [f, set, reset] = useUrlState({ org: "", check: "" });
  const orgs = useAllOrgs();
  const orgQs = f.org ? `organization_id=${f.org}` : "";
  const check = CHECKS.find((c) => c === f.check);
  const q = useQuery({ queryKey: ["security", "overview", f.org], queryFn: () => api<SecurityOverview>(`/security/overview${orgQs && `?${orgQs}`}`) });
  const listing = !!(f.org || check);
  const qs = [orgQs, check && `check=${check}`].filter(Boolean).join("&");
  const rows = useQuery({ queryKey: ["security", "findings", qs], enabled: listing, queryFn: () => api<SecurityFinding[]>(`/security/findings?${qs}`) });
  const d = q.data;

  const count = (c: PostureCounts, k: SecurityCheck, org: Client) =>
    c[k] === null ? (
      <span className="text-slate-500">Not measured</span>
    ) : c[k] === 0 ? (
      "0"
    ) : (
      <button type="button" className={link} aria-label={`${c[k]} ${LABEL[k].toLowerCase()} at ${org.organization_name}`} onClick={() => set({ org: String(org.organization_id), check: k })}>
        {c[k]}
      </button>
    );
  const client = (id: number, name: string) => <Link className={link} to={clientRoute(id)}>{name}</Link>;
  const clientCols: Column<Client>[] = [
    { key: "client", header: "Client", cell: (c) => client(c.organization_id, c.organization_name) },
    { key: "devices", header: "Devices", numeric: true, cell: (c) => c.devices },
    ...CHECKS.map((k): Column<Client> => ({ key: k, header: LABEL[k], numeric: true, cell: (c) => count(c, k, c) })),
  ];

  const device = (r: SecurityFinding) =>
    r.rmm_device_id && can(me, "rmm:view") ? <Link className={link} to={`/rmm/devices/${encodeURIComponent(r.rmm_device_id)}`}>{r.asset_name}</Link> : r.asset_name;
  const detail = (r: SecurityFinding) => {
    if (r.check === "alerts")
      return (
        <span title={r.message ?? undefined}>
          <StatusBadge tone={SEVERITY_TONE[r.severity ?? ""] ?? "neutral"}>{(r.severity ?? "").charAt(0) + (r.severity ?? "").slice(1).toLowerCase()}</StatusBadge> {r.message}
          {r.ticket_id && can(me, "ticket:read") && <> <Link className={link} to={`/tickets/${r.ticket_id}`}>Open ticket</Link></>}
        </span>
      );
    if (r.check === "silent") return `Last checked in ${fmtRelative(r.since)}`;
    if (r.check === "unmanaged") return `Documented since ${fmtDate(r.since)}, no agent`;
    return `Ended ${fmtDate(r.warranty_end, "UTC")}`;
  };
  const findingCols: Column<SecurityFinding>[] = [
    { key: "device", header: "Device", cell: device },
    ...(f.org ? [] : [{ key: "client", header: "Client", cell: (r: SecurityFinding) => client(r.organization_id, r.organization_name) }]),
    { key: "check", header: "Problem", cell: (r) => LABEL[r.check] },
    { key: "detail", header: "Detail", className: "whitespace-normal", cell: detail },
  ];

  const synced = d?.rmm_connected ? (d.rmm_synced_at ? `RMM data from ${fmtRelative(d.rmm_synced_at)}.` : "The RMM has not synced yet.") : "";
  return (
    <div className="space-y-4">
      <PageHeader title="Security" subtitle={d && `${d.totals.devices} ${d.totals.devices === 1 ? "device" : "devices"}. ${synced}`} />
      {d && !d.rmm_connected && <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">No RMM is connected, so alerts, check-ins and agent coverage are not measured.</p>}
      {d?.rmm_stale && <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">The RMM sync is out of date. These numbers show the last successful sync, not today.</p>}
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
            {CHECKS.map((c) => <option key={c} value={c}>{LABEL[c]}</option>)}
          </select>
        </Field>
      </FilterBar>
      {q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : !d ? (
        <Skeleton lines={5} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {CHECKS.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={check === c}
                onClick={() => set({ check: check === c ? "" : c })}
                className={`rounded-xl border bg-surface px-4 py-3 text-left shadow-card hover:bg-slate-50 ${check === c ? "border-blue-600" : "border-slate-200"}`}
              >
                <span className={`block text-2xl font-bold ${d.totals[c] ? "text-red-700" : d.totals[c] === null ? "text-slate-500" : ""}`}>{d.totals[c] ?? "—"}</span>
                <span className="block text-sm text-slate-500">{LABEL[c]}{d.totals[c] === null && " (not measured)"}</span>
              </button>
            ))}
          </div>
          <p className="text-sm text-slate-500">
            Not checking in means no contact for over {d.silent_after_days} days.
            {d.totals.warranty_unknown > 0 && ` ${d.totals.warranty_unknown} ${d.totals.warranty_unknown === 1 ? "device has" : "devices have"} no warranty date.`}
          </p>
          {listing &&
            (rows.error ? (
              <ErrorState error={rows.error} onRetry={() => rows.refetch()} />
            ) : phone ? (
              <ul className="space-y-2">
                {rows.data?.map((r, i) => (
                  <li key={i} className="rounded-lg border border-slate-200 p-3 text-sm">
                    <p className="font-medium">{device(r)}</p>
                    <p>{client(r.organization_id, r.organization_name)}</p>
                    <p className="text-slate-600">{LABEL[r.check]}: {detail(r)}</p>
                  </li>
                ))}
                {rows.data?.length === 0 && <li className="text-sm text-slate-500">No problems found by these checks.</li>}
                {rows.isLoading && <li><Skeleton /></li>}
              </ul>
            ) : (
              <DataTable
                caption="Problems found"
                columns={findingCols}
                rows={(rows.data ?? []).map((r, i) => ({ ...r, i }))}
                rowKey={(r) => (r as SecurityFinding & { i: number }).i}
                loading={rows.isLoading}
                empty="No problems found by these checks."
              />
            ))}
          {!listing &&
            (phone ? (
              <ul className="space-y-2">
                {d.clients.map((c) => (
                  <li key={c.organization_id} className="rounded-lg border border-slate-200 p-3 text-sm">
                    <p className="font-medium">{client(c.organization_id, c.organization_name)}</p>
                    <p className="text-slate-600">{c.devices} {c.devices === 1 ? "device" : "devices"}</p>
                    {CHECKS.map((k) => <p key={k}>{LABEL[k]}: {count(c, k, c)}</p>)}
                  </li>
                ))}
              </ul>
            ) : (
              <DataTable caption="Security problems by client" columns={clientCols} rows={d.clients} rowKey={(c) => c.organization_id} empty="No active clients." />
            ))}
          <Card title="Not measured yet">
            <p className="text-sm text-slate-600">Nothing on this page checks these, so a zero above does not mean they are fine: {NOT_MEASURED.join(", ").toLowerCase().replace("windows", "Windows")}.</p>
          </Card>
        </>
      )}
    </div>
  );
}
