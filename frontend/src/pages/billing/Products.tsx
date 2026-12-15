import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Product, api } from "../../api";
import { can, useMe } from "../../auth";
import DataTable, { Column } from "../../components/DataTable";
import Money from "../../components/Money";
import MoneyInput from "../../components/MoneyInput";
import PageHeader from "../../components/PageHeader";
import Panel from "../../components/Panel";
import StatusBadge from "../../components/StatusBadge";
import { useToast } from "../../components/Toast";
import { parseMoney } from "../../money";
import { Button, ErrorMsg, Field, inputCls } from "../../ui";

const BLANK = { sku: "", name: "", price: "", cost: "", taxable: true };
/** Margin as a whole percent of the price; a zero price has no margin. */
export const marginPct = (p: Product) => p.cost_cents === null || p.unit_price_cents === 0 ? null : Math.round(((p.unit_price_cents - p.cost_cents) / p.unit_price_cents) * 100);

export default function Products() {
  const { data: me } = useMe();
  const canWrite = can(me, "billing:write");
  const qc = useQueryClient();
  const toast = useToast();
  const list = useQuery({ queryKey: ["products", "all"], queryFn: () => api<Product[]>("/products?include_archived=true") });
  const [open, setOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [f, setF] = useState(BLANK);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["products"] }); };
  const create = useMutation({
    mutationFn: () => {
      const price = parseMoney(f.price), cost = f.cost ? parseMoney(f.cost) : null;
      if (price === null || (f.cost && cost === null)) throw new Error("Enter valid amounts, e.g. 899.00");
      return api("/products", { method: "POST", json: { sku: f.sku || null, name: f.name, unit_price_cents: price, cost_cents: cost, taxable: f.taxable } });
    },
    onSuccess: () => { setF(BLANK); setOpen(false); refresh(); },
  });
  const flip = (p: Product, archive: boolean) => api(`/products/${p.id}/${archive ? "archive" : "unarchive"}`, { method: "POST" });
  const toggle = useMutation({
    mutationFn: (p: Product) => flip(p, !p.archived_at),
    onSuccess: (_d, p) => {
      refresh();
      toast({ message: `${p.name} ${p.archived_at ? "restored" : "archived"}`, undo: () => flip(p, !!p.archived_at).then(refresh) });
    },
  });
  const all = list.data ?? [];
  const rows = showArchived ? all : all.filter((p) => !p.archived_at);
  // Cost is withheld from users who cannot see it, so hide Cost and Margin when no row has one.
  const hasCost = all.some((p) => p.cost_cents !== null);
  const grey = (p: Product) => p.archived_at ? "text-slate-500" : "";
  const cols: Column<Product>[] = [
    { key: "name", header: "Name", cell: (p) => <span className={grey(p)}>{p.name}{p.archived_at && <> <StatusBadge tone="neutral">Archived</StatusBadge></>}</span> },
    { key: "sku", header: "SKU", cell: (p) => <span className={grey(p)}>{p.sku ?? "—"}</span> },
    { key: "price", header: "Price", numeric: true, cell: (p) => <Money cents={p.unit_price_cents} className={grey(p)} /> },
    ...(hasCost ? [
      { key: "cost", header: "Cost", numeric: true, cell: (p: Product) => <Money cents={p.cost_cents} className={grey(p)} /> },
      { key: "margin", header: "Margin %", numeric: true, cell: (p: Product) => { const m = marginPct(p); return <span className={grey(p)}>{m === null ? "—" : `${m}%`}</span>; } },
    ] : []),
    { key: "tax", header: "Tax", cell: (p) => p.taxable ? <StatusBadge tone="info">Taxable</StatusBadge> : "" },
    ...(canWrite ? [{ key: "actions", header: "Actions", cell: (p: Product) => <button aria-label={`${p.archived_at ? "Restore" : "Archive"} ${p.name}`} className="text-blue-700 hover:underline" onClick={() => toggle.mutate(p)}>{p.archived_at ? "Restore" : "Archive"}</button> }] : []),
  ];
  return (
    <div className="space-y-4">
      <PageHeader
        title="Products"
        subtitle="Catalog of things you resell. Prices are copied onto each sale when it is recorded, so changing a price here never changes past charges or invoices."
        actions={canWrite && <Button onClick={() => setOpen(true)}>New product</Button>}
      />
      <ErrorMsg error={list.error ?? toggle.error} />
      {open && (
        <Panel title="New product" onClose={() => setOpen(false)}>
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
            <div className="w-32"><Field label="SKU"><input className={inputCls} value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} /></Field></div>
            <div className="w-64"><Field label="Name"><input className={inputCls} required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field></div>
            <MoneyInput label="Price ($)" value={f.price} onChange={(v) => setF({ ...f, price: v })} />
            <MoneyInput label="Cost ($)" value={f.cost} onChange={(v) => setF({ ...f, cost: v })} />
            <label className="flex items-center gap-1 pb-2 text-sm"><input type="checkbox" checked={f.taxable} onChange={(e) => setF({ ...f, taxable: e.target.checked })} />Taxable</label>
            <Button type="submit">Add product</Button><Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <div className="basis-full"><ErrorMsg error={create.error} /></div>
          </form>
        </Panel>
      )}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />Show archived</label>
      <DataTable caption="Products" columns={cols} rows={rows} loading={list.isLoading} rowKey={(p) => p.id} empty="No products." />
    </div>
  );
}
