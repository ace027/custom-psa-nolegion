import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Organization, Page, QUOTE_STATUS_LABEL, Quote, QuoteSettings, QuoteStatus, SURVEY_STATUS_LABEL, Survey, User, api, isAssignable } from "../../api";
import { can, useMe } from "../../auth";
import DataTable, { Column } from "../../components/DataTable";
import Money from "../../components/Money";
import PageHeader from "../../components/PageHeader";
import Panel from "../../components/Panel";
import StatusBadge, { Tone } from "../../components/StatusBadge";
import { Button, Card, ErrorMsg, Field, fmt, inputCls } from "../../ui";
import { clientApiPath } from "../../clientScope";

const TONE: Record<QuoteStatus | Survey["status"], Tone> = {
  draft: "neutral", needs_approval: "warning", approved: "info", sent: "info", accepted: "success", declined: "danger", cancelled: "neutral",
  scheduled: "info", in_progress: "warning", completed: "success",
};
const LABEL: Record<string, string> = { ...QUOTE_STATUS_LABEL, ...SURVEY_STATUS_LABEL };
/** One badge map for quote and survey status; an expired quote gets a second Expired flag. */
export const Badge = ({ status, expired, signed }: { status: QuoteStatus | Survey["status"]; expired?: boolean; signed?: boolean }) => (
  <span className="inline-flex gap-1">
    <StatusBadge tone={TONE[status]}>{LABEL[status]}</StatusBadge>
    {signed && status === "sent" && <StatusBadge tone="success">Signed</StatusBadge>}
    {expired && <StatusBadge tone="danger">Expired</StatusBadge>}
  </span>
);

/** Owner decision 2: every base rate at $0 means quotes would price at nothing. */
export function RateCardWarning() {
  const s = useQuery({ queryKey: ["quote-settings"], queryFn: () => api<QuoteSettings>("/quotes/settings") }).data;
  if (!s || [s.per_user_rate_cents, s.workstation_rate_cents, s.server_rate_cents, s.network_rate_cents, s.other_rate_cents].some((c) => c !== 0)) return null;
  return (
    <p role="alert" className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <Link className="font-medium underline" to="/quotes/rates">Set your rate card before pricing quotes</Link>. Every base rate is $0, so quotes would price at $0.
    </p>
  );
}

export default function QuotesList() {
  const { data: me } = useMe();
  const canWrite = can(me, "quote:write");
  const [scheduling, setScheduling] = useState(false);
  const quotes = useQuery({ queryKey: ["quotes"], queryFn: () => api<Quote[]>("/quotes") });
  const surveys = useQuery({ queryKey: ["surveys"], queryFn: () => api<Survey[]>("/surveys") });
  const needs = quotes.data?.filter((q) => q.status === "needs_approval").length ?? 0;
  const signed = quotes.data?.filter((q) => q.status === "sent" && q.signature) ?? [];
  // a completed survey with no open quote is waiting to be priced
  const openSurveyIds = new Set(quotes.data?.filter((q) => ["draft", "needs_approval", "approved", "sent"].includes(q.status)).map((q) => q.survey_id));
  const toPrice = quotes.data && surveys.data ? surveys.data.filter((s) => s.status === "completed" && !quotes.data.some((q) => q.survey_id === s.id && q.status !== "cancelled" && q.status !== "declined")) : [];
  const link = "text-blue-700 hover:underline";
  const quoteCols: Column<Quote>[] = [
    { key: "number", header: "Quote", cell: (q) => <><Link className={link} to={`/quotes/${q.id}`}>{q.number}{q.version > 1 ? ` v${q.version}` : ""}</Link>{q.kind === "reprice" && <span className="ml-1 text-xs text-slate-500">reprice</span>}</> },
    { key: "client", header: "Client", cell: (q) => q.organization_name },
    { key: "status", header: "Status", cell: (q) => <Badge status={q.status} expired={q.is_expired} signed={!!q.signature} /> },
    { key: "monthly", header: "Monthly", numeric: true, cell: (q) => <Money cents={q.final_price_cents} /> },
    { key: "valid", header: "Valid until", cell: (q) => q.valid_until ?? "—" },
  ];
  const surveyCols: Column<Survey>[] = [
    { key: "client", header: "Client", cell: (s) => s.organization_name },
    { key: "status", header: "Status", cell: (s) => <Badge status={s.status} /> },
    { key: "visit", header: "Visit", cell: (s) => fmt(s.scheduled_for) },
    { key: "open", header: "Action", cell: (s) => <Link className={link} to={`/quotes/surveys/${s.id}`}>{s.status === "completed" ? (openSurveyIds.has(s.id) ? "View" : "Price it") : "Open"}</Link> },
  ];
  return (
    <div className="space-y-4">
      <PageHeader
        title="Quotes"
        actions={<>
          <Link className="rounded-md border border-slate-300 px-3 py-1.5 text-center text-sm font-medium hover:bg-slate-100" to="/quotes/rates">Rate card</Link>
          {canWrite && <Button type="button" onClick={() => setScheduling(true)}>Schedule survey</Button>}
        </>}
      />
      <ErrorMsg error={quotes.error ?? surveys.error} />
      <RateCardWarning />
      {(needs > 0 || toPrice.length > 0 || signed.length > 0) && (
        <div className="space-y-1 rounded bg-amber-50 px-3 py-2 text-sm text-amber-900" aria-label="Needs action">
          {needs > 0 && <p>{needs} quote{needs > 1 ? "s" : ""} waiting for approval.</p>}
          {signed.map((q) => <p key={q.id}>{q.organization_name} signed {q.number}: <Link className="font-medium underline" to={`/quotes/${q.id}`}>Accept it</Link></p>)}
          {toPrice.map((s) => <p key={s.id}>Survey for {s.organization_name} is done: <Link className="font-medium underline" to={`/quotes/surveys/${s.id}`}>Price it</Link></p>)}
        </div>
      )}
      {scheduling && <Panel title="Schedule a site survey" onClose={() => setScheduling(false)}><NewSurvey /></Panel>}
      <Card title="Quotes">
        <DataTable caption="Quotes" columns={quoteCols} rows={quotes.data ?? []} loading={quotes.isLoading} rowKey={(q) => q.id} empty="No quotes yet. Schedule a survey, fill it in on site, then price it." />
      </Card>
      <Card title="Site surveys">
        <DataTable caption="Site surveys" columns={surveyCols} rows={surveys.data ?? []} loading={surveys.isLoading} rowKey={(s) => s.id} empty="No surveys yet." />
      </Card>
    </div>
  );
}

function NewSurvey() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const orgs = useQuery({ queryKey: ["orgs", "", false], queryFn: () => api<Page<Organization>>("/organizations?limit=200&include_archived=false&q=") });
  const users = useQuery({ queryKey: ["users"], queryFn: () => api<User[]>("/users") });
  const [orgId, setOrgId] = useState("");
  const [newName, setNewName] = useState("");
  const [when, setWhen] = useState("");
  const [techId, setTechId] = useState("");
  const create = useMutation({
    mutationFn: async () => {
      let id = Number(orgId);
      if (!orgId) {
        const org = await api<Organization>("/organizations", { method: "POST", json: { name: newName, status: "prospect" } });
        id = org.id;
      }
      return api<Survey>(clientApiPath(id, "surveys"), { method: "POST", json: { scheduled_for: when ? new Date(when).toISOString() : null, tech_id: techId ? Number(techId) : null } });
    },
    onSuccess: (s) => { qc.invalidateQueries({ queryKey: ["surveys"] }); qc.invalidateQueries({ queryKey: ["orgs"] }); nav(`/quotes/surveys/${s.id}`); },
  });
  return (
    <>
      <form className="grid gap-3 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
        <Field label="Existing client">
          <select className={inputCls} value={orgId} onChange={(e) => setOrgId(e.target.value)}>
            <option value="">New prospect…</option>
            {orgs.data?.items.map((o) => <option key={o.id} value={o.id}>{o.name}{o.status === "prospect" ? " (prospect)" : ""}</option>)}
          </select>
        </Field>
        {!orgId && <Field label="Prospect name"><input className={inputCls} required value={newName} onChange={(e) => setNewName(e.target.value)} /></Field>}
        <Field label="Visit date and time"><input className={inputCls} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
        <Field label="Tech">
          <select className={inputCls} value={techId} onChange={(e) => setTechId(e.target.value)}>
            <option value="">Unassigned</option>
            {users.data?.filter(isAssignable).map((u) => <option key={u.id} value={u.id}>{u.display_name}</option>)}
          </select>
        </Field>
        <div className="col-span-full space-y-2"><ErrorMsg error={create.error} /><Button type="submit" disabled={create.isPending}>Schedule survey</Button></div>
      </form>
    </>
  );
}
