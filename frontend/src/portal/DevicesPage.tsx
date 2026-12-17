import { useQuery } from "@tanstack/react-query";
import { PortalAssets, WarrantyState, api } from "../api";
import DataTable from "../components/DataTable";
import PageHeader from "../components/PageHeader";
import { EmptyState, ErrorState, Skeleton } from "../components/States";
import usePhone from "../components/usePhone";
import { StatTile, WarrantyBadge } from "../ui";
import { ExportMenu, SupportLine } from "./InvoicesPage";
import { pDate } from "./portalFormat";

type Device = PortalAssets["devices"][number];

// One word per state in the portal (the staff WARRANTY_LABEL keeps its longer wording).
const STATE_LABEL: Record<WarrantyState, string> = { expired: "Expired", expiring_30: "Expiring soon", expiring_60: "Expiring soon", expiring_90: "Expiring soon", in_warranty: "In warranty", unknown: "Unknown" };
const KIND_LABEL: Record<string, string> = { computer: "Computer", network: "Network device", server: "Server" };
const kindLabel = (k: string) => KIND_LABEL[k] ?? (k ? k[0].toUpperCase() + k.slice(1) : "—");
const make = (x: Device) => [x.manufacturer, x.model].filter(Boolean).join(" ") || "—";

export default function Devices() {
  const q = useQuery({ queryKey: ["portal", "assets"], queryFn: () => api<PortalAssets>("/portal/assets") });
  const phone = usePhone();
  const d = q.data;
  const soon = d ? d.counts.expiring_30 + d.counts.expiring_60 + d.counts.expiring_90 : 0;
  const pct = (n: number) => (d && d.total ? `${(n / d.total) * 100}%` : "0%");
  const legend = d && [
    { label: "Expired", n: d.counts.expired, dot: "bg-red-700" },
    { label: "Expiring within 90 days", n: soon, dot: "bg-amber-700" },
    { label: "In warranty", n: d.counts.in_warranty, dot: "bg-green-700" },
    { label: "Unknown", n: d.counts.unknown, dot: "bg-slate-400" },
  ];
  return (
    <div className="space-y-4">
      <PageHeader title="Devices" actions={<ExportMenu kind="devices" label="Export devices (CSV)" />} />
      {q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : !d ? (
        <Skeleton lines={5} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatTile value={d.total} label="Devices" />
            <StatTile value={soon} label="Expiring within 90 days" tone="text-amber-800" />
            <StatTile value={d.counts.expired} label="Expired" tone="text-red-700" />
            <StatTile value={d.counts.unknown} label="Unknown date" tone="text-slate-500" />
          </div>
          {d.total > 0 && legend && (
            <div>
              <div role="img" aria-label={`${d.counts.expired} expired, ${soon} expiring within 90 days, ${d.counts.in_warranty} in warranty, ${d.counts.unknown} unknown`} className="flex h-2 overflow-hidden rounded-full bg-slate-100">
                <i style={{ width: pct(d.counts.expired) }} className="bg-red-700" />
                <i style={{ width: pct(soon) }} className="bg-amber-700" />
                <i style={{ width: pct(d.counts.in_warranty) }} className="bg-green-700" />
                <i style={{ width: pct(d.counts.unknown) }} className="bg-slate-400" />
              </div>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                {legend.map((l) => (
                  <li key={l.label} className="flex items-center gap-1.5"><span aria-hidden className={`h-2.5 w-2.5 rounded-full ${l.dot}`} />{l.label} <b>{l.n}</b></li>
                ))}
              </ul>
            </div>
          )}
          {phone && d.devices.length > 0 ? (
            <ul className="space-y-2">
              {d.devices.map((x, n) => (
                <li key={n} className="rounded-xl border border-slate-200 bg-surface p-3 text-sm">
                  <div className="font-semibold">{x.name}</div>
                  <div className="text-slate-500">{kindLabel(x.kind)} · {make(x)}</div>
                  <div className="mt-2 flex items-center gap-2">{pDate(x.warranty_end)} <WarrantyBadge state={x.warranty_status} label={STATE_LABEL[x.warranty_status]} /></div>
                </li>
              ))}
            </ul>
          ) : (
            <DataTable
              caption="Devices and warranty"
              rows={d.devices}
              rowKey={(x) => `${x.name}-${x.model}-${x.warranty_end}`}
              empty={<EmptyState message="No devices to show yet." />}
              columns={[
                { key: "name", header: "Device", className: "font-semibold", cell: (x) => x.name },
                { key: "kind", header: "Type", cell: (x) => kindLabel(x.kind) },
                { key: "make", header: "Make / model", cell: make },
                { key: "end", header: "Warranty ends", cell: (x) => <>{pDate(x.warranty_end)}<WarrantyBadge state={x.warranty_status} label={STATE_LABEL[x.warranty_status]} /></> },
              ]}
            />
          )}
          <SupportLine lead="Warranty ended or ending soon?" tail=" and we will help you renew" />
        </>
      )}
    </div>
  );
}
