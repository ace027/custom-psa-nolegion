import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormEvent, useState } from "react";
import { AppSettings, MarkupRule, PRODUCT_CATEGORIES, Product, ProductCategory, api, bpPercent, procurement } from "../../api";
import { can, useMe } from "../../auth";
import { Button, Card, ErrorMsg, Field, inputCls } from "../../ui";
import ConfirmInline from "../../components/ConfirmInline";
import PageHeader from "../../components/PageHeader";
import PercentInput from "../../components/PercentInput";
import SaveStatus from "../../components/SaveStatus";
import { Skeleton } from "../../components/States";
import { PROCUREMENT_TABS, pctLabel } from "./PurchaseOrders";
import { RowMenu, itemCls } from "./Vendors";

const MAX_BP = 100_000;
const TOO_HIGH = "Enter a percent up to 1000.";
const CATEGORY_LABEL: Record<ProductCategory, string> = { hardware: "Hardware", software: "Software", license: "License", other: "Other" };

/** Owner decision 3: while the default markup is 0, delivered items bill at cost. */
export function ZeroMarkupNote({ bp }: { bp: number | undefined }) {
  if (bp !== 0) return null;
  return <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Default markup is 0 %: items bill at cost</p>;
}

export default function MarkupRules() {
  const { data: me } = useMe();
  const write = can(me, "billing:write");
  const qc = useQueryClient();
  const rules = useQuery({ queryKey: ["procurement", "markup"], queryFn: procurement.markupRules });
  const products = useQuery({ queryKey: ["products"], queryFn: () => api<Product[]>("/products"), enabled: can(me, "billing:read") });
  const refresh = () => qc.invalidateQueries({ queryKey: ["procurement", "markup"] });
  const settings = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings & { default_markup_bp: number }>("/settings") });
  const [deleting, setDeleting] = useState<MarkupRule | null>(null);
  const remove = useMutation({ mutationFn: (id: number) => procurement.deleteMarkupRule(id), onSuccess: () => { setDeleting(null); refresh(); } });
  const name = (id: number) => products.data?.find((p) => p.id === id)?.name ?? `Product #${id}`;
  const byProduct = (rules.data ?? []).filter((r) => r.product_id !== null);
  const byCategory = (rules.data ?? []).filter((r) => r.category !== null);
  return (
    <div className="space-y-4">
      <PageHeader title="Markup rules" breadcrumb="Procurement" tabs={PROCUREMENT_TABS} />
      <p className="text-sm text-slate-600">
        A delivered item is billed at cost plus markup. The markup comes from the first match: the line, then the product rule, then the category rule, then the default.
      </p>
      <DefaultMarkup write={write} />
      <ErrorMsg error={rules.error ?? remove.error} />
      {rules.isLoading && <Skeleton lines={3} />}
      {rules.data && (
        <Card title="Rules">
          <div className="space-y-4">
            {rules.data.length === 0 && <p className="text-sm text-slate-500">No markup rules yet. Everything uses the default markup.</p>}
            {write && deleting && (
              <ConfirmInline
                danger
                prompt={`Delete the ${deleting.product_id !== null ? name(deleting.product_id) : CATEGORY_LABEL[deleting.category as ProductCategory]} rule (${bpPercent(deleting.markup_bp)})? New deliveries fall back to the default markup${settings.data ? `, cost + ${pctLabel(settings.data.default_markup_bp)}` : ""}. Items already delivered keep their price.`}
                confirmLabel="Confirm delete"
                onConfirm={() => remove.mutate(deleting.id)}
                onCancel={() => { setDeleting(null); remove.reset(); }}
              />
            )}
            <RuleTable title="Product rules" rules={byProduct} label={(r) => name(r.product_id as number)} write={write} onChange={refresh} onDelete={setDeleting} />
            <RuleTable title="Category rules" rules={byCategory} label={(r) => CATEGORY_LABEL[r.category as ProductCategory]} write={write} onChange={refresh} onDelete={setDeleting} />
          </div>
        </Card>
      )}
      {write && <AddRule products={(products.data ?? []).filter((p) => !p.archived_at)} onDone={refresh} />}
    </div>
  );
}

function DefaultMarkup({ write }: { write: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings & { default_markup_bp: number }>("/settings") });
  const [bp, setBp] = useState<number | null>(null);
  const save = useMutation({
    mutationFn: (bp: number) => api("/settings", { method: "PATCH", json: { default_markup_bp: bp } }),
    onSuccess: () => { setBp(null); qc.invalidateQueries(); },
  });
  if (!q.data) return <ErrorMsg error={q.error} />;
  const saved = q.data.default_markup_bp;
  const shown = bp ?? saved;
  return (
    <Card title="Default markup">
      <div className="space-y-3">
        <ZeroMarkupNote bp={saved} />
        <form onSubmit={(e) => { e.preventDefault(); if (bp !== null && bp <= MAX_BP) save.mutate(bp); }} className="flex flex-wrap items-end gap-2">
          <PercentInput label="Default markup" value={shown} readOnly={!write} onChange={setBp} error={shown > MAX_BP ? TOO_HIGH : undefined} />
          {write && bp !== null && bp !== saved && <Button type="submit" disabled={save.isPending || bp > MAX_BP}>Save default</Button>}
          <SaveStatus state={save.isPending ? "saving" : save.isSuccess ? "saved" : save.isError ? "error" : "idle"} error={save.error} />
        </form>
        {saved > 0 && <p className="text-sm text-slate-600">New deliveries: cost + {pctLabel(saved)}</p>}
      </div>
    </Card>
  );
}

function RuleTable({ title, rules, label, write, onChange, onDelete }: {
  title: string; rules: MarkupRule[]; label: (r: MarkupRule) => string; write: boolean; onChange: () => void; onDelete: (r: MarkupRule) => void;
}) {
  const [edit, setEdit] = useState<{ id: number; bp: number } | null>(null);
  const save = useMutation({
    mutationFn: ({ id, bp }: { id: number; bp: number }) => procurement.updateMarkupRule(id, bp),
    onSuccess: () => { setEdit(null); onChange(); },
  });
  if (rules.length === 0) return null;
  const commit = (r: MarkupRule) => edit && edit.bp <= MAX_BP && save.mutate({ id: r.id, bp: edit.bp });
  return (
    <section>
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      <table className="w-full text-sm">
        <caption className="sr-only">{title}</caption>
        <thead>
          <tr className="border-b border-slate-200 text-left text-slate-500">
            <th scope="col" className="py-1.5">Applies to</th><th scope="col">Markup</th><th scope="col"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {rules.map((r) => (
            <tr key={r.id} className="border-b border-slate-100">
              <td className="py-1.5">{label(r)}</td>
              <td>
                {write && edit?.id === r.id ? (
                  <PercentInput label={`Markup for ${label(r)}`} value={edit.bp} onChange={(bp) => setEdit({ id: r.id, bp })} error={edit.bp > MAX_BP ? TOO_HIGH : undefined} />
                ) : bpPercent(r.markup_bp)}
              </td>
              <td className="text-right">
                {write && (
                  <span className="flex justify-end gap-2">
                    {edit?.id === r.id ? (
                      <>
                        <Button aria-label={`Save ${label(r)}`} disabled={save.isPending} onClick={() => commit(r)}>Save</Button>
                        <Button variant="secondary" aria-label={`Cancel editing ${label(r)}`} onClick={() => setEdit(null)}>Cancel</Button>
                      </>
                    ) : (
                      <Button variant="secondary" aria-label={`Edit ${label(r)} markup`} onClick={() => setEdit({ id: r.id, bp: r.markup_bp })}>Edit</Button>
                    )}
                    <RowMenu label={`Actions for ${label(r)} rule`}>
                      {(close) => <button type="button" role="menuitem" className={itemCls} onClick={() => { close(); onDelete(r); }}>Delete</button>}
                    </RowMenu>
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ErrorMsg error={save.error} />
    </section>
  );
}

function AddRule({ products, onDone }: { products: Product[]; onDone: () => void }) {
  const [target, setTarget] = useState<"product" | "category">("category");
  const [productId, setProductId] = useState("");
  const [category, setCategory] = useState<ProductCategory>("hardware");
  const [bp, setBp] = useState(0);
  const [bad, setBad] = useState("");
  const add = useMutation({
    mutationFn: (json: Parameters<typeof procurement.createMarkupRule>[0]) => procurement.createMarkupRule(json),
    onSuccess: () => { setBp(0); setProductId(""); onDone(); },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (bp > MAX_BP) return setBad(TOO_HIGH);
    if (target === "product" && !productId) return setBad("Choose a product.");
    setBad("");
    add.mutate(target === "product" ? { product_id: Number(productId), markup_bp: bp } : { category, markup_bp: bp });
  };
  return (
    <Card title="Add a rule">
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <Field label="Rule for">
          <select className={inputCls} value={target} onChange={(e) => setTarget(e.target.value as "product" | "category")}>
            <option value="category">A category</option><option value="product">A product</option>
          </select>
        </Field>
        {target === "category" ? (
          <Field label="Category">
            <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value as ProductCategory)}>
              {PRODUCT_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
            </select>
          </Field>
        ) : (
          <Field label="Product">
            <select className={inputCls} value={productId} onChange={(e) => setProductId(e.target.value)}>
              <option value="">Choose a product</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        )}
        <PercentInput label="New rule markup" value={bp} onChange={setBp} />
        <Button type="submit" disabled={add.isPending}>Add rule</Button>
      </form>
      {bad && <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{bad}</p>}
      <ErrorMsg error={add.error} />
    </Card>
  );
}
