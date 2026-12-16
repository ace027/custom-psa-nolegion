import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Asset, Organization, Page, WARRANTY_LABEL, WarrantyReport as Report, WarrantyState, api } from "../api";
import DataTable, { Column } from "../components/DataTable";
import FilterBar from "../components/FilterBar";
import PageHeader from "../components/PageHeader";
import { Skeleton } from "../components/States";
import usePhone from "../components/usePhone";
import useUrlState from "../components/useUrlState";
import { fmtDate } from "../format";
import { ErrorMsg, Field, WarrantyBadge, inputCls } from "../ui";
import { clientRoute } from "../clientScope";

const KIND_LABEL: Record<string, string> = { computer: "Computer", server: "Server", network: "Network device", other: "Other" };
const kind = (a: Asset) => KIND_LABEL[a.kind] ?? a.kind;

export default function WarrantyReport() {
  const phone = usePhone();
  const [f, set, reset] = useUrlState({ org: "", within: "", status: "" });
  const qs = new URLSearchParams({ ...(f.org ? { organization_id: f.org } : {}), ...(f.within ? { within_days: f.within } : {}), ...(f.status ? { status: f.status } : {}) }).toString();
  const suffix = qs ? `?${qs}` : "";
  const orgs = useQuery({ queryKey: ["orgs-all"], queryFn: () => api<Page<Organization>>("/organizations?limit=200") });
  const q = useQuery({ queryKey: ["warranty", qs], queryFn: () => api<Report>(`/reports/warranty${suffix}`) });
  const rows = q.data?.rows ?? [];
  const summary = q.data
    ? `As of ${fmtDate(q.data.as_of, "UTC")}. ${q.data.total} ${q.data.total === 1 ? "device" : "devices"}: ${
        (Object.keys(q.data.counts) as WarrantyState[]).filter((s) => q.data.counts[s] > 0).map((s) => `${q.data.counts[s]} ${WARRANTY_LABEL[s].toLowerCase()}`).join(", ") || "none"
      }. Devices with no date are shown as unknown, never guessed.`
    : undefined;
  const columns: Column<Asset>[] = [
    { key: "device", header: "Device", cell: (a) => a.name },
    { key: "client", header: "Client", cell: (a) => <Link className="text-blue-700 hover:underline" to={clientRoute(a.organization_id)}>{a.organization_name}</Link> },
    { key: "type", header: "Type", cell: kind },
    { key: "model", header: "Make / model", cell: (a) => [a.manufacturer, a.model].filter(Boolean).join(" ") || "—" },
    { key: "serial", header: "Serial", cell: (a) => a.serial ?? "—" },
    { key: "ends", header: "Warranty ends", cell: (a) => <>{fmtDate(a.warranty_end, "UTC")} <WarrantyBadge state={a.warranty_status} label={WARRANTY_LABEL[a.warranty_status]} /></> },
  ];
  return (
    <div className="space-y-4">
      <PageHeader
        title="Warranty"
        subtitle={summary}
        actions={<a className="text-sm text-blue-700 hover:underline" href={`/api/v1/reports/warranty.csv${suffix}`}>Download CSV</a>}
      />
      <FilterBar activeCount={[f.org, f.within, f.status].filter(Boolean).length} onReset={reset}>
        <Field label="Client">
          <select className={inputCls} value={f.org} onChange={(e) => set({ org: e.target.value })}>
            <option value="">All clients</option>
            {orgs.data?.items.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </Field>
        <Field label="Expiring within">
          <select className={inputCls} value={f.within} onChange={(e) => set({ within: e.target.value })}>
            <option value="">Any time</option>
            {[30, 60, 90, 180].map((d) => <option key={d} value={d}>{d} days (and expired)</option>)}
          </select>
        </Field>
        <Field label="Status">
          <select className={inputCls} value={f.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">Any</option>
            {(Object.keys(WARRANTY_LABEL) as WarrantyState[]).map((s) => <option key={s} value={s}>{WARRANTY_LABEL[s]}</option>)}
          </select>
        </Field>
      </FilterBar>
      <ErrorMsg error={q.error} />
      {q.isLoading && phone && <Skeleton lines={5} />}
      {q.data && phone && (
        <ul className="space-y-2">
          {rows.map((a) => (
            <li key={a.id} className="rounded-lg border border-slate-200 p-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{a.name}</span>
                <WarrantyBadge state={a.warranty_status} label={WARRANTY_LABEL[a.warranty_status]} />
              </div>
              <Link className="text-blue-700 hover:underline" to={clientRoute(a.organization_id)}>{a.organization_name}</Link>
              <p className="text-slate-600">{[kind(a), a.manufacturer, a.model].filter(Boolean).join(" · ")}</p>
              <p className="break-all text-slate-600">Serial {a.serial ?? "—"}</p>
              <p className="text-slate-600">Warranty ends {fmtDate(a.warranty_end, "UTC")}</p>
            </li>
          ))}
          {rows.length === 0 && <li className="text-slate-500">No devices match.</li>}
        </ul>
      )}
      {!phone && <DataTable caption="Devices by warranty" columns={columns} rows={rows} rowKey={(a) => a.id} loading={q.isLoading} empty="No devices match." />}
    </div>
  );
}
