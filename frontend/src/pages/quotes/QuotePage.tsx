import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Quote, api, crmApi } from "../../api";
import { can, useMe } from "../../auth";
import { money, parseMoney, percent } from "../../money";
import ConfirmInline from "../../components/ConfirmInline";
import { Button, Card, ErrorMsg, Field, fmt, inputCls } from "../../ui";
import { Badge } from "./QuotesList";

function QuoteOpportunity({ quote }: { quote: Quote }) {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const [pick, setPick] = useState("");
  const opps = useQuery({
    queryKey: ["crm", "opportunities", "org", quote.organization_id],
    queryFn: () => crmApi.opportunities({ organization_id: quote.organization_id }),
  });
  const link = useMutation({
    mutationFn: () => crmApi.linkQuote(Number(pick), quote.id),
    onSuccess: () => { setPick(""); qc.invalidateQueries({ queryKey: ["crm"] }); },
  });
  const all = opps.data ?? [];
  const linked = all.find((o) => o.quote_id === quote.id);
  const candidates = all.filter((o) => o.stage_kind === "open" && !o.quote_id);
  return (
    <div className="text-sm">
      <span className="font-medium text-slate-700">Opportunity: </span>
      {linked ? (
        <Link className="text-blue-700 hover:underline" to={`/crm/opportunities/${linked.id}`}>{linked.name}</Link>
      ) : can(me, "crm:write") && candidates.length > 0 ? (
        <span className="inline-flex flex-wrap items-center gap-2">
          <select aria-label="Link to opportunity" className={inputCls + " max-w-xs"} value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Link to an opportunity…</option>
            {candidates.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
          <Button variant="secondary" disabled={!pick || link.isPending} onClick={() => link.mutate()}>Link</Button>
        </span>
      ) : <span className="text-slate-500">None</span>}
      <ErrorMsg error={link.error} />
    </div>
  );
}

export default function QuotePage() {
  const id = useParams().id as string;
  const { data: me } = useMe();
  const write = can(me, "quote:write");
  const manage = can(me, "quote:manage");
  const nav = useNavigate();
  const qc = useQueryClient();
  const quote = useQuery({ queryKey: ["quote", id], queryFn: () => api<Quote>(`/quotes/${id}`) });
  const [price, setPrice] = useState("");
  const [reason, setReason] = useState("");
  const [priceError, setPriceError] = useState("");
  const [note, setNote] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [email, setEmail] = useState(false);
  const [to, setTo] = useState("");
  const [start, setStart] = useState("");
  const done = (q: Quote) => { qc.setQueryData(["quote", id], q); qc.invalidateQueries({ queryKey: ["quotes"] }); };
  const act = useMutation({
    mutationFn: ({ path, json, method = "POST" }: { path: string; json?: unknown; method?: string }) => api<Quote>(`/quotes/${id}${path}`, { method, json }),
    onSuccess: (q, v) => { done(q); if (v.path === "/revise") nav(`/quotes/${q.id}`); },
  });
  const q = quote.data;
  if (!q) return <ErrorMsg error={quote.error} />;
  const changes = q.snapshot.factors.filter((f) => f.applies && f.bp > 0);
  const nothing = q.snapshot.factors.filter((f) => !(f.applies && f.bp > 0));
  const adjusted = q.final_price_cents !== q.computed_price_cents;
  const editable = ["draft", "needs_approval", "approved"].includes(q.status);
  const adjust = () => {
    const cents = parseMoney(price);
    if (cents === null) {
      act.reset();
      return setPriceError("Enter the price as a dollar amount, like 450.00.");
    }
    setPriceError("");
    act.mutate({ path: "", method: "PATCH", json: { final_price_cents: cents, adjustment_reason: reason.trim() || null } });
  };
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <p><Link className="text-sm text-blue-700 hover:underline" to="/quotes">← Quotes</Link></p>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{q.number}{q.version > 1 ? ` v${q.version}` : ""}: {q.organization_name}</h1>
        <Badge status={q.status} expired={q.is_expired} signed={!!q.signature} />
        {q.kind === "reprice" && <span className="text-sm text-slate-500">reprice from {q.effective_date}</span>}
      </div>
      <Card title="Monthly flat fee" actions={<a className="text-sm text-blue-700 hover:underline" href={`/api/v1/quotes/${q.id}/pdf`}>{q.signature ? "Download signed PDF" : "Download proposal PDF"}</a>}>
        <p className="text-3xl font-semibold tabular-nums" data-testid="price">{money(q.final_price_cents)}</p>
        <p className="text-sm text-slate-600">{q.term_months}-month agreement. Onboarding is included. {q.valid_until && <>Valid until {q.valid_until}.</>}</p>
        {adjusted && <p className="mt-2 rounded bg-amber-50 px-3 py-2 text-sm text-amber-900">Adjusted from the computed {money(q.computed_price_cents)}: {q.adjustment_reason}</p>}
        {q.decision_note && <p className="mt-2 text-sm text-slate-600">Note: {q.decision_note}</p>}
        {q.sent_to && <p className="mt-2 text-sm text-slate-600">Emailed to {q.sent_to}.</p>}
        {q.signature && (
          <p className="mt-2 text-sm text-slate-600">
            Signed in the portal by {q.signature.signer_name}{q.signature.signer_title ? `, ${q.signature.signer_title}` : ""} ({q.signature.signer_email}) on {fmt(q.signature.signed_at)}.
          </p>
        )}
        {can(me, "crm:read") && <div className="mt-2"><QuoteOpportunity quote={q} /></div>}
        {q.resulting_agreement_id && <p className="mt-2 text-sm text-green-800">Agreement created. See <Link className="underline" to="/billing/agreements">Billing &gt; Agreements</Link>.</p>}
      </Card>
      <Card title="How the price is built">
        <table className="w-full text-sm">
          <tbody>
            {q.snapshot.base_lines.map((l) => (
              <tr key={l.description} className="border-b border-slate-100"><td className="py-1">{l.description}</td><td className="text-right text-slate-500">{l.quantity} × {money(l.unit_cents)}</td><td className="w-28 text-right tabular-nums">{money(l.amount_cents)}</td></tr>
            ))}
            <tr><td className="py-1 font-medium" colSpan={2}>Base</td><td className="text-right font-medium tabular-nums">{money(q.base_cents)}</td></tr>
          </tbody>
        </table>
        <ul className="mt-3 space-y-1 text-sm">
          {changes.map((f) => <li key={f.key}><b>+{percent(f.bp)}</b> {f.label}: {f.reason}</li>)}
        </ul>
        {nothing.length > 0 && (
          <details className="mt-2 text-sm text-slate-500">
            <summary className="cursor-pointer">{nothing.length} {nothing.length === 1 ? "check" : "checks"} added nothing</summary>
            <ul className="mt-1 space-y-1">{nothing.map((f) => <li key={f.key}>{f.label}: {f.reason}</li>)}</ul>
          </details>
        )}
        <p className="mt-2 text-sm text-slate-600">Total uplift {percent(q.uplift_bp)} (uplifts add). Computed price {money(q.computed_price_cents)}.</p>
        <p className="mt-1 text-sm"><Link className="text-blue-700 hover:underline" to={`/quotes/surveys/${q.survey_id}`}>View the survey</Link></p>
      </Card>
      {editable && write && (
        <Card title="Adjust the price">
          <div className="grid gap-3 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
            <Field label="New monthly price ($)"><input aria-label="New monthly price" className={inputCls} value={price} aria-invalid={priceError ? true : undefined} onChange={(e) => { setPrice(e.target.value); setPriceError(""); }} placeholder={(q.final_price_cents / 100).toFixed(2)} /></Field>
            <Field label="Reason (required, internal only)"><input className={inputCls} required aria-required="true" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
            <Button variant="secondary" onClick={adjust} disabled={!price || !reason.trim()}>Apply</Button>
          </div>
          {priceError && <p role="alert" className="mt-2 text-sm text-red-700">{priceError}</p>}
          <p className="mt-2 text-xs text-slate-500">A changed price must be approved by an admin before it can be sent. Any edit cancels an earlier approval.</p>
        </Card>
      )}
      <ErrorMsg error={act.error} />
      <Card title="Next step">
        <div className="space-y-3">
          {q.status === "draft" && write && <Button onClick={() => act.mutate({ path: "/submit" })}>{adjusted ? "Submit for approval" : "Approve for sending"}</Button>}
          {q.status === "needs_approval" && (
            <div className="space-y-2">
              <p className="text-sm">Waiting for an admin to approve the changed price.</p>
              {manage && (
                <div className="flex flex-wrap items-end gap-2">
                  <Button onClick={() => act.mutate({ path: "/approve" })}>Approve</Button>
                  <input aria-label="Rejection note" className={inputCls + " max-w-xs"} placeholder="Why not?" value={note} onChange={(e) => setNote(e.target.value)} />
                  <Button variant="secondary" disabled={!note} onClick={() => act.mutate({ path: "/reject", json: { note } })}>Send back</Button>
                </div>
              )}
            </div>
          )}
          {q.status === "approved" && write && (
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} />Email the PDF to the client now</label>
              {email && <Field label="Send to (blank = the client's primary contact)"><input className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} placeholder="name@client.com" /></Field>}
              <Button onClick={() => act.mutate({ path: "/send", json: { send_email: email, to_emails: to.trim() ? to.split(/[,\s]+/).filter(Boolean) : null } })}>{email ? "Send and lock" : "Mark as sent and lock"}</Button>
              <p className="text-xs text-slate-500">Once sent, the quote can't be changed; revise it to issue a new version.</p>
            </div>
          )}
          {q.status === "sent" && (
            <div className="space-y-3">
              <p className="text-sm">{q.signature ? "The client signed. Accept it to create the agreement; nothing bills until you do." : "Sent. Record the client's answer when you have it."}</p>
              {manage && (
                <div className="flex flex-wrap items-end gap-2">
                  {q.kind === "new" && <Field label="Contract starts"><input aria-label="Contract starts" className={inputCls} type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>}
                  <Button onClick={() => act.mutate({ path: "/accept", json: { start_date: start || null } })}>Client accepted</Button>
                  <Button variant="danger" onClick={() => act.mutate({ path: "/decline", json: { note: note || null } })}>Client declined</Button>
                </div>
              )}
            </div>
          )}
          {write && ["sent", "declined", "draft", "needs_approval", "approved"].includes(q.status) && (
            <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
              <Button variant="secondary" onClick={() => act.mutate({ path: "/revise" })}>Revise at today's rates</Button>
              {q.status !== "declined" && !confirmCancel && <Button variant="danger" onClick={() => setConfirmCancel(true)}>Cancel quote</Button>}
              {confirmCancel && <ConfirmInline danger prompt={`Cancel quote ${q.number} for ${q.organization_name}? This cannot be undone.`} confirmLabel="Cancel quote" onConfirm={() => { setConfirmCancel(false); act.mutate({ path: "/cancel", json: {} }); }} onCancel={() => setConfirmCancel(false)} />}
            </div>
          )}
          {["accepted", "cancelled"].includes(q.status) && <p className="text-sm text-slate-500">This quote is closed.</p>}
        </div>
      </Card>
    </div>
  );
}
