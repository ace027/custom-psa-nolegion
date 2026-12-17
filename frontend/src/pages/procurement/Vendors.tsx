import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormEvent, ReactNode, useState } from "react";
import { Vendor, procurement } from "../../api";
import { can, useMe } from "../../auth";
import DataTable, { Column } from "../../components/DataTable";
import PageHeader from "../../components/PageHeader";
import Panel from "../../components/Panel";
import StatusBadge from "../../components/StatusBadge";
import { useToast } from "../../components/Toast";
import { Button, ErrorMsg, Field, inputCls } from "../../ui";
import { PROCUREMENT_TABS } from "./PurchaseOrders";

const blank = { name: "", account_number: "", email: "", phone: "", website: "", notes: "" };

/** Row actions behind one "⋯" button (Edit, Archive), opened inline so the table cell never clips them. Escape or a choice closes it. */
export function RowMenu({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="inline-flex items-center justify-end gap-1" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      {open && <div role="menu" aria-label={label} className="flex gap-1">{children(() => setOpen(false))}</div>}
      <Button variant="secondary" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>⋯</Button>
    </div>
  );
}
export const itemCls = "rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100 disabled:opacity-50";

export default function Vendors() {
  const { data: me } = useMe();
  const write = can(me, "procurement:write");
  const qc = useQueryClient();
  const showToast = useToast();
  const [archived, setArchived] = useState(false);
  const [editing, setEditing] = useState<Vendor | "new" | null>(null);
  const q = useQuery({ queryKey: ["procurement", "vendors", archived], queryFn: () => procurement.vendors(archived) });
  const pos = useQuery({ queryKey: ["procurement", "pos", ""], queryFn: () => procurement.purchaseOrders({ status: "" }) });
  const refresh = () => qc.invalidateQueries({ queryKey: ["procurement", "vendors"] });
  const toggle = useMutation({
    mutationFn: (v: Vendor) => procurement.updateVendor(v.id, { archived: !v.archived_at }),
    onSuccess: (_r, v) => {
      refresh();
      if (!v.archived_at) {
        showToast({ message: `Archived ${v.name}`, undo: () => procurement.updateVendor(v.id, { archived: false }).then(refresh) });
      }
    },
  });
  const open = (v: Vendor) => (pos.data ?? []).filter((p) => p.vendor_id === v.id && ["draft", "ordered", "partial"].includes(p.status)).length;
  const columns: Column<Vendor>[] = [
    {
      key: "name",
      header: "Name",
      cell: (v) => (
        <span className={`font-medium ${v.archived_at ? "text-slate-600" : ""}`}>
          {v.name}
          {v.archived_at && <span className="ml-2"><StatusBadge tone="neutral">Archived</StatusBadge></span>}
        </span>
      ),
    },
    { key: "account", header: "Account", cell: (v) => v.account_number ?? "—" },
    { key: "contact", header: "Contact", cell: (v) => [v.email, v.phone].filter(Boolean).join(" · ") || "—" },
    { key: "open", header: "Open POs", numeric: true, cell: (v) => (pos.data ? open(v) : "—") },
    ...(write
      ? [{
          key: "actions",
          header: "Actions",
          className: "text-right",
          cell: (v: Vendor) => (
            <RowMenu label={`Actions for ${v.name}`}>
              {(close) => (
                <>
                  <button type="button" role="menuitem" className={itemCls} onClick={() => { close(); setEditing(v); }}>Edit</button>
                  <button type="button" role="menuitem" className={itemCls} disabled={toggle.isPending} onClick={() => { close(); toggle.mutate(v); }}>
                    {v.archived_at ? "Restore" : "Archive"}
                  </button>
                </>
              )}
            </RowMenu>
          ),
        }]
      : []),
  ];
  return (
    <div className="space-y-4">
      <PageHeader title="Vendors" breadcrumb="Procurement" tabs={PROCUREMENT_TABS} actions={write && <Button onClick={() => setEditing("new")}>Add vendor</Button>} />
      {write && editing && (
        <VendorForm
          key={editing === "new" ? "new" : editing.id}
          vendor={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onDone={() => { setEditing(null); refresh(); }}
        />
      )}
      <label className="flex items-center gap-1 text-sm">
        <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />Show archived
      </label>
      <ErrorMsg error={q.error ?? toggle.error} />
      <DataTable caption="Vendors" columns={columns} rows={q.data ?? []} rowKey={(v) => v.id} loading={q.isLoading} empty="No vendors yet." />
    </div>
  );
}

function VendorForm({ vendor, onClose, onDone }: { vendor: Vendor | null; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState(
    vendor
      ? { name: vendor.name, account_number: vendor.account_number ?? "", email: vendor.email ?? "", phone: vendor.phone ?? "", website: vendor.website ?? "", notes: vendor.notes ?? "" }
      : blank,
  );
  const save = useMutation({
    mutationFn: () => {
      const json = {
        name: f.name.trim(),
        account_number: f.account_number.trim() || null,
        email: f.email.trim() || null,
        phone: f.phone.trim() || null,
        website: f.website.trim() || null,
        notes: f.notes.trim() || null,
      };
      return vendor ? procurement.updateVendor(vendor.id, json) : procurement.createVendor(json);
    },
    onSuccess: onDone,
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };
  return (
    <Panel title={vendor ? `Edit ${vendor.name}` : "New vendor"} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-3">
        <Field label="Vendor name"><input required className={inputCls} value={f.name} onChange={set("name")} /></Field>
        <Field label="Account number"><input className={inputCls} value={f.account_number} onChange={set("account_number")} /></Field>
        <Field label="Vendor email"><input type="email" className={inputCls} value={f.email} onChange={set("email")} /></Field>
        <Field label="Vendor phone"><input className={inputCls} value={f.phone} onChange={set("phone")} /></Field>
        <Field label="Website"><input className={inputCls} value={f.website} onChange={set("website")} /></Field>
        <div className="sm:col-span-3"><Field label="Notes"><textarea className={inputCls} rows={2} value={f.notes} onChange={set("notes")} /></Field></div>
        <div className="space-y-2 sm:col-span-3">
          <ErrorMsg error={save.error} />
          <Button type="submit" disabled={save.isPending || !f.name.trim()}>Save vendor</Button>
        </div>
      </form>
    </Panel>
  );
}
