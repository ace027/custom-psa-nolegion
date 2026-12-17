import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormEvent, Fragment, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LEAD_STATUS_LABEL, Lead, LeadStatus, User, api, isAssignable, crmApi } from "../../api";
import { can, useMe } from "../../auth";
import ConfirmInline from "../../components/ConfirmInline";
import FilterBar from "../../components/FilterBar";
import MoneyInput from "../../components/MoneyInput";
import PageHeader from "../../components/PageHeader";
import Panel from "../../components/Panel";
import SaveStatus from "../../components/SaveStatus";
import { EmptyState, Skeleton } from "../../components/States";
import useUrlState from "../../components/useUrlState";
import { money, parseMoney } from "../../money";
import { Button, Card, ErrorMsg, Field, inputCls } from "../../ui";
import { clientRoute } from "../../clientScope";
import { SALES_TABS } from "./Sales";

type Open = Exclude<LeadStatus, "converted">;
const STATUSES: Open[] = ["new", "contacted", "qualified", "disqualified"];

export default function Leads() {
  const { data: me } = useMe();
  const write = can(me, "crm:write");
  const qc = useQueryClient();
  const [{ status, q: search }, setFilter, resetFilter] = useUrlState({ status: "", q: "" });
  const [adding, setAdding] = useState(false);
  const [converting, setConverting] = useState<Lead | null>(null);
  // A lead being disqualified waits here until a reason is given.
  const [disq, setDisq] = useState<Lead | null>(null);
  const [reason, setReason] = useState("");
  const users = useQuery({ queryKey: ["users"], queryFn: () => api<User[]>("/users"), enabled: write });
  const leads = useQuery({ queryKey: ["crm", "leads", status, search], queryFn: () => crmApi.leads({ status, q: search }) });
  const setLeadStatus = useMutation({
    mutationFn: ({ lead, s, why }: { lead: Lead; s: Open; why?: string }) =>
      crmApi.updateLead(lead.id, why ? { status: s, notes: [lead.notes, `Disqualified: ${why}`].filter(Boolean).join("\n") } : { status: s }),
    onSuccess: () => { setDisq(null); setReason(""); qc.invalidateQueries({ queryKey: ["crm", "leads"] }); },
  });
  const rows = leads.data ?? [];
  const active = (status ? 1 : 0) + (search ? 1 : 0);
  const newBtn = write ? <Button onClick={() => setAdding(true)}>New lead</Button> : undefined;
  return (
    <div className="space-y-4">
      <PageHeader title="Leads" tabs={SALES_TABS} actions={newBtn} />
      <div>
        <div className="mb-3 max-w-sm">
          <Field label="Search"><input type="search" className={inputCls} value={search} onChange={(e) => setFilter({ q: e.target.value })} placeholder="Name, company or email" /></Field>
        </div>
        <FilterBar activeCount={active} onReset={resetFilter}>
          <Field label="Status">
            <select className={inputCls} value={status} onChange={(e) => setFilter({ status: e.target.value })}>
              <option value="">All</option>
              {[...STATUSES, "converted" as const].map((s) => <option key={s} value={s}>{LEAD_STATUS_LABEL[s]}</option>)}
            </select>
          </Field>
        </FilterBar>
      </div>
      {write && adding && <LeadForm users={users.data ?? []} onClose={() => setAdding(false)} onDone={() => { setAdding(false); qc.invalidateQueries({ queryKey: ["crm", "leads"] }); }} />}
      {write && converting && <ConvertForm lead={converting} onClose={() => setConverting(null)} />}
      <ErrorMsg error={leads.error ?? setLeadStatus.error} />
      {leads.isLoading && <Skeleton lines={4} />}
      {leads.data && rows.length === 0 && (active > 0
        ? <EmptyState message="No leads match these filters." action={<Button variant="secondary" onClick={resetFilter}>Reset filters</Button>} />
        : <EmptyState message="No leads yet." action={write && !adding ? <Button variant="secondary" onClick={() => setAdding(true)}>New lead</Button> : undefined} />)}
      {rows.length > 0 && (
        <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Sales leads</caption>
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th scope="col" className="py-1.5">Name</th><th scope="col">Company</th><th scope="col">Contact</th>
              <th scope="col">Source</th><th scope="col">Owner</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((l) => {
              const mine = setLeadStatus.variables?.lead.id === l.id;
              return (
                <Fragment key={l.id}>
                  <tr className="border-b border-slate-100 align-top">
                    <td className="py-1.5 font-medium">{l.name}</td>
                    <td>{l.company ?? "—"}</td>
                    <td className="break-words">{[l.email, l.phone].filter(Boolean).join(" · ") || "—"}</td>
                    <td>{l.source ?? "—"}</td>
                    <td>{l.owner_name ?? "—"}</td>
                    <td>
                      {write && l.status !== "converted" ? (
                        <div className="flex items-center gap-2">
                          <select aria-label={`Status of ${l.name}`} className={inputCls} value={disq?.id === l.id ? "disqualified" : l.status} disabled={setLeadStatus.isPending}
                            onChange={(e) => {
                              const s = e.target.value as Open;
                              setLeadStatus.reset();
                              if (s === "disqualified") { setDisq(l); setReason(""); } else { setDisq(null); setLeadStatus.mutate({ lead: l, s }); }
                            }}>
                            {STATUSES.map((s) => <option key={s} value={s}>{LEAD_STATUS_LABEL[s]}</option>)}
                          </select>
                          <SaveStatus state={mine ? (setLeadStatus.isPending ? "saving" : setLeadStatus.isError ? "error" : setLeadStatus.isSuccess ? "saved" : "idle") : "idle"} />
                        </div>
                      ) : LEAD_STATUS_LABEL[l.status]}
                    </td>
                    <td className="text-right">
                      {l.converted_organization_id ? (
                        <Link className="text-blue-700 hover:underline" to={clientRoute(l.converted_organization_id)}>View client</Link>
                      ) : write && l.status === "qualified" ? (
                        <Button variant="secondary" onClick={() => setConverting(l)} aria-label={`Convert ${l.name}`}>Convert</Button>
                      ) : null}
                    </td>
                  </tr>
                  {write && disq?.id === l.id && (
                    <tr>
                      <td colSpan={7} className="pb-2">
                        <ConfirmInline
                          prompt={`Disqualify ${l.name}?`}
                          confirmLabel="Disqualify"
                          danger
                          onConfirm={() => setLeadStatus.mutate({ lead: l, s: "disqualified", why: reason.trim() })}
                          onCancel={() => setDisq(null)}
                          reason={{ label: "Reason", value: reason, onChange: setReason, required: true }}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        </div>
      )}
    </div>
  );
}

function LeadForm({ users, onDone, onClose }: { users: User[]; onDone: () => void; onClose: () => void }) {
  const [f, setF] = useState({ name: "", company: "", email: "", phone: "", source: "", owner_id: "", notes: "" });
  const add = useMutation({
    mutationFn: () => crmApi.createLead({
      name: f.name.trim(),
      company: f.company.trim() || null,
      email: f.email.trim() || null,
      phone: f.phone.trim() || null,
      source: f.source.trim() || null,
      owner_id: f.owner_id ? Number(f.owner_id) : null,
      notes: f.notes.trim() || null,
    }),
    onSuccess: onDone,
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = (e: FormEvent) => { e.preventDefault(); add.mutate(); };
  return (
    <Panel title="New lead" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-3">
        <Field label="Name"><input required className={inputCls} value={f.name} onChange={set("name")} /></Field>
        <Field label="Company"><input className={inputCls} value={f.company} onChange={set("company")} /></Field>
        <Field label="Email"><input type="email" className={inputCls} value={f.email} onChange={set("email")} /></Field>
        <Field label="Phone"><input className={inputCls} value={f.phone} onChange={set("phone")} /></Field>
        <Field label="Source"><input className={inputCls} value={f.source} onChange={set("source")} placeholder="Referral, website…" /></Field>
        <Field label="Owner">
          <select className={inputCls} value={f.owner_id} onChange={set("owner_id")}>
            <option value="">Unowned</option>
            {users.filter(isAssignable).map((u) => <option key={u.id} value={u.id}>{u.display_name}</option>)}
          </select>
        </Field>
        <div className="sm:col-span-3"><Field label="Notes"><textarea className={inputCls} rows={2} value={f.notes} onChange={set("notes")} /></Field></div>
        <div className="sm:col-span-3 space-y-2">
          <ErrorMsg error={add.error} />
          <Button type="submit" disabled={add.isPending || !f.name.trim()}>Save lead</Button>
        </div>
      </form>
    </Panel>
  );
}

function ConvertForm({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [name, setName] = useState(`${lead.company || lead.name} – new agreement`);
  const [monthly, setMonthly] = useState("0.00");
  const [badTerm, setBadTerm] = useState("");
  const [term, setTerm] = useState("12");
  const [close, setClose] = useState("");
  const [notes, setNotes] = useState(lead.notes ?? "");
  const [bad, setBad] = useState("");
  const convert = useMutation({
    mutationFn: (json: Parameters<typeof crmApi.convertLead>[1]) => crmApi.convertLead(lead.id, json),
    onSuccess: (o) => {
      qc.invalidateQueries({ queryKey: ["crm"] });
      qc.invalidateQueries({ queryKey: ["organizations"] });
      nav(`/crm/opportunities/${o.id}`);
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const cents = parseMoney(monthly);
    const months = Number(term);
    const badMonthly = cents === null || cents < 0 ? "Enter the monthly amount, for example 1500.00." : "";
    const badMonths = !Number.isInteger(months) || months < 1 || months > 120 ? "Term must be 1 to 120 months." : "";
    setBad(badMonthly);
    setBadTerm(badMonths);
    if (badMonthly || badMonths) return;
    convert.mutate({ name: name.trim() || undefined, monthly_cents: cents as number, term_months: months, expected_close_date: close || null, notes: notes.trim() || null });
  };
  return (
    <Card title={`Convert ${lead.name}`} actions={<Button variant="secondary" onClick={onClose}>Cancel</Button>}>
      <p className="mb-3 text-sm text-slate-600">
        Creates a prospect client{lead.company ? ` “${lead.company}”` : ` “${lead.name}”`}, a contact{lead.email ? ` (${lead.email})` : ""} and an opportunity.
      </p>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-4">
        <div className="sm:col-span-2"><Field label="Opportunity name"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></Field></div>
        <MoneyInput label="Monthly" value={monthly} onChange={setMonthly} error={bad} />
        <Field label="Term (months)" error={badTerm}><input className={inputCls} type="number" min={1} max={120} value={term} onChange={(e) => setTerm(e.target.value)} /></Field>
        <Field label="Expected close"><input className={inputCls} type="date" value={close} onChange={(e) => setClose(e.target.value)} /></Field>
        <div className="sm:col-span-3"><Field label="Notes"><input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field></div>
        <div className="sm:col-span-4 space-y-2">
          <ErrorMsg error={convert.error} />
          <Button type="submit" disabled={convert.isPending}>Convert lead{parseMoney(monthly) ? ` (${money(parseMoney(monthly) ?? 0)}/mo)` : ""}</Button>
        </div>
      </form>
    </Card>
  );
}
