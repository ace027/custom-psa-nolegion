import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { OPP_KIND_LABEL, Opportunity, OpportunityInput, Quote, User, api, isAssignable, crmApi } from "../../api";
import { can, useMe } from "../../auth";
import MoneyInput from "../../components/MoneyInput";
import PageHeader from "../../components/PageHeader";
import SaveStatus from "../../components/SaveStatus";
import StatusBadge from "../../components/StatusBadge";
import { money, parseMoney, percent } from "../../money";
import { Button, Card, ErrorMsg, Field, fmt, inputCls } from "../../ui";
import { clientRoute } from "../../clientScope";
import { MoveButton, useStageMove } from "./Pipeline";

export default function OpportunityPage() {
  const id = useParams().id as string;
  const { data: me } = useMe();
  const write = can(me, "crm:write");
  const qc = useQueryClient();
  const opp = useQuery({ queryKey: ["crm", "opportunity", id], queryFn: () => crmApi.opportunity(id) });
  const stages = useQuery({ queryKey: ["crm", "stages"], queryFn: crmApi.stages });
  const o = opp.data;
  const done = (x: Opportunity) => {
    qc.setQueryData(["crm", "opportunity", id], x);
    qc.invalidateQueries({ queryKey: ["crm"], predicate: (q) => q.queryKey[1] !== "opportunity" });
  };
  if (!o) return <ErrorMsg error={opp.error} />;
  return <Detail o={o} write={write} stages={[...(stages.data ?? [])].sort((a, b) => a.position - b.position)} onSaved={done} />;
}

function Detail({ o, write, stages, onSaved }: { o: Opportunity; write: boolean; stages: Parameters<typeof MoveButton>[0]["stages"]; onSaved: (o: Opportunity) => void }) {
  const mv = useStageMove(o);
  const closed = o.stage_kind !== "open";
  const tone = o.stage_kind === "won" ? "success" : o.stage_kind === "lost" ? "danger" : "info";
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader
        breadcrumb={<Link className="text-blue-700 hover:underline" to="/crm/pipeline">← Pipeline</Link>}
        title={o.name}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusBadge tone={tone}>{o.stage_name} · {percent(o.probability_bp)}</StatusBadge>
            <StatusBadge tone="neutral">{OPP_KIND_LABEL[o.kind]}</StatusBadge>
          </span>
        }
        actions={write ? <MoveButton o={o} stages={stages} mv={mv} /> : undefined}
      />
      {write && mv.panel}
      <Card title="Details">
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          <dt className="text-slate-500">Client</dt><dd><Link className="text-blue-700 hover:underline" to={clientRoute(o.organization_id)}>{o.organization_name}</Link></dd>
          <dt className="text-slate-500">Quote</dt><dd>{o.quote_id ? <Link className="text-blue-700 hover:underline" to={`/quotes/${o.quote_id}`}>{o.quote_number}</Link> : "None linked"}</dd>
          <dt className="text-slate-500">Agreement</dt><dd>{o.agreement_id ? <Link className="text-blue-700 hover:underline" to="/billing/agreements">{o.agreement_name}</Link> : "None yet"}</dd>
          {o.closed_at && <><dt className="text-slate-500">Closed</dt><dd>{fmt(o.closed_at)}</dd></>}
          {o.lost_reason && <><dt className="text-slate-500">Lost because</dt><dd>{o.lost_reason}</dd></>}
        </dl>
      </Card>
      <EditCard o={o} write={write} closed={closed} onSaved={onSaved} />
      {write && !closed && <QuoteLinkCard o={o} onLinked={onSaved} />}
    </div>
  );
}

type Snap = { name: string; monthly: string; term: string; close: string; owner: string; notes: string };
const SAVE_DELAY_MS = 700;

// Turns the form into a PATCH body, or says what is wrong. A withheld monthly amount is never sent.
function check(f: Snap, withheld: boolean): { monthly?: string; term?: string; name?: string; json?: OpportunityInput } {
  const cents = parseMoney(f.monthly);
  const months = Number(f.term);
  if (!f.name.trim()) return { name: "Enter a name." };
  if (!withheld && (cents === null || cents < 0)) return { monthly: "Enter the monthly amount, for example 1500.00." };
  if (!Number.isInteger(months) || months < 1 || months > 120) return { term: "Term must be 1 to 120 months." };
  return {
    json: {
      name: f.name.trim(), ...(withheld ? {} : { monthly_cents: cents as number }), term_months: months,
      expected_close_date: f.close || null, owner_id: f.owner ? Number(f.owner) : null, notes: f.notes.trim() || null,
    },
  };
}

function EditCard({ o, write, closed, onSaved }: { o: Opportunity; write: boolean; closed: boolean; onSaved: (o: Opportunity) => void }) {
  const users = useQuery({ queryKey: ["users"], queryFn: () => api<User[]>("/users"), enabled: write });
  const withheld = o.monthly_cents === null;
  const init = (): Snap => ({
    name: o.name, monthly: withheld ? "" : (o.monthly_cents! / 100).toFixed(2), term: String(o.term_months),
    close: o.expected_close_date ?? "", owner: o.owner_id ? String(o.owner_id) : "", notes: o.notes ?? "",
  });
  // base is what the server holds; f is what is on screen. A server update only replaces the form when nothing is unsaved.
  const [base, setBase] = useState(init);
  const [f, setF] = useState(init);
  const [undo, setUndo] = useState<Snap | null>(null);
  useEffect(() => {
    const next = init();
    setF((cur) => (JSON.stringify(cur) === JSON.stringify(base) ? next : cur));
    setBase(next);
  }, [o.id, o.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useMutation({
    mutationFn: ({ json }: { json: OpportunityInput; before: Snap | null }) => crmApi.updateOpportunity(o.id, json),
    onSuccess: (x, { before }) => { setUndo(before); onSaved(x); },
  });
  const readOnly = !write || closed;
  const errs = check(f, withheld);
  const dirty = JSON.stringify(f) !== JSON.stringify(base);
  useEffect(() => {
    if (readOnly || JSON.stringify(f) === JSON.stringify(base)) return;
    const c = check(f, withheld);
    if (!c.json) return;
    const t = setTimeout(() => save.mutate({ json: c.json!, before: base }), SAVE_DELAY_MS);
    return () => clearTimeout(t);
  }, [f]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: keyof Snap) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const undoSave = () => {
    const c = undo && check(undo, withheld);
    if (c?.json) save.mutate({ json: c.json, before: null });
  };
  const state = save.isPending ? "saving" : save.isError ? "error" : !dirty && save.isSuccess ? "saved" : "idle";
  return (
    <Card title="Deal" actions={!readOnly && (
      <span className="flex items-center gap-2">
        <SaveStatus state={state} error={save.error} />
        {state === "saved" && undo && <Button variant="secondary" onClick={undoSave}>Undo</Button>}
      </span>
    )}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" error={dirty ? errs.name : undefined}><input className={inputCls} value={f.name} onChange={set("name")} disabled={readOnly} required /></Field>
        <Field label="Owner">
          <select className={inputCls} value={f.owner} onChange={set("owner")} disabled={readOnly}>
            <option value="">{o.owner_name && !f.owner ? o.owner_name : "Unowned"}</option>
            {(users.data ?? []).filter(isAssignable).map((u) => <option key={u.id} value={u.id}>{u.display_name}</option>)}
          </select>
        </Field>
        {withheld ? (
          <Field label="Monthly" hint="Withheld: you do not have access to this renewal's amount."><input className={`${inputCls} text-right`} value={"—"} readOnly /></Field>
        ) : readOnly ? (
          <Field label="Monthly"><input className={`${inputCls} text-right tabular-nums`} value={f.monthly} readOnly /></Field>
        ) : (
          <MoneyInput label="Monthly" value={f.monthly} onChange={(v) => setF({ ...f, monthly: v })} error={dirty ? errs.monthly : undefined} />
        )}
        <Field label="Term (months)" error={dirty ? errs.term : undefined}><input className={inputCls} type="number" min={1} max={120} value={f.term} onChange={set("term")} disabled={readOnly} /></Field>
        <Field label="Expected close"><input className={inputCls} type="date" value={f.close} onChange={set("close")} disabled={readOnly} /></Field>
        <p className="self-end text-sm text-slate-600">Contract value {withheld ? "—" : money((parseMoney(f.monthly) ?? 0) * (Number(f.term) || 0))}</p>
        <div className="sm:col-span-2"><Field label="Notes"><textarea className={inputCls} rows={3} value={f.notes} onChange={set("notes")} disabled={readOnly} /></Field></div>
        {write && closed && <p className="text-xs text-slate-500 sm:col-span-2">This opportunity is closed. Move it back to an open stage to edit it.</p>}
      </div>
    </Card>
  );
}

function QuoteLinkCard({ o, onLinked }: { o: Opportunity; onLinked: (o: Opportunity) => void }) {
  const [quoteId, setQuoteId] = useState("");
  const quotes = useQuery({ queryKey: ["quotes"], queryFn: () => api<Quote[]>("/quotes") });
  const link = useMutation({ mutationFn: () => crmApi.linkQuote(o.id, Number(quoteId)), onSuccess: (x) => { setQuoteId(""); onLinked(x); } });
  const mine = (quotes.data ?? []).filter((q) => q.organization_id === o.organization_id && q.id !== o.quote_id && !["declined", "cancelled"].includes(q.status));
  return (
    <Card title={o.quote_id ? "Change linked quote" : "Link a quote"}>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Quote for this client">
          <select className={inputCls + " min-w-48"} value={quoteId} onChange={(e) => setQuoteId(e.target.value)}>
            <option value="">{mine.length === 0 ? "No quotes for this client" : "Choose a quote…"}</option>
            {mine.map((q) => <option key={q.id} value={q.id}>{q.number} ({q.status})</option>)}
          </select>
        </Field>
        <Button disabled={!quoteId || link.isPending} onClick={() => link.mutate()}>Link quote</Button>
      </div>
      <p className="mt-2 text-xs text-slate-500">When the client accepts the linked quote, this opportunity is won and the agreement is attached.</p>
      <ErrorMsg error={link.error} />
    </Card>
  );
}
