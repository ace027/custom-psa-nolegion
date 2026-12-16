import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Organization, PO_STATUS_LABEL, PoLineInput, PoStatus, Product, PurchaseOrder, api, bpPercent, procurement } from "../../api";
import { can, useMe } from "../../auth";
import { money, parseMoney } from "../../money";
import { Button, ErrorMsg, Field, inputCls } from "../../ui";
import DataTable, { Column } from "../../components/DataTable";
import PageHeader, { PageTab } from "../../components/PageHeader";
import MoneyInput from "../../components/MoneyInput";
import PercentInput from "../../components/PercentInput";
import Panel from "../../components/Panel";
import StatusBadge, { Tone } from "../../components/StatusBadge";
import { EmptyState } from "../../components/States";
import { fmtDate } from "../../format";

const STATUSES: PoStatus[] = ["draft", "ordered", "partial", "received", "cancelled"];
export const PO_TONE: Record<PoStatus, Tone> = { draft: "neutral", ordered: "info", partial: "warning", received: "success", cancelled: "neutral" };

/** Tabs shared by every procurement page (S1). */
export const PROCUREMENT_TABS: PageTab[] = [
  { label: "Purchase orders", to: "/procurement" },
  { label: "Vendors", to: "/procurement/vendors" },
  { label: "Inventory", to: "/procurement/inventory" },
  { label: "Markup rules", to: "/procurement/markup" },
];

/** basis points -> "15 %" (the style used in the procurement pages). */
export const pctLabel = (bp: number) => `${bp / 100} %`;
/** Date-only strings from the server: format in UTC so the day never shifts. */
export const day = (d: string | null) => fmtDate(d, "UTC");

export default function PurchaseOrders() {
  const { data: me } = useMe();
  const write = can(me, "procurement:write");
  const [status, setStatus] = useState<PoStatus | "">("");
  const [adding, setAdding] = useState(false);
  const q = useQuery({ queryKey: ["procurement", "pos", status], queryFn: () => procurement.purchaseOrders({ status }) });
  const vendors = useQuery({ queryKey: ["procurement", "vendors", false], queryFn: () => procurement.vendors(false) });
  const rows = q.data ?? [];
  const columns: Column<PurchaseOrder>[] = [
    { key: "number", header: "Number", cell: (p) => <Link className="text-blue-700 hover:underline" to={`/procurement/purchase-orders/${p.id}`}>{p.number ?? `Draft #${p.id}`}</Link> },
    { key: "vendor", header: "Vendor", cell: (p) => p.vendor_name ?? "—" },
    { key: "status", header: "Status", cell: (p) => <StatusBadge tone={PO_TONE[p.status]}>{PO_STATUS_LABEL[p.status]}</StatusBadge> },
    { key: "ordered", header: "Ordered", cell: (p) => day(p.ordered_on) },
    { key: "expected", header: "Expected", cell: (p) => day(p.expected_on) },
    { key: "total", header: "Total cost", numeric: true, cell: (p) => money(p.total_cost_cents) },
  ];
  return (
    <div className="space-y-4">
      <PageHeader title="Purchase orders" breadcrumb="Procurement" tabs={PROCUREMENT_TABS} actions={write && <Button onClick={() => setAdding(!adding)}>New purchase order</Button>} />
      {write && adding && <NewPo onClose={() => setAdding(false)} />}
      <Field label="Status">
        <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as PoStatus | "")}>
          <option value="">All</option>
          {STATUSES.map((s) => <option key={s} value={s}>{PO_STATUS_LABEL[s]}</option>)}
        </select>
      </Field>
      <ErrorMsg error={q.error} />
      <DataTable
        caption="Purchase orders"
        columns={columns}
        rows={rows}
        rowKey={(p) => p.id}
        loading={q.isLoading}
        empty={
          <EmptyState
            message={vendors.data && vendors.data.length === 0 ? "Add a vendor before ordering." : "No purchase orders yet."}
            action={vendors.data && vendors.data.length === 0 && <Link className="text-blue-700 hover:underline" to="/procurement/vendors">Add vendor</Link>}
          />
        }
      />
    </div>
  );
}

const blankLine = { product_id: "", description: "", quantity: "1", cost: "", serialised: false, billable: true, taxable: "", markup: null as number | null };
type LineDraft = typeof blankLine;

function NewPo({ onClose }: { onClose: () => void }) {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const nav = useNavigate();
  const vendors = useQuery({ queryKey: ["procurement", "vendors", false], queryFn: () => procurement.vendors(false) });
  const orgs = useQuery({ queryKey: ["orgs-all"], queryFn: () => api<Organization[] | { items: Organization[] }>("/organizations?limit=200") });
  const products = useQuery({ queryKey: ["products"], queryFn: () => api<Product[]>("/products"), enabled: can(me, "billing:read") });
  const orgList = Array.isArray(orgs.data) ? orgs.data : orgs.data?.items ?? [];
  const [f, setF] = useState({ vendor_id: "", organization_id: "", expected_on: "", vendor_reference: "", notes: "" });
  const [lines, setLines] = useState<LineDraft[]>([{ ...blankLine }]);
  const [bad, setBad] = useState("");
  const create = useMutation({
    mutationFn: (json: Parameters<typeof procurement.createPurchaseOrder>[0]) => procurement.createPurchaseOrder(json),
    onSuccess: (po) => {
      qc.invalidateQueries({ queryKey: ["procurement"] });
      nav(`/procurement/purchase-orders/${po.id}`);
    },
  });
  const setLine = (i: number, patch: Partial<LineDraft>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const pickProduct = (i: number, id: string) => {
    const p = products.data?.find((x) => String(x.id) === id);
    setLine(i, { product_id: id, ...(p ? { description: p.name, cost: p.cost_cents != null ? (p.cost_cents / 100).toFixed(2) : "" } : {}) });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const out: PoLineInput[] = [];
    for (const [i, l] of lines.entries()) {
      const n = i + 1;
      const quantity = Number(l.quantity);
      if (!Number.isInteger(quantity) || quantity < 1) return setBad(`Line ${n}: quantity must be a whole number, 1 or more.`);
      const cost = l.cost.trim() === "" ? null : parseMoney(l.cost);
      if (cost !== null && cost < 0) return setBad(`Line ${n}: enter the unit cost, for example 123.45.`);
      if (l.cost.trim() !== "" && cost === null) return setBad(`Line ${n}: enter the unit cost, for example 123.45.`);
      if (l.markup !== null && l.markup > 100_000) return setBad(`Line ${n}: enter a markup up to 1000 %.`);
      if (!l.product_id && !l.description.trim()) return setBad(`Line ${n}: pick a product or type a description.`);
      if (!l.product_id && cost === null) return setBad(`Line ${n}: a free-text line needs a unit cost.`);
      out.push({
        product_id: l.product_id ? Number(l.product_id) : null,
        description: l.description.trim() || null,
        quantity,
        unit_cost_cents: cost,
        serialised: l.serialised,
        billable: l.billable,
        taxable: l.taxable === "" ? null : l.taxable === "yes",
        markup_bp: l.markup,
      });
    }
    setBad("");
    create.mutate({
      vendor_id: Number(f.vendor_id),
      organization_id: f.organization_id ? Number(f.organization_id) : null,
      expected_on: f.expected_on || null,
      vendor_reference: f.vendor_reference.trim() || null,
      notes: f.notes.trim() || null,
      lines: out,
    });
  };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  // Each line is a card on phones: a "Line N" heading, then plain visible labels. From lg up the
  // heading and labels are hidden (column headers replace them) and the group name still says "Line N".
  const lineLabel = "text-xs text-slate-500 lg:sr-only";
  const hideLabel = "lg:[&_label]:sr-only [&_label]:text-xs [&_label]:font-normal [&_label]:text-slate-500";
  const cols = "lg:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_4.5rem_8rem_7rem_7rem_auto_auto_auto]";
  return (
    <Panel title="New purchase order" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Vendor">
            <select required className={inputCls} value={f.vendor_id} onChange={set("vendor_id")}>
              <option value="">Choose a vendor</option>
              {(vendors.data ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </Field>
          <Field label="Client (optional)">
            <select className={inputCls} value={f.organization_id} onChange={set("organization_id")}>
              <option value="">Stock for general use</option>
              {orgList.filter((o) => !o.archived_at).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </Field>
          <Field label="Expected on"><input type="date" className={inputCls} value={f.expected_on} onChange={set("expected_on")} /></Field>
          <Field label="Vendor reference"><input className={inputCls} value={f.vendor_reference} onChange={set("vendor_reference")} /></Field>
          <div className="sm:col-span-2"><Field label="Notes"><input className={inputCls} value={f.notes} onChange={set("notes")} /></Field></div>
        </div>
        {vendors.data && vendors.data.length === 0 && <p className="text-sm text-slate-500">Add a vendor first (Vendors tab).</p>}
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-700">Lines</legend>
          <div aria-hidden="true" className={`hidden gap-2 text-xs font-semibold text-slate-500 lg:grid ${cols}`}>
            <span>Product</span><span>Description</span><span>Qty</span><span>Unit cost ($)</span><span>Markup (%)</span><span>Taxable</span>
            <span>Serialised</span><span>Billable</span><span />
          </div>
          {lines.map((l, i) => (
            <div key={i} role="group" aria-labelledby={`po-line-${i}`} className={`grid grid-cols-2 gap-2 rounded-lg border border-slate-200 p-3 lg:items-center lg:border-0 lg:p-0 ${cols}`}>
              <p id={`po-line-${i}`} className="col-span-2 text-sm font-medium lg:sr-only">{`Line ${i + 1}`}</p>
              <label className={`col-span-2 flex flex-col gap-1 lg:col-span-1 ${lineLabel}`}>Product
                <select className={inputCls} value={l.product_id} onChange={(e) => pickProduct(i, e.target.value)}>
                  <option value="">Free text</option>
                  {(products.data ?? []).filter((p) => !p.archived_at).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
              <label className={`col-span-2 flex flex-col gap-1 lg:col-span-1 ${lineLabel}`}>Description
                <input className={inputCls} value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} />
              </label>
              <label className={`flex flex-col gap-1 ${lineLabel}`}>Quantity
                <input className={inputCls} type="number" min={1} value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
              </label>
              <div className={hideLabel}><MoneyInput label="Unit cost" value={l.cost} onChange={(cost) => setLine(i, { cost })} /></div>
              <div className={hideLabel}>
                {l.markup === null ? (
                  <button type="button" className="text-sm text-blue-700 underline" onClick={() => setLine(i, { markup: 0 })}>Set markup</button>
                ) : (
                  <>
                    <PercentInput label="Markup" value={l.markup} onChange={(markup) => setLine(i, { markup })} />
                    <button type="button" className="mt-1 text-xs text-blue-700 underline" onClick={() => setLine(i, { markup: null })}>Use rule default</button>
                  </>
                )}
              </div>
              <label className={`flex flex-col gap-1 ${lineLabel}`}>Taxable
                <select className={inputCls} value={l.taxable} onChange={(e) => setLine(i, { taxable: e.target.value })}>
                  <option value="">From product</option><option value="yes">Yes</option><option value="no">No</option>
                </select>
              </label>
              <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={l.serialised} onChange={(e) => setLine(i, { serialised: e.target.checked })} /><span className="lg:sr-only">Serialised</span></label>
              <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={l.billable} onChange={(e) => setLine(i, { billable: e.target.checked })} /><span className="lg:sr-only">Billable</span></label>
              <div className="col-span-2 lg:col-span-1">
                {lines.length > 1 && <Button type="button" variant="secondary" aria-label={`Remove line ${i + 1}`} onClick={() => setLines(lines.filter((_, j) => j !== i))}>Remove</Button>}
              </div>
            </div>
          ))}
          <Button type="button" variant="secondary" onClick={() => setLines([...lines, { ...blankLine }])}>Add line</Button>
        </fieldset>
        {bad && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{bad}</p>}
        <ErrorMsg error={create.error} />
        <Button type="submit" disabled={create.isPending || !f.vendor_id}>Create purchase order</Button>
        <p className="text-xs text-slate-500">Markup is a percent such as 15 ({bpPercent(1500)}); leave it blank to use the markup rules.</p>
      </form>
    </Panel>
  );
}
