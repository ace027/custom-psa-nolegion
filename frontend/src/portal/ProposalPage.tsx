import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormEvent, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PortalMe, PortalQuoteDetail, api } from "../api";
import Money from "../components/Money";
import PageHeader from "../components/PageHeader";
import { ErrorState, Skeleton } from "../components/States";
import { money, percent } from "../money";
import { Button, ErrorMsg, Field, inputCls } from "../ui";
import DownloadButton from "./DownloadButton";
import { SupportLine } from "./InvoicesPage";
import { ProposalStatus } from "./ProposalsPage";
import { pDate } from "./portalFormat";

const box = "rounded-xl border border-slate-200 bg-surface p-4 text-sm";

export default function ProposalPage({ me }: { me: PortalMe }) {
  const { id } = useParams();
  const q = useQuery({ queryKey: ["portal", "quote", id], queryFn: () => api<PortalQuoteDetail>(`/portal/quotes/${id}`) });
  const p = q.data;
  const back = <Link className="text-blue-700 hover:underline" to="/portal/quotes">← Proposals</Link>;
  if (q.error) return <><PageHeader title="Proposal" breadcrumb={back} /><ErrorState error={q.error} onRetry={() => q.refetch()} /></>;
  if (!p) return <><PageHeader title="Proposal" breadcrumb={back} /><Skeleton lines={5} /></>;
  const signed = p.signed_at !== null;
  return (
    <div className="space-y-4">
      <PageHeader
        title={`Proposal ${p.number}`}
        breadcrumb={back}
        actions={<DownloadButton key={String(signed)} url={`/api/v1/portal/quotes/${p.id}/pdf`} filename={`${p.number}.pdf`} label={signed ? "Download signed PDF" : "Download PDF"} />}
      />
      <section className={`${box} grid gap-3 sm:grid-cols-3`} aria-label="Who this proposal is for">
        <Party label="Prepared for" name={p.client_name} address={p.client_address} />
        <Party label="Prepared by" name={p.seller_name} address={p.seller_address} />
        <div><p className="text-slate-500">Proposal</p><p>{p.number}, version {p.version}</p><p>Prepared {pDate(p.prepared)}</p></div>
      </section>
      <section className={`${box} space-y-1`} aria-label="Price">
        <ProposalStatus status={p.status} />
        <p className="text-3xl font-semibold tabular-nums">{money(p.price_cents)} <span className="text-base font-normal text-slate-500">per month</span></p>
        <p>
          {p.term_months}-month agreement{p.effective_date && <>, starting {pDate(p.effective_date)}</>}.
          {p.valid_until && p.status === "open" && <> Valid until {pDate(p.valid_until)}.</>}
        </p>
        <p>{p.included}</p>
        {p.intro_text && <p className="whitespace-pre-line pt-2 text-slate-600">{p.intro_text}</p>}
      </section>
      <section className={box} aria-labelledby="built-h">
        <h2 id="built-h" className="mb-2 font-semibold">How this price is built</h2>
        <dl className="divide-y divide-slate-100">
          {p.base_lines.map((l) => (
            <div key={l.description} className="flex justify-between gap-3 py-1.5">
              <dt>{l.description} <span className="text-slate-500">{l.quantity} × {money(l.unit_cents)}</span></dt>
              <dd><Money cents={l.amount_cents} /></dd>
            </div>
          ))}
          <div className="flex justify-between gap-3 py-1.5"><dt>Base price</dt><dd><Money cents={p.base_cents} /></dd></div>
          {p.factors.map((f) => (
            <div key={f.label} className="flex justify-between gap-3 py-1.5"><dt>{f.label}: {f.reason}</dt><dd className="tabular-nums">+{percent(f.bp)}</dd></div>
          ))}
          {p.adjustment_cents !== 0 && <div className="flex justify-between gap-3 py-1.5"><dt>Pricing adjustment</dt><dd><Money cents={p.adjustment_cents} /></dd></div>}
          <div className="flex justify-between gap-3 py-1.5 font-semibold"><dt>Monthly total</dt><dd><Money cents={p.price_cents} /></dd></div>
        </dl>
      </section>
      <section className={`${box} space-y-2`} aria-labelledby="found-h">
        <h2 id="found-h" className="font-semibold">What we found on site</h2>
        <p>{p.found}</p>
        <p className="text-slate-600">{p.price_note}</p>
      </section>
      {p.status === "open" && <SignForm p={p} me={me} />}
      {signed && (
        <p role="status" className="rounded-xl bg-green-50 p-4 text-sm text-green-900">
          Signed by {p.signed_by} on {pDate(p.signed_at, me.timezone)}.{p.status === "signed" && " We will be in touch to confirm the start date."}{p.status === "withdrawn" && " We have since withdrawn this proposal, so it will not start an agreement. If we sent a newer one, it needs its own signature."}
        </p>
      )}
      <SupportLine lead={p.status === "expired" ? "This proposal has expired. Want a current one?" : "Questions about this proposal?"} />
    </div>
  );
}

const Party = ({ label, name, address }: { label: string; name: string | null; address: string | null }) => (
  <div><p className="text-slate-500">{label}</p><p className="font-medium">{name}</p>{address && <p className="whitespace-pre-line">{address}</p>}</div>
);

function SignForm({ p, me }: { p: PortalQuoteDetail; me: PortalMe }) {
  const qc = useQueryClient();
  const [name, setName] = useState(me.contact_name);
  const [title, setTitle] = useState(me.title ?? "");
  const [agree, setAgree] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const answer = useMutation({
    mutationFn: ({ path, json }: { path: "sign" | "decline"; json: unknown }) => api<PortalQuoteDetail>(`/portal/quotes/${p.id}/${path}`, { method: "POST", json }),
    onSuccess: (d) => {
      qc.setQueryData(["portal", "quote", String(p.id)], d);
      qc.invalidateQueries({ queryKey: ["portal", "quotes"] });
    },
  });
  const sign = (e: FormEvent) => {
    e.preventDefault();
    answer.mutate({ path: "sign", json: { name, title: title || null, agree, terms_sha256: p.terms_sha256 } });
  };
  if (declining)
    return (
      <section className={`${box} space-y-3`} aria-labelledby="decline-h">
        <h2 id="decline-h" className="font-semibold">Decline proposal {p.number}?</h2>
        <p>This closes the proposal. We can send a new one if you change your mind.</p>
        <Field label="Reason (optional)"><textarea className={inputCls} rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <ErrorMsg error={answer.error} />
        <div className="flex flex-wrap gap-2">
          <Button variant="danger" disabled={answer.isPending} onClick={() => answer.mutate({ path: "decline", json: { note: note || null } })}>Decline proposal</Button>
          <Button variant="secondary" onClick={() => { answer.reset(); setDeclining(false); }}>Go back</Button>
        </div>
      </section>
    );
  return (
    <form className={`${box} space-y-3`} aria-labelledby="sign-h" onSubmit={sign}>
      <h2 id="sign-h" className="font-semibold">Sign this proposal</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Your full name"><input className={inputCls} required minLength={2} maxLength={200} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Job title (optional)"><input className={inputCls} maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      </div>
      <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" required checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>{p.consent_text}</span></label>
      <p className="text-xs text-slate-500">We record your name, email address, IP address, browser and the time with your signature.</p>
      <ErrorMsg error={answer.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={answer.isPending || !agree || name.trim().length < 2}>{answer.isPending ? "Signing…" : "Sign proposal"}</Button>
        <Button type="button" variant="secondary" onClick={() => { answer.reset(); setDeclining(true); }}>Decline</Button>
      </div>
    </form>
  );
}
