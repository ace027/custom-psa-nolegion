import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Invoice, InvoiceDetail, InvoiceLine, Organization, Page, api } from "../../api";
import { can, useMe } from "../../auth";
import ConfirmInline from "../../components/ConfirmInline";
import DataTable, { Column } from "../../components/DataTable";
import FilterBar from "../../components/FilterBar";
import Money from "../../components/Money";
import MoneyInput from "../../components/MoneyInput";
import PageHeader from "../../components/PageHeader";
import Panel from "../../components/Panel";
import { EmptyState, ErrorState, Skeleton } from "../../components/States";
import StatusBadge from "../../components/StatusBadge";
import { useToast } from "../../components/Toast";
import usePhone from "../../components/usePhone";
import useUrlState from "../../components/useUrlState";
import { fmtDate, fmtDateTime } from "../../format";
import TaxChoice, { NO_TAX, Tax, taxOf, useTaxRates } from "./TaxChoice";
import { money, parseMoney, percent, qty } from "../../money";
import { Button, Card, ErrorMsg, Field, inputCls } from "../../ui";
import { MenuItem, MoreMenu, badgeOf } from "./Runs";

const PAGE_SIZE = 100;
const linkCls = "font-medium text-blue-700 hover:underline";
const primaryLinkCls = "rounded-lg bg-blue-600 px-3 py-1.5 text-center text-sm font-medium text-on-accent hover:bg-blue-700";
// Invoice, due, payment dates are plain dates: format in UTC so west-of-UTC browsers do not show the day before.
const day = (d: string | null) => fmtDate(d, "UTC");
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** One combined status badge (B2) plus the 'Overdue n d' flag. Overdue comes from the server, which
 *  counts days in the business time zone, so it matches the Overdue filter. */
export function InvoiceBadges({ inv }: { inv: Invoice }) {
  const b = badgeOf(inv);
  return (
    <span className="inline-flex items-center gap-1">
      <StatusBadge tone={b.tone}>{b.label}</StatusBadge>
      {inv.status === "final" && inv.is_overdue && <StatusBadge tone="danger">Overdue {inv.days_past_due} d</StatusBadge>}
    </span>
  );
}

export function InvoiceList() {
  const { data: me } = useMe();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [f, setF, reset] = useUrlState({ q: "", status: "", pay: "", org: "" });
  const [creating, setCreating] = useState(sp.get("new") === "1");
  const [orgId, setOrgId] = useState(sp.get("org") ?? "");
  const canCreate = can(me, "billing:write");
  const orgs = useQuery({
    queryKey: ["orgs", "", false],
    queryFn: () => api<Page<Organization>>("/organizations?limit=200&include_archived=false&q="),
    enabled: creating && canCreate,
  });
  const list = useInfiniteQuery({
    queryKey: ["invoices", f.status, f.pay, f.org],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api<Page<Invoice>>(
        `/invoices?limit=${PAGE_SIZE}${pageParam ? `&offset=${pageParam}` : ""}${f.status ? `&status=${f.status}` : ""}${f.pay ? `&payment_status=${f.pay}` : ""}${f.org ? `&organization_id=${f.org}` : ""}`,
      ),
    getNextPageParam: (last) => (last.offset + last.items.length < last.total ? last.offset + last.items.length : undefined),
  });
  const create = useMutation({
    mutationFn: () => api<InvoiceDetail>("/invoices", { method: "POST", json: { organization_id: Number(orgId) } }),
    onSuccess: (i) => nav(`/billing/invoices/${i.id}`),
  });
  const loaded = list.data?.pages.flatMap((p) => p.items) ?? [];
  const total = list.data?.pages[0]?.total ?? 0;
  const needle = f.q.trim().toLowerCase();
  // shortcut: the API has no `q`, so search filters the loaded rows only; the note below warns when more exist. Add `q` to the API and queryKey to remove it.
  const rows = needle ? loaded.filter((i) => (i.number ?? "").toLowerCase().includes(needle) || i.organization_name.toLowerCase().includes(needle)) : loaded;
  const active = [f.q, f.status, f.pay, f.org].filter(Boolean).length;
  const newButton = canCreate && !creating && <Button onClick={() => setCreating(true)}>New invoice</Button>;

  const columns: Column<Invoice>[] = [
    {
      key: "number",
      header: "Number",
      cell: (i) => (
        <Link className={`${linkCls} inline-block min-w-6`} to={`/billing/invoices/${i.id}`} aria-label={i.number ? undefined : `Draft invoice #${i.id}`}>
          {i.number ?? "—"}
        </Link>
      ),
    },
    { key: "client", header: "Client", cell: (i) => i.organization_name },
    { key: "status", header: "Status", cell: (i) => <InvoiceBadges inv={i} /> },
    { key: "date", header: "Date", cell: (i) => day(i.invoice_date) },
    { key: "due", header: "Due", cell: (i) => day(i.due_date) },
    { key: "total", header: "Total", numeric: true, cell: (i) => <Money cents={i.total_cents} /> },
    { key: "balance", header: "Balance", numeric: true, cell: (i) => <Money cents={i.balance_cents} /> },
  ];

  return (
    <div>
      <PageHeader title="Invoices" subtitle="Drafts first, then finalized invoices, newest first." actions={newButton} />
      {creating && (
        <div className="mb-4">
          <Panel title="New invoice" onClose={() => setCreating(false)}>
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
              <div className="max-w-sm">
                <Field label="Client" required>
                  <select className={inputCls} required value={orgId} onChange={(e) => setOrgId(e.target.value)}>
                    <option value="">Select client…</option>
                    {orgs.data?.items.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                </Field>
              </div>
              <p className="text-sm text-slate-600">Creates an empty draft for a one-off invoice. Nothing is numbered or sent until you finalize it.</p>
              <ErrorMsg error={create.error ?? orgs.error} />
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button type="submit" disabled={create.isPending}>Create draft</Button>
                <Button type="button" variant="secondary" onClick={() => setCreating(false)}>Cancel</Button>
              </div>
            </form>
          </Panel>
        </div>
      )}
      <FilterBar activeCount={active} onReset={reset}>
        <Field label="Search invoices">
          <input type="search" className={inputCls} placeholder="Number or client" value={f.q} onChange={(e) => setF({ q: e.target.value })} />
        </Field>
        <Field label="Status">
          <select className={inputCls} value={f.status} onChange={(e) => setF({ status: e.target.value })}>
            <option value="">Any</option><option value="draft">Draft</option><option value="final">Finalized</option><option value="void">Void</option>
          </select>
        </Field>
        <Field label="Payment">
          <select className={inputCls} value={f.pay} onChange={(e) => setF({ pay: e.target.value })}>
            <option value="">Any</option><option value="open">Owes money</option><option value="overdue">Overdue</option><option value="unpaid">Nothing paid</option><option value="paid">Paid</option>
          </select>
        </Field>
      </FilterBar>
      <ErrorState error={list.error} onRetry={() => list.refetch()} />
      {!list.error && (
        <DataTable
          caption="Invoices"
          columns={columns}
          rows={rows}
          loading={list.isLoading}
          rowKey={(i) => i.id}
          empty={active ? (needle && list.hasNextPage ? `No loaded invoices match (searched ${loaded.length} of ${total}). Use Show more below to search the rest.` : "No invoices match these filters.") : <EmptyState message="No invoices yet. Start a monthly run, or create a one-off invoice." action={newButton} />}
        />
      )}
      {list.hasNextPage && (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-slate-600">
          <span>{needle ? `Searching ${loaded.length} of ${total} loaded invoices. Show more to search the rest.` : `Showing ${loaded.length} of ${total}`}</span>
          <Button variant="secondary" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>Show more</Button>
        </div>
      )}
    </div>
  );
}

type Confirm = null | "finalize" | "void" | "writeoff";

export function InvoicePage() {
  const id = Number(useParams().id);
  const { data: me } = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["invoice", id], queryFn: () => api<InvoiceDetail>(`/invoices/${id}`) });
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [reason, setReason] = useState("");
  const refresh = () => qc.invalidateQueries();
  const act = useMutation({
    mutationFn: ({ path, json }: { path: string; json?: object }) => api<InvoiceDetail>(`/invoices/${id}/${path}`, { method: "POST", json }),
    onSuccess: () => {
      setConfirm(null);
      setReason("");
      refresh();
    },
  });
  const unbilled = useMutation({
    mutationFn: () => api<InvoiceDetail>(`/invoices/${id}/add-unbilled`, { method: "POST" }),
    onSuccess: (after) => {
      const before = q.data;
      const added = after.lines.length - (before?.lines.length ?? 0);
      toast({
        message:
          added > 0
            ? `Added ${plural(added, "line")}, ${money(after.subtotal_cents - (before?.subtotal_cents ?? 0))}`
            : `Nothing unbilled for ${after.organization_name}`,
      });
      refresh();
    },
  });
  const email = useMutation({
    mutationFn: () => api(`/invoices/${id}/email`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notices"] });
      toast({ message: "Email prepared. Review it in Client emails." });
    },
  });
  const writeOff = useMutation({
    mutationFn: (r: string) => api(`/invoices/${id}/write-off`, { method: "POST", json: { reason: r } }),
    onSuccess: () => {
      setConfirm(null);
      setReason("");
      refresh();
    },
  });

  const inv = q.data;
  if (!inv) return q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : <Skeleton lines={8} />;
  const draft = inv.status === "draft";
  const canEdit = draft && can(me, "billing:write");
  const canFinalize = can(me, "billing:finalize");
  const inOpenRun = inv.billing_run_id !== null && draft;
  const balance = inv.balance_cents ?? 0;
  const name = inv.number ?? `Draft invoice #${inv.id}`;
  const runLink = inv.billing_run_id !== null ? `/billing/runs/${inv.billing_run_id}` : null;

  // One primary action per state.
  let primary = null;
  if (draft && inOpenRun && runLink) primary = <Link className={primaryLinkCls} to={runLink}>Open billing run</Link>;
  else if (draft && canFinalize) primary = <Button onClick={() => setConfirm("finalize")}>Finalize invoice</Button>;
  else if (inv.status === "final" && balance > 0 && can(me, "payment:write"))
    primary = <Link className={primaryLinkCls} to={`/billing/payments?new=1&org=${inv.organization_id}&invoice=${inv.id}`}>Record payment</Link>;

  const more: MenuItem[] = [{ label: "Download PDF", href: `/api/v1/invoices/${inv.id}/pdf` }];
  if (inv.status === "final" && can(me, "billing:write")) more.push({ label: "Prepare email to client", onSelect: () => email.mutate() });
  if (canEdit) more.push({ label: "Add unbilled time and charges", onSelect: () => unbilled.mutate() });
  if (runLink && !inOpenRun) more.push({ label: "Billing run", to: runLink });
  if (inv.status === "final" && canFinalize && balance > 0) more.push({ label: "Write off balance", danger: true, onSelect: () => setConfirm("writeoff") });
  if (inv.status !== "void" && canFinalize) more.push({ label: draft ? "Discard draft" : "Void invoice", danger: true, onSelect: () => setConfirm("void") });

  const who = `${name} for ${inv.organization_name}`;
  const cancel = () => {
    setConfirm(null);
    setReason("");
  };

  return (
    <div className="space-y-4">
      <PageHeader
        breadcrumb={<Link className="hover:underline" to="/billing/invoices">← Invoices</Link>}
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span>{name}</span>
            <InvoiceBadges inv={inv} />
          </span>
        }
        subtitle={
          <>
            <Link className="text-blue-700 hover:underline" to={`/organizations/${inv.organization_id}`}>{inv.organization_name}</Link>
            {inv.invoice_date
              ? ` · Invoice date ${day(inv.invoice_date)} · Due ${day(inv.due_date)}${inv.terms_days !== null ? ` (Net ${inv.terms_days})` : ""}`
              : " · Not numbered or sent until finalized"}
          </>
        }
        actions={<>{primary}<MoreMenu items={more} /></>}
      />
      {confirm === "finalize" && (
        <ConfirmInline
          prompt={`Finalize ${who}, total ${money(inv.total_cents)}?`}
          summary="It will be numbered and can no longer be edited."
          confirmLabel="Finalize invoice"
          onConfirm={() => act.mutate({ path: "finalize", json: {} })}
          onCancel={cancel}
        />
      )}
      {confirm === "void" && draft && (
        <ConfirmInline
          danger
          prompt={`Discard ${who}, total ${money(inv.total_cents)}?`}
          confirmLabel="Discard draft"
          onConfirm={() => act.mutate({ path: "void", json: { reason: "" } })}
          onCancel={cancel}
        />
      )}
      {confirm === "void" && !draft && (
        <ConfirmInline
          danger
          prompt={`Void ${who}, total ${money(inv.total_cents)}?`}
          summary="Its number is kept and never reused."
          reason={{ label: "Reason", value: reason, onChange: setReason, required: true }}
          confirmLabel="Void invoice"
          onConfirm={() => act.mutate({ path: "void", json: { reason: reason.trim() } })}
          onCancel={cancel}
        />
      )}
      {confirm === "writeoff" && (
        <ConfirmInline
          danger
          prompt={`Write off the ${money(balance)} balance on ${who} as uncollectible?`}
          reason={{ label: "Reason", value: reason, onChange: setReason, required: true }}
          confirmLabel="Write off balance"
          onConfirm={() => writeOff.mutate(reason.trim())}
          onCancel={cancel}
        />
      )}
      <ErrorMsg error={act.error ?? unbilled.error ?? email.error ?? writeOff.error} />
      {inOpenRun && <p className="text-sm text-slate-600">This draft is part of a billing run: finalize it from the run.</p>}
      {inv.warnings.length > 0 && <Card title="Warnings"><ul className="list-disc pl-5 text-sm text-amber-800">{inv.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></Card>}
      {inv.status === "void" && <p className="rounded bg-slate-100 p-2 text-sm">Voided{inv.void_reason ? `: ${inv.void_reason}` : ""}. Its number is kept and never reused.</p>}
      <div className={inv.status === "final" ? "grid gap-4 lg:grid-cols-[1fr_16rem] lg:items-start" : ""}>
        <Lines inv={inv} editable={canEdit} onDone={refresh} />
        {inv.status === "final" && <Summary inv={inv} />}
      </div>
      {canEdit && <AddLine invoiceId={inv.id} orgId={inv.organization_id} onDone={refresh} />}
      {inv.status === "final" && <Payments inv={inv} canVoid={canFinalize} onDone={refresh} />}
      {!draft && <p className="text-sm text-slate-600">This invoice is frozen. Correct it with a credit memo.</p>}
      {inv.memo && <p className="whitespace-pre-wrap text-sm"><b>Notes:</b> {inv.memo}</p>}
      <p className="text-xs text-slate-500">Created {fmtDateTime(inv.created_at)}.</p>
    </div>
  );
}

function Summary({ inv }: { inv: InvoiceDetail }) {
  const rows: [string, number][] = [
    ["Total", inv.total_cents],
    ["Paid", inv.paid_cents ?? 0],
    ["Credits", inv.credited_cents ?? 0],
  ];
  if ((inv.written_off_cents ?? 0) > 0) rows.push(["Written off", inv.written_off_cents ?? 0]);
  return (
    <section aria-label="Balance" className="rounded-xl border border-slate-200 bg-surface p-4 text-sm">
      <dl className="space-y-1">
        {rows.map(([label, cents]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-slate-600">{label}</dt>
            <dd><Money cents={cents} /></dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 border-t border-slate-200 pt-1 font-semibold">
          <dt>Balance due</dt>
          <dd><Money cents={inv.balance_cents ?? 0} /></dd>
        </div>
      </dl>
    </section>
  );
}

function Lines({ inv, editable, onDone }: { inv: InvoiceDetail; editable: boolean; onDone: () => void }) {
  const phone = usePhone();
  const [editing, setEditing] = useState<number | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const del = useMutation({
    mutationFn: (lineId: number) => api(`/invoice-lines/${lineId}`, { method: "DELETE" }),
    onSuccess: () => {
      setRemoving(null);
      onDone();
    },
  });
  const row = (l: InvoiceLine) => ({
    editing: editing === l.id,
    removing: removing === l.id,
    edit: () => { setRemoving(null); setEditing(l.id); },
    remove: () => { setEditing(null); setRemoving(l.id); },
  });
  const edit = (l: InvoiceLine) => <LineEdit line={l} orgId={inv.organization_id} onCancel={() => setEditing(null)} onDone={() => { setEditing(null); onDone(); }} />;
  const confirmRemove = (l: InvoiceLine) => (
    <ConfirmInline
      danger
      prompt={`Remove "${l.description}" (${money(l.amount_cents)})?`}
      confirmLabel="Remove line"
      onConfirm={() => del.mutate(l.id)}
      onCancel={() => setRemoving(null)}
    />
  );
  const actions = (l: InvoiceLine) =>
    editable && (
      <span className="flex justify-end gap-3 whitespace-nowrap">
        <button type="button" className="text-blue-700 hover:underline" aria-label={`Edit ${l.description}`} onClick={row(l).edit}>Edit</button>
        <button type="button" className="text-red-700 hover:underline" aria-label={`Remove ${l.description}`} onClick={row(l).remove}>Remove</button>
      </span>
    );
  const tax = (l: InvoiceLine) => (l.tax_rate_bp ? `${money(l.tax_cents)} (${percent(l.tax_rate_bp)})` : "—");

  if (phone) {
    return (
      <div className="space-y-2">
        <ErrorMsg error={del.error} />
        {inv.lines.length === 0 && <EmptyState message="No lines yet." />}
        <ul className="space-y-2">
          {inv.lines.map((l) => (
            <li key={l.id} className="rounded-lg border border-slate-200 bg-surface p-3 text-sm">
              {row(l).editing ? edit(l) : (
                <>
                  <p className="font-medium">{l.description}</p>
                  <p className="mt-1 tabular-nums text-slate-600">{qty(l.quantity)} × {money(l.unit_price_cents)} = <b className="text-slate-900">{money(l.amount_cents)}</b></p>
                  <p className="text-xs text-slate-500">Tax {tax(l)}</p>
                  {editable && <div className="mt-2 [&_button]:min-h-11">{actions(l)}</div>}
                  {row(l).removing && <div className="mt-2">{confirmRemove(l)}</div>}
                </>
              )}
            </li>
          ))}
        </ul>
        <dl className="rounded-lg border border-slate-200 bg-surface p-3 text-sm">
          <div className="flex justify-between"><dt className="text-slate-600">Subtotal</dt><dd><Money cents={inv.subtotal_cents} /></dd></div>
          <div className="flex justify-between"><dt className="text-slate-600">Tax</dt><dd><Money cents={inv.tax_cents} /></dd></div>
          <div className="flex justify-between font-semibold"><dt>Total</dt><dd><Money cents={inv.total_cents} /></dd></div>
        </dl>
      </div>
    );
  }

  const cols = editable ? 6 : 5;
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-surface">
      <ErrorMsg error={del.error} />
      <table className="w-full text-sm">
        <caption className="sr-only">Invoice lines</caption>
        <thead className="border-b border-slate-200 text-left text-slate-500">
          <tr>
            <th scope="col" className="px-3 py-2 font-semibold normal-case tracking-normal">Description</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold normal-case tracking-normal">Qty</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold normal-case tracking-normal">Unit price</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold normal-case tracking-normal">Amount</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold normal-case tracking-normal">Tax</th>
            {editable && <th scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {inv.lines.length === 0 && <tr><td colSpan={cols} className="px-3 py-3 text-slate-500">No lines yet.</td></tr>}
          {inv.lines.map((l) =>
            row(l).editing ? (
              <tr key={l.id}><td colSpan={cols} className="px-3 py-2">{edit(l)}</td></tr>
            ) : (
              <Fragment key={l.id}>
                <tr className="align-top">
                  <td className="px-3 py-2">{l.description}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{qty(l.quantity)}</td>
                  <td className="whitespace-nowrap px-3 py-2"><Money cents={l.unit_price_cents} /></td>
                  <td className="whitespace-nowrap px-3 py-2"><Money cents={l.amount_cents} /></td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{tax(l)}</td>
                  {editable && <td className="px-3 py-2">{actions(l)}</td>}
                </tr>
                {row(l).removing && <tr><td colSpan={cols} className="px-3 py-2">{confirmRemove(l)}</td></tr>}
              </Fragment>
            ),
          )}
        </tbody>
        <tfoot className="border-t border-slate-200">
          <tr><td colSpan={3} className="px-3 py-1.5 text-right text-slate-500">Subtotal</td><td className="px-3 py-1.5"><Money cents={inv.subtotal_cents} /></td><td colSpan={cols - 4} /></tr>
          <tr><td colSpan={3} className="px-3 py-1.5 text-right text-slate-500">Tax</td><td className="px-3 py-1.5"><Money cents={inv.tax_cents} /></td><td colSpan={cols - 4} /></tr>
          <tr className="font-semibold"><td colSpan={3} className="px-3 py-1.5 text-right">Total</td><td className="px-3 py-1.5"><Money cents={inv.total_cents} /></td><td colSpan={cols - 4} /></tr>
        </tfoot>
      </table>
    </div>
  );
}

function LineEdit({ line, orgId, onCancel, onDone }: { line: InvoiceLine; orgId: number; onCancel: () => void; onDone: () => void }) {
  const rates = useTaxRates(orgId);
  const [picked, setTax] = useState<Tax | null>(null); // null = the line keeps the tax it has
  const tax = picked ?? taxOf(line, rates);
  const [f, setF] = useState({ description: line.description, quantity: qty(line.quantity), price: money(line.unit_price_cents).replace("$", "") });
  const [err, setErr] = useState<string | undefined>();
  const save = useMutation({
    mutationFn: () => {
      const cents = parseMoney(f.price);
      if (cents === null) throw new Error("Enter a valid price, e.g. 125.00");
      return api(`/invoice-lines/${line.id}`, { method: "PATCH", json: { description: f.description, quantity: f.quantity, unit_price_cents: cents, ...picked } });
    },
    onSuccess: () => { setErr(undefined); onDone(); },
    onError: (e) => setErr((e as Error).message),
  });
  // Preview only; the server computes the stored amount when the line is saved.
  const cents = parseMoney(f.price);
  const q = Number(f.quantity);
  const amount = cents !== null && f.quantity.trim() !== "" && Number.isFinite(q) ? Math.round(cents * q) : null;
  return (
    <form className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div className="min-w-0 sm:flex-1 sm:basis-72">
        <Field label="Description"><input aria-label="Line description" className={inputCls} required value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      </div>
      <div className="w-28">
        <Field label="Quantity"><input aria-label="Line quantity" inputMode="decimal" className={`${inputCls} text-right tabular-nums`} value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></Field>
      </div>
      <MoneyInput label="Price" value={f.price} onChange={(v) => setF({ ...f, price: v })} error={err} />
      <TaxChoice label={`${line.description} taxable`} value={tax} onChange={setTax} rates={rates} />
      <p className="text-sm sm:pb-1.5" aria-live="polite">Amount <b className="tabular-nums">{amount === null ? "—" : money(amount)}</b></p>
      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending}>Save</Button>
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

function AddLine({ invoiceId, orgId, onDone }: { invoiceId: number; orgId: number; onDone: () => void }) {
  const rates = useTaxRates(orgId);
  const [tax, setTax] = useState(NO_TAX);
  const [f, setF] = useState({ description: "", quantity: "1", price: "" });
  const [err, setErr] = useState<string | undefined>();
  const add = useMutation({
    mutationFn: () => {
      const cents = parseMoney(f.price);
      if (cents === null) throw new Error("Enter a valid price, e.g. 125.00 (negative for a credit)");
      return api(`/invoices/${invoiceId}/lines`, { method: "POST", json: { description: f.description, quantity: f.quantity, unit_price_cents: cents, ...tax } });
    },
    onSuccess: () => { setErr(undefined); setF({ description: "", quantity: "1", price: "" }); setTax(NO_TAX); onDone(); },
    onError: (e) => setErr((e as Error).message),
  });
  return (
    <form className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-surface p-4 sm:flex-row sm:flex-wrap sm:items-end" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
      <div className="min-w-0 sm:w-72">
        <Field label="Add a line (or a credit)"><input className={inputCls} required value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      </div>
      <div className="w-24"><Field label="Qty"><input className={`${inputCls} text-right tabular-nums`} inputMode="decimal" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></Field></div>
      <MoneyInput label="Unit price" value={f.price} onChange={(v) => setF({ ...f, price: v })} error={err} />
      <TaxChoice label="Line taxable" value={tax} onChange={setTax} rates={rates} />
      <Button type="submit" variant="secondary" disabled={add.isPending}>Add line</Button>
      <p className="basis-full text-xs text-slate-500">Use a negative price for a credit.</p>
    </form>
  );
}

function Payments({ inv, canVoid, onDone }: { inv: InvoiceDetail; canVoid: boolean; onDone: () => void }) {
  const [pending, setPending] = useState<null | { kind: "payment" | "writeoff"; id: number; label: string }>(null);
  const [reason, setReason] = useState("");
  const done = () => { setPending(null); setReason(""); onDone(); };
  const unapply = useMutation({ mutationFn: ({ id, r }: { id: number; r: string }) => api(`/payment-applications/${id}/void`, { method: "POST", json: { reason: r } }), onSuccess: done });
  const voidWo = useMutation({ mutationFn: ({ id, r }: { id: number; r: string }) => api(`/write-offs/${id}/void`, { method: "POST", json: { reason: r } }), onSuccess: done });
  if (inv.payments.length === 0 && inv.write_offs.length === 0) return null;
  const struck = (voided: string | null) => (voided ? "text-slate-500" : "");
  return (
    <Card title="Payments and write-offs">
      {pending && (
        <div className="mb-3">
          <ConfirmInline
            danger
            prompt={pending.label}
            reason={{ label: "Reason", value: reason, onChange: setReason, required: true }}
            confirmLabel={pending.kind === "payment" ? "Undo payment" : "Reverse write-off"}
            onConfirm={() => (pending.kind === "payment" ? unapply : voidWo).mutate({ id: pending.id, r: reason.trim() })}
            onCancel={() => { setPending(null); setReason(""); }}
          />
        </div>
      )}
      <ErrorMsg error={unapply.error ?? voidWo.error} />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Payments and write-offs on this invoice</caption>
          <thead className="border-b border-slate-200 text-left text-slate-500">
            <tr>
              <th scope="col" className="px-2 py-1.5 font-semibold normal-case tracking-normal">Date</th>
              <th scope="col" className="px-2 py-1.5 font-semibold normal-case tracking-normal">Method</th>
              <th scope="col" className="px-2 py-1.5 font-semibold normal-case tracking-normal">Reference</th>
              <th scope="col" className="px-2 py-1.5 text-right font-semibold normal-case tracking-normal">Amount</th>
              <th scope="col" className="px-2 py-1.5"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {inv.payments.map((p) => (
              <tr key={p.application_id} className={struck(p.voided_at)}>
                <td className="whitespace-nowrap px-2 py-1.5">{day(p.received_on)}</td>
                <td className="px-2 py-1.5">{p.method.charAt(0).toUpperCase() + p.method.slice(1)}</td>
                <td className="px-2 py-1.5">{p.reference ?? "—"}{p.voided_at && <span className="ml-2"><StatusBadge tone="neutral">Undone</StatusBadge> {p.void_reason}</span>}</td>
                <td className="whitespace-nowrap px-2 py-1.5"><Money cents={p.amount_cents} /></td>
                <td className="px-2 py-1.5 text-right">
                  {!p.voided_at && canVoid && (
                    <button type="button" className="text-red-700 hover:underline" aria-label={`Undo payment of ${money(p.amount_cents)}`}
                      onClick={() => setPending({ kind: "payment", id: p.application_id, label: `Undo the ${money(p.amount_cents)} payment on ${inv.number} for ${inv.organization_name}?` })}>
                      Undo
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {inv.write_offs.map((w) => (
              <tr key={`w${w.id}`} className={struck(w.voided_at)}>
                <td className="whitespace-nowrap px-2 py-1.5">{fmtDate(w.created_at)}</td>
                <td className="px-2 py-1.5">Write-off</td>
                <td className="px-2 py-1.5">{w.reason}{w.voided_at && <span className="ml-2"><StatusBadge tone="neutral">Reversed</StatusBadge> {w.void_reason}</span>}</td>
                <td className="whitespace-nowrap px-2 py-1.5"><Money cents={w.amount_cents} /></td>
                <td className="px-2 py-1.5 text-right">
                  {!w.voided_at && canVoid && (
                    <button type="button" className="text-red-700 hover:underline" aria-label={`Reverse write-off of ${money(w.amount_cents)}`}
                      onClick={() => setPending({ kind: "writeoff", id: w.id, label: `Reverse the ${money(w.amount_cents)} write-off on ${inv.number} for ${inv.organization_name}?` })}>
                      Reverse
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
