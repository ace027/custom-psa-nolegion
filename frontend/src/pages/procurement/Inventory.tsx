import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormEvent, useRef, useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Asset, AppSettings, InventoryItem, InventoryStatus, Organization, api, bpPercent, procurement } from "../../api";
import { can, useMe } from "../../auth";
import { money } from "../../money";
import { Button, ErrorMsg, Field, inputCls } from "../../ui";
import ConfirmInline from "../../components/ConfirmInline";
import DataTable, { Column } from "../../components/DataTable";
import FilterBar from "../../components/FilterBar";
import PageHeader from "../../components/PageHeader";
import Panel from "../../components/Panel";
import useUrlState from "../../components/useUrlState";
import StatusBadge, { Tone } from "../../components/StatusBadge";
import { EmptyState } from "../../components/States";
import { PROCUREMENT_TABS } from "./PurchaseOrders";
import { ZeroMarkupNote } from "./MarkupRules";
import { RowMenu, itemCls } from "./Vendors";
import { clientApiPath, clientRoute } from "../../clientScope";

export const ITEM_STATUS_LABEL: Record<InventoryStatus, string> = { in_stock: "In stock", delivered: "Delivered", consumed: "Used internally" };

const ITEM_TONE: Record<InventoryStatus, Tone> = { in_stock: "info", delivered: "success", consumed: "neutral" };

export default function Inventory() {
  const { data: me } = useMe();
  const write = can(me, "procurement:write");
  const qc = useQueryClient();
  const [f, set, reset] = useUrlState({ status: "", org: "", q: "" });
  const status = f.status as InventoryStatus | "";
  const [delivering, setDelivering] = useState<InventoryItem | null>(null);
  const [confirm, setConfirm] = useState<{ item: InventoryItem; kind: "undo" | "consume" } | null>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const remember = () => { triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; };
  const finish = () => { triggerRef.current = pageRef.current; };
  // Return focus to the control that opened the panel (or the page when that control is gone).
  useEffect(() => {
    if (delivering || confirm || !triggerRef.current) return;
    const el = triggerRef.current;
    triggerRef.current = null;
    (el.isConnected ? el : pageRef.current)?.focus();
  }, [delivering, confirm]);
  const settings = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings & { default_markup_bp: number }>("/settings") });
  const orgs = useQuery({ queryKey: ["orgs-all"], queryFn: () => api<Organization[] | { items: Organization[] }>("/organizations?limit=200") });
  const orgList = Array.isArray(orgs.data) ? orgs.data : orgs.data?.items ?? [];
  const q = useQuery({
    queryKey: ["procurement", "inventory", status, f.org, f.q],
    queryFn: () => procurement.inventory({ status, organization_id: f.org ? Number(f.org) : "", q: f.q.trim() }),
  });
  const act = useMutation({
    mutationFn: ({ item, kind }: { item: InventoryItem; kind: "undo" | "consume" }) =>
      kind === "undo" ? procurement.undoDelivery(item.id) : procurement.consume(item.id),
    onSuccess: () => { finish(); setConfirm(null); qc.invalidateQueries({ queryKey: ["procurement"] }); },
  });
  const rows = q.data ?? [];
  const filtered = !!(f.status || f.org || f.q);
  const ask = (item: InventoryItem, kind: "undo" | "consume") => { remember(); act.reset(); setConfirm({ item, kind }); };
  const who = (i: InventoryItem) => `${i.description}${i.serial_number ? ` ${i.serial_number}` : ""}`;
  const columns: Column<InventoryItem>[] = [
    { key: "item", header: "Item", cell: (i) => i.description },
    { key: "serial", header: "Serial", cell: (i) => i.serial_number ?? "—" },
    { key: "qty", header: "Qty", numeric: true, cell: (i) => i.quantity },
    { key: "cost", header: "Cost", numeric: true, cell: (i) => money(i.unit_cost_cents) },
    { key: "markup", header: "Markup", numeric: true, cell: (i) => (i.markup_bp === null ? "—" : bpPercent(i.markup_bp)) },
    { key: "client", header: "Client", cell: (i) => (i.organization_id ? <Link className="text-blue-700 hover:underline" to={clientRoute(i.organization_id)}>{i.organization_name}</Link> : "—") },
    { key: "status", header: "Status", cell: (i) => <StatusBadge tone={ITEM_TONE[i.status]}>{ITEM_STATUS_LABEL[i.status]}</StatusBadge> },
    ...(write
      ? [{
          key: "actions",
          header: "Actions",
          className: "text-right",
          cell: (i: InventoryItem) => i.status === "consumed" ? null : (
            <span className="inline-flex items-center justify-end gap-2">
              {i.status === "in_stock" && (
                <button type="button" className="text-blue-700 hover:underline" aria-label={`Deliver ${who(i)}`} onClick={() => { remember(); setDelivering(i); }}>Deliver</button>
              )}
              <RowMenu label={`Actions for ${who(i)}`}>
                {(close) => (
                  <button type="button" role="menuitem" className={itemCls} onClick={() => { close(); ask(i, i.status === "in_stock" ? "consume" : "undo"); }}>
                    {i.status === "in_stock" ? "Consume" : "Undo delivery"}
                  </button>
                )}
              </RowMenu>
            </span>
          ),
        }]
      : []),
  ];
  return (
    <div ref={pageRef} tabIndex={-1} className="space-y-4 outline-none">
      <PageHeader title="Inventory" breadcrumb="Procurement" tabs={PROCUREMENT_TABS} />
      <div>
        <div className="mb-2 sm:w-64">
          <Field label="Search"><input type="search" className={inputCls} value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="Description or serial" /></Field>
        </div>
        <FilterBar activeCount={[f.status, f.org].filter(Boolean).length} onReset={reset}>
          <Field label="Status">
            <select className={inputCls} value={f.status} onChange={(e) => set({ status: e.target.value })}>
              <option value="">All</option>
              {(Object.keys(ITEM_STATUS_LABEL) as InventoryStatus[]).map((s) => <option key={s} value={s}>{ITEM_STATUS_LABEL[s]}</option>)}
            </select>
          </Field>
          <Field label="Client">
            <select className={inputCls} value={f.org} onChange={(e) => set({ org: e.target.value })}>
              <option value="">All clients</option>
              {orgList.filter((o) => !o.archived_at).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </Field>
        </FilterBar>
      </div>
      <ErrorMsg error={q.error ?? act.error} />
      {write && delivering && (
        <DeliverDialog item={delivering} orgs={orgList} defaultMarkupBp={settings.data?.default_markup_bp} onClose={() => setDelivering(null)}
          onDone={() => { finish(); setDelivering(null); qc.invalidateQueries({ queryKey: ["procurement"] }); }} />
      )}
      {write && confirm && (
        <ConfirmInline
          danger
          prompt={confirm.kind === "undo"
            ? `Take back ${confirm.item.description} from ${confirm.item.organization_name ?? "the client"}? Its charge is voided.`
            : `Mark ${confirm.item.description} as used internally? It will never be billed.`}
          confirmLabel={confirm.kind === "undo" ? "Confirm undo" : "Confirm consume"}
          onConfirm={() => act.mutate(confirm)}
          onCancel={() => { setConfirm(null); act.reset(); }}
        />
      )}
      <DataTable
        caption="Inventory"
        columns={columns}
        rows={rows}
        rowKey={(i) => i.id}
        loading={q.isLoading}
        empty={filtered
          ? <EmptyState message="No items match these filters." action={<button type="button" className="text-blue-600 underline hover:text-blue-800" onClick={reset}>Reset filters</button>} />
          : <EmptyState message="No inventory yet. Receive a purchase order to add stock." />}
      />
    </div>
  );
}

function DeliverDialog({ item, orgs, defaultMarkupBp, onClose, onDone }: { item: InventoryItem; orgs: Organization[]; defaultMarkupBp?: number; onClose: () => void; onDone: () => void }) {
  const [orgId, setOrgId] = useState(item.organization_id ? String(item.organization_id) : "");
  const [qtyText, setQtyText] = useState(String(item.quantity));
  const [assetMode, setAssetMode] = useState<"none" | "link" | "create">("none");
  const [assetId, setAssetId] = useState("");
  const [bad, setBad] = useState("");
  const assets = useQuery({
    queryKey: ["org-assets", orgId],
    queryFn: () => api<Asset[]>(clientApiPath(Number(orgId), "assets")),
    enabled: assetMode === "link" && orgId !== "",
  });
  const deliver = useMutation({
    mutationFn: (json: Parameters<typeof procurement.deliver>[1]) => procurement.deliver(item.id, json),
    onSuccess: onDone,
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = Number(qtyText);
    if (!orgId) return setBad("Choose a client.");
    if (!Number.isInteger(n) || n < 1 || n > item.quantity) return setBad(`Quantity must be a whole number from 1 to ${item.quantity}.`);
    if (assetMode === "link" && !assetId) return setBad("Choose the asset to link.");
    setBad("");
    deliver.mutate({
      organization_id: Number(orgId),
      quantity: item.serial_number ? 1 : n,
      asset_id: assetMode === "link" ? Number(assetId) : null,
      create_asset: assetMode === "create",
    });
  };
  return (
    <Panel title={`Deliver ${item.description}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3" aria-label="Deliver to client">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Deliver to client">
            <select className={inputCls} value={orgId} onChange={(e) => { setOrgId(e.target.value); setAssetId(""); }}>
              <option value="">Choose a client</option>
              {orgs.filter((o) => !o.archived_at).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </Field>
          {!item.serial_number && item.quantity > 1 && (
            <Field label="Quantity to deliver"><input className={inputCls} type="number" min={1} max={item.quantity} value={qtyText} onChange={(e) => setQtyText(e.target.value)} /></Field>
          )}
          <Field label="Asset">
            <select className={inputCls} value={assetMode} onChange={(e) => setAssetMode(e.target.value as "none" | "link" | "create")}>
              <option value="none">No asset</option>
              <option value="create">Create a new asset</option>
              <option value="link">Link an existing asset</option>
            </select>
          </Field>
          {assetMode === "link" && (
            <Field label="Existing asset">
              <select className={inputCls} value={assetId} onChange={(e) => setAssetId(e.target.value)} disabled={!orgId}>
                <option value="">{orgId ? "Choose an asset" : "Choose a client first"}</option>
                {(assets.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}{a.serial ? ` (${a.serial})` : ""}</option>)}
              </select>
            </Field>
          )}
        </div>
        <ZeroMarkupNote bp={defaultMarkupBp} />
        {bad && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{bad}</p>}
        <ErrorMsg error={deliver.error ?? assets.error} />
        <Button type="submit" disabled={deliver.isPending}>Deliver</Button>
      </form>
    </Panel>
  );
}
