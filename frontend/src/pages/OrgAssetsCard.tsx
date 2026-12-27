import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Asset, Organization, WARRANTY_LABEL, api } from "../api";
import { can, useMe } from "../auth";
import { Button, Card, ErrorMsg, Field, WarrantyBadge, inputCls } from "../ui";
import { useClientScope } from "../clientScope";
import DataTable from "../components/DataTable";
import { EmptyState, Skeleton } from "../components/States";
import StatusBadge from "../components/StatusBadge";
import usePhone from "../components/usePhone";
import { fmtDate } from "../format";

const KIND_LABEL: Record<Asset["kind"], string> = { computer: "Computer", server: "Server", network: "Network device", other: "Other" };

export default function OrgAssetsCard({ org }: { org: Organization }) {
  const { data: me } = useMe();
  const { apiPath } = useClientScope();
  const qc = useQueryClient();
  const [retired, setRetired] = useState(false);
  const [editing, setEditing] = useState<Asset | null>(null);
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const q = useQuery({
    queryKey: ["assets", org.id, retired],
    queryFn: () => api<Asset[]>(`${apiPath("assets")}?include_retired=${retired}`),
  });
  const done = () => { setEditing(null); setDate(""); setReason(""); qc.invalidateQueries({ queryKey: ["assets", org.id] }); qc.invalidateQueries({ queryKey: ["org", org.id] }); };
  const override = useMutation({
    mutationFn: () => api(`/assets/${editing!.id}/overrides/warranty_end`, { method: "PUT", json: { value: date, reason } }),
    onSuccess: done,
  });
  const clear = useMutation({ mutationFn: (a: Asset) => api(`/assets/${a.id}/overrides/warranty_end`, { method: "DELETE" }), onSuccess: done });
  const share = useMutation({
    mutationFn: () => api(apiPath("assets-sharing"), { method: "PUT", json: { published: !org.assets_published } }),
    onSuccess: done,
  });
  const canEdit = can(me, "org:write");
  const phone = usePhone();
  const canRmm = can(me, "rmm:view");
  const deviceName = (a: Asset) => (
    a.source === "rmm" && a.external_id && canRmm
      ? <Link className="text-blue-700 hover:underline" to={`/rmm/devices/${encodeURIComponent(a.external_id)}`} aria-label={`Open ${a.name} in RMM`}>{a.name}</Link>
      : a.name
  );
  const warranty = (a: Asset) => (
    <>
      {a.warranty_end ? fmtDate(`${a.warranty_end}T12:00:00`) : "—"} <WarrantyBadge state={a.warranty_status} label={WARRANTY_LABEL[a.warranty_status]} />
      {a.warranty_overridden && <span className="ml-1 text-xs text-purple-700" title="A tech corrected this date">corrected</span>}
      {a.conflict && <span className="ml-1 text-xs text-amber-700" title="The sources disagree on the date">sources disagree</span>}
    </>
  );
  const actions = (a: Asset) => (
    <span className="whitespace-nowrap">
      {canEdit && !a.retired_at && <Button variant="secondary" onClick={() => setEditing(a)}>Correct date</Button>}
      {canEdit && a.warranty_overridden && <Button variant="secondary" className="ml-1" onClick={() => clear.mutate(a)}>Undo</Button>}
    </span>
  );
  return (
    <Card
      title="Devices and warranty"
      actions={<span className="flex items-center gap-3 text-xs"><Link className="text-blue-700 hover:underline" to={`/security?org=${org.id}`}>Security</Link><label className="flex items-center gap-1"><input type="checkbox" checked={retired} onChange={(e) => setRetired(e.target.checked)} />Show retired</label></span>}
    >
      <ErrorMsg error={q.error ?? override.error ?? clear.error ?? share.error} />
      {q.isLoading && <Skeleton />}
      {q.data?.length === 0 && <EmptyState message="No devices yet. Map this client in Integrations and run a sync." />}
      {!!q.data?.length && (phone ? (
        <ul className="divide-y divide-slate-100">
          {q.data.map((a) => (
            <li key={a.id} className={`space-y-1 py-2 text-sm ${a.retired_at ? "text-slate-500" : ""}`}>
              <p className="font-medium">{deviceName(a)} {a.retired_at && <StatusBadge tone="neutral">Retired</StatusBadge>}</p>
              <p className="text-slate-600">{[a.manufacturer, a.model].filter(Boolean).join(" ") || KIND_LABEL[a.kind]}</p>
              <p>{warranty(a)}</p>
              <p>{actions(a)}</p>
            </li>
          ))}
        </ul>
      ) : (
        <DataTable
          caption="Devices and warranty"
          rows={q.data}
          rowKey={(a) => a.id}
          columns={[
            { key: "name", header: "Device", cell: (a) => <>{deviceName(a)} {a.retired_at && <StatusBadge tone="neutral">Retired</StatusBadge>}</> },
            { key: "kind", header: "Type", cell: (a) => KIND_LABEL[a.kind] },
            { key: "model", header: "Make / model", cell: (a) => [a.manufacturer, a.model].filter(Boolean).join(" ") || "—" },
            { key: "serial", header: "Serial", cell: (a) => a.serial ?? "—" },
            { key: "warranty", header: "Warranty ends", className: "whitespace-normal", cell: warranty },
            { key: "actions", header: "", cell: actions },
          ]}
        />
      ))}
      {editing && (
        <form className="mt-3 grid gap-2 rounded border border-slate-200 p-3 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); override.mutate(); }}>
          <p className="col-span-full text-sm font-medium">Correct the warranty end date for {editing.name}. It is kept even when the vendor syncs a different date.</p>
          <Field label="Warranty ends"><input className={inputCls} type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Reason"><input className={inputCls} required value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <div className="flex items-end gap-2"><Button type="submit" disabled={override.isPending}>Save</Button><Button type="button" variant="secondary" onClick={() => setEditing(null)}>Cancel</Button></div>
        </form>
      )}
      {can(me, "portal:manage") && (
        <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-3 text-sm">
          <span>
            Client portal page: <b>{org.assets_published ? "published" : "not published"}</b>
            <span className="ml-2 text-slate-500">Only contacts you flag for devices can see it.</span>
          </span>
          <Button variant="secondary" onClick={() => share.mutate()}>{org.assets_published ? "Withdraw" : "Publish to portal"}</Button>
        </div>
      )}
    </Card>
  );
}
