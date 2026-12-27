import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Asset, Attachment, CannedResponse, Charge, CustomFieldDef, Csat, LinkRelation, TicketLink, Contact, Note, Organization, Page, Product, Ticket, TimeEntry, api,
} from "../api";
import { can, useMe } from "../auth";
import { useLookups } from "../lookups";
import { money } from "../money";
import { CustomFieldInput } from "../components/CustomFields";
import ConfirmInline from "../components/ConfirmInline";
import PageHeader from "../components/PageHeader";
import { scanBlock, scanPoll } from "../components/scanStatus";
import { Skeleton } from "../components/States";
import { fmtDateTime } from "../format";
import { Button, Card, ErrorMsg, Field, SlaBadge, inputCls } from "../ui";
import HuduArticlesCard from "./HuduArticlesCard";
import TicketDetailsPanel from "./TicketDetailsPanel";
import TicketTimeCard from "./TicketTimeCard";
import TicketRmmRunsCard from "./TicketRmmRunsCard";
import TicketPicker from "./TicketPicker";
import TicketAppointmentsCard from "./TicketAppointmentsCard";
import { clientApiPath, clientRoute } from "../clientScope";

export default function TicketDetail() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const location = useLocation();
  const { data: me } = useMe();
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries();
  const canWrite = can(me, "ticket:write");

  const ticket = useQuery({ queryKey: ["ticket", id], queryFn: () => api<Ticket>(`/tickets/${id}`) });
  const notes = useQuery({ queryKey: ["notes", id], queryFn: () => api<Note[]>(`/tickets/${id}/notes`) });
  const time = useQuery({ queryKey: ["time", id], queryFn: () => api<TimeEntry[]>(`/tickets/${id}/time`) });
  const files = useQuery({ queryKey: ["files", id], queryFn: () => api<Attachment[]>(`/tickets/${id}/attachments`), refetchInterval: (q) => scanPoll(q.state.data) });

  const t = ticket.data;
  const assetId = t?.asset_id ?? null;
  // The ticket only carries the asset id; its source says whether it is an RMM device.
  const asset = useQuery({ queryKey: ["asset", assetId], enabled: assetId != null, queryFn: () => api<Asset>(`/assets/${assetId}`) });
  if (ticket.isLoading) {
    // C4: a placeholder outline of the page (title, main column, sidebar) instead of "Loading…".
    return (
      <div className="space-y-4">
        <Skeleton lines={2} />
        <div aria-hidden="true" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="space-y-2">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-4 animate-pulse rounded bg-slate-100" />)}</div>
          <div className="space-y-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-8 animate-pulse rounded bg-slate-100" />)}</div>
        </div>
      </div>
    );
  }
  if (!t) return <ErrorMsg error={ticket.error ?? "Not found"} />;
  return (
    <div className="space-y-4">
      <button
        type="button"
        aria-label="Back"
        className="text-sm text-blue-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        onClick={() => (location.key !== "default" ? navigate(-1) : navigate("/tickets"))}
      >
        ← Back
      </button>
      <PageHeader
        title={<>#{t.number} {t.subject} <span className="ml-1 align-middle text-base font-normal"><SlaBadge state={t.sla_state} /></span></>}
        subtitle={
          <>
            {t.needs_triage ? "Unmatched sender" : t.organization_name}
            {t.contact_name ? ` · ${t.contact_name}` : t.requester_email ? ` · ${t.requester_email}` : ""}
            {" · "}Opened {fmtDateTime(t.created_at)} via {t.source}
            {t.project_id != null && (
              <>
                {" · "}Project:{" "}
                <Link className="text-blue-700 hover:underline" to={`/projects/${t.project_id}`}>{t.project_name ?? `#${t.project_id}`}</Link>
              </>
            )}
            {t.source === "rmm" && <span className="ml-2 rounded bg-slate-100 px-1.5 text-xs text-slate-700">From RMM alert</span>}
            {t.source === "security" && <span className="ml-2 rounded bg-slate-100 px-1.5 text-xs text-slate-700">From security problem</span>}
            {t.asset_id != null && (
              <>
                {" · "}Device:{" "}
                {t.organization_id ? (
                  <Link className="text-blue-700 hover:underline" to={clientRoute(t.organization_id)}>{t.asset_name}</Link>
                ) : (
                  t.asset_name
                )}
              </>
            )}
          </>
        }
      />
      {t.needs_triage && canWrite && <TriagePanel ticket={t} onDone={refresh} />}
      {/* Phones read top to bottom: work, Details, then the rest. From 1024 px Details is a right sidebar. */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="min-w-0 space-y-4">
          <Card title="Description">
            {t.description
              ? <p className="whitespace-pre-wrap break-words text-sm [overflow-wrap:anywhere]">{t.description}</p>
              : <p className="text-sm text-slate-500">No description</p>}
          </Card>
          <NotesCard ticket={t} notes={notes.data ?? []} canWrite={canWrite} onDone={refresh} />
          <TicketTimeCard ticket={t} entries={time.data ?? []} canWrite={can(me, "time:write")} meId={me?.id ?? 0} isAdmin={me?.role === "admin"} onDone={refresh} />
          {asset.data?.source === "rmm" && <TicketRmmRunsCard ticket={t} />}
        </div>
        <aside aria-label="Ticket details" className="min-w-0 space-y-4 lg:row-span-2">
          <TicketDetailsPanel ticket={t} canWrite={canWrite} onDone={refresh} />
          <CsatLine ticketId={t.id} />
          <CustomFieldsCard key={`${t.id}-${t.type_id ?? 0}-${t.updated_at}`} ticket={t} canWrite={canWrite} onDone={refresh} />
          <HuduArticlesCard ticketId={t.id} isAdmin={can(me, "integration:manage")} />
        </aside>
        <div className="min-w-0 space-y-4">
          {can(me, "schedule:read") && <TicketAppointmentsCard ticket={t} />}
          {can(me, "billing:read") && !t.needs_triage && <ChargesCard ticket={t} canWrite={can(me, "charge:write")} onDone={refresh} />}
          {(files.data?.length ?? 0) > 0 && (
            <Card title="Attachments">
              <ul className="text-sm">
                {files.data!.map((a) => (
                  <li key={a.id}>
                    {scanBlock(a.scan_status) ? <span>{a.filename}</span> : (
                      <a className="text-blue-700 hover:underline" href={`/api/v1/attachments/${a.id}/download`}>
                        {a.filename}
                      </a>
                    )}{" "}
                    <span className="text-slate-500">({Math.ceil(a.size_bytes / 1024)} KB)</span>
                    {scanBlock(a.scan_status) && (
                      <span className={`ml-1 ${a.scan_status === "pending" ? "text-slate-500" : "font-medium text-red-700"}`}>
                        {scanBlock(a.scan_status)}{a.scan_signature && ` (${a.scan_signature})`}
                      </span>
                    )}
                    {a.scan_status === "failed" && can(me, "config:manage") && <ScanAgain attachmentId={a.id} ticketId={id} />}
                    {a.source === "portal" && (
                      <>
                        {" "}<span className="rounded bg-purple-50 px-1.5 py-0.5 text-xs text-purple-700">Portal</span>
                        {a.uploaded_by_name && <span className="ml-1 text-slate-500">{a.uploaded_by_name}</span>}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <LinksCard ticket={t} canWrite={canWrite} onDone={refresh} />
        </div>
      </div>
    </div>
  );
}

function CsatLine({ ticketId }: { ticketId: number }) {
  const q = useQuery({ queryKey: ["csat", ticketId], queryFn: () => api<Csat | null>(`/tickets/${ticketId}/csat`) });
  const c = q.data;
  if (!c) return null;
  return (
    <p className="rounded-lg border border-slate-200 bg-surface px-4 py-2 text-sm">
      <b>Customer satisfaction:</b>{" "}
      {c.rating === null
        ? `survey sent to ${c.sent_to} on ${fmtDateTime(c.requested_at)}, not answered yet`
        : `${c.rating} of 5 on ${fmtDateTime(c.responded_at)}${c.comment ? ` — “${c.comment}”` : ""}`}
    </p>
  );
}

const RELATION_LABEL: Record<LinkRelation, string> = {
  related: "Related to",
  duplicate_of: "Duplicate of",
  has_duplicate: "Has duplicate",
  parent: "Parent",
  child: "Child",
};

function LinksCard({ ticket: t, canWrite, onDone }: { ticket: Ticket; canWrite: boolean; onDone: () => void }) {
  const key = ["links", t.id];
  const qc = useQueryClient();
  const links = useQuery({ queryKey: key, queryFn: () => api<TicketLink[]>(`/tickets/${t.id}/links`) });
  const [f, setF] = useState<{ relation: string; other: Ticket | null }>({ relation: "related", other: null });
  const [dup, setDup] = useState("");
  const done = () => { qc.invalidateQueries({ queryKey: key }); onDone(); };
  const add = useMutation({
    mutationFn: () => api(`/tickets/${t.id}/links`, { method: "POST", json: { relation: f.relation, other_number: f.other?.number } }),
    onSuccess: () => { setF({ ...f, other: null }); done(); },
  });
  const remove = useMutation({ mutationFn: (id: number) => api(`/tickets/${t.id}/links/${id}`, { method: "DELETE" }), onSuccess: done });
  const close = useMutation({
    mutationFn: () => api(`/tickets/${t.id}/close-as-duplicate`, { method: "POST", json: { original_number: Number(dup) } }),
    onSuccess: () => { setDup(""); done(); },
  });
  const items = Array.isArray(links.data) ? links.data : [];
  // Collapsed until the user opens it, except when the ticket already has links.
  const [opened, setOpened] = useState<boolean | null>(null);
  const open = opened ?? items.length > 0;
  if (!canWrite && items.length === 0) return null;
  return (
    <section className="rounded-xl border border-slate-200 bg-surface p-5 shadow-card">
      <h2 className="font-semibold text-slate-900">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`ticket-links-${t.id}`}
          className="flex w-full items-center gap-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          onClick={() => setOpened(!open)}
        >
          <span aria-hidden="true" className="text-slate-500">{open ? "▾" : "▸"}</span>
          Links and duplicates{items.length > 0 ? ` (${items.length})` : ""}
        </button>
      </h2>
      {open && (
        <div id={`ticket-links-${t.id}`} className="mt-3">
          {items.length > 0 && (
            <ul className="divide-y divide-slate-100 text-sm">
              {items.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span>
                    <span className="text-slate-500">{RELATION_LABEL[l.relation]}</span>{" "}
                    <Link className="text-blue-700 hover:underline" to={`/tickets/${l.ticket_id}`}>#{l.number} {l.subject}</Link>{" "}
                    <span className="text-slate-500">({l.status_name})</span>
                  </span>
                  {canWrite && <Button variant="secondary" onClick={() => remove.mutate(l.id)}>Unlink</Button>}
                </li>
              ))}
            </ul>
          )}
          {canWrite && (
            <>
              <form className="mt-2 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (f.other) add.mutate(); }}>
                <Field label="This ticket is">
                  <select className={inputCls} value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value })}>
                    <option value="related">related to</option>
                    <option value="duplicate_of">a duplicate of</option>
                    <option value="has_duplicate">the original of</option>
                    <option value="parent">a child of</option>
                    <option value="child">the parent of</option>
                  </select>
                </Field>
                <div className="text-sm">
                  <span className="mb-1 block font-medium text-slate-700">Ticket</span>
                  <TicketPicker key={items.length} exclude={[t.id, ...items.map((l) => l.ticket_id)]} value={f.other} onChange={(other) => setF((p) => ({ ...p, other }))} />
                </div>
                <Button type="submit" variant="secondary" disabled={add.isPending || !f.other}>Link</Button>
              </form>
              {t.status !== "closed" && (
                <form className="mt-3 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-3" onSubmit={(e) => { e.preventDefault(); close.mutate(); }}>
                  <Field label="Close as duplicate of ticket number"><input className={inputCls} required inputMode="numeric" value={dup} onChange={(e) => setDup(e.target.value)} /></Field>
                  <Button type="submit" variant="secondary" disabled={close.isPending}>Close as duplicate</Button>
                  <span className="pb-2 text-xs text-slate-500">Notes and time stay on this ticket; a pointer note is added to both.</span>
                </form>
              )}
            </>
          )}
          <ErrorMsg error={add.error ?? remove.error ?? close.error} />
        </div>
      )}
    </section>
  );
}

function CustomFieldsCard({ ticket: t, canWrite, onDone }: { ticket: Ticket; canWrite: boolean; onDone: () => void }) {
  const lk = useLookups();
  const [typeId, setTypeId] = useState<string>(t.type_id ? String(t.type_id) : "");
  const [vals, setVals] = useState<Record<string, unknown>>({});
  const defs = useQuery({
    queryKey: ["type-fields", typeId],
    enabled: !!typeId,
    queryFn: () => api<CustomFieldDef[]>(`/ticket-types/${typeId}/fields`),
  });
  const stored = t.custom_values ?? {};
  const current = (id: number) => (String(id) in vals ? vals[String(id)] : stored[String(id)]);
  const save = useMutation({
    mutationFn: () => api(`/tickets/${t.id}`, { method: "PATCH", json: { type_id: typeId ? Number(typeId) : null, custom_values: vals } }),
    onSuccess: () => { setVals({}); onDone(); },
  });
  const types = lk.ticketTypes.filter((x) => !x.archived_at || x.id === t.type_id);
  if (types.length === 0 && !t.type_id) return null;
  return (
    <Card title="Type and custom fields">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
        <Field label="Type">
          <select className={inputCls} disabled={!canWrite} value={typeId} onChange={(e) => { setTypeId(e.target.value); setVals({}); }}>
            <option value="">None</option>
            {types.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </Field>
        {defs.data?.map((d) => (
          <Field key={d.id} label={`${d.name}${d.required ? " *" : ""}`}>
            <CustomFieldInput def={d} disabled={!canWrite} value={current(d.id)} onChange={(x) => setVals({ ...vals, [String(d.id)]: x })} />
          </Field>
        ))}
      </div>
      {canWrite && (
        <div className="mt-2"><Button variant="secondary" disabled={save.isPending} onClick={() => save.mutate()}>Save type and fields</Button></div>
      )}
      <div className="mt-2"><ErrorMsg error={save.error} /></div>
    </Card>
  );
}

function TriagePanel({ ticket: t, onDone }: { ticket: Ticket; onDone: () => void }) {
  const [orgId, setOrgId] = useState("");
  const [contactId, setContactId] = useState("");
  const orgs = useQuery({ queryKey: ["orgs", "", false], queryFn: () => api<Page<Organization>>("/organizations?limit=200&include_archived=false&q=") });
  const contacts = useQuery({
    queryKey: ["contacts", Number(orgId)],
    enabled: !!orgId,
    queryFn: () => api<Contact[]>(`${clientApiPath(Number(orgId), "contacts")}?include_archived=false`),
  });
  const save = useMutation({
    mutationFn: () => api(`/tickets/${t.id}`, { method: "PATCH", json: { organization_id: Number(orgId), contact_id: contactId ? Number(contactId) : null } }),
    onSuccess: onDone,
  });
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-4">
      <h2 className="mb-1 font-semibold">Needs triage</h2>
      <p className="mb-3 text-sm">
        This ticket came from <b>{t.requester_email}</b>, who is not a known contact. Choose the organization it belongs to (this can only be set once).
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Organization">
          <select className={inputCls} value={orgId} onChange={(e) => { setOrgId(e.target.value); setContactId(""); }}>
            <option value="">Select…</option>
            {orgs.data?.items.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </Field>
        <Field label="Contact (optional)">
          <select className={inputCls} value={contactId} onChange={(e) => setContactId(e.target.value)} disabled={!orgId}>
            <option value="">—</option>
            {contacts.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Button disabled={!orgId || save.isPending} onClick={() => save.mutate()}>Assign</Button>
      </div>
      <ErrorMsg error={save.error} />
    </div>
  );
}

/** Replaces {{name}} placeholders; unknown ones are left visible so the tech notices them. */
export function fillCanned(body: string, vars: Record<string, string>): string {
  return body.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => vars[k] ?? m);
}

type AuthorFilter = "all" | Note["author_type"];
const AUTHOR_FILTERS: [AuthorFilter, string][] = [["all", "All"], ["human", "Human"], ["system", "System"], ["ai", "AI"]];
const EMPTY_FILTER: Record<AuthorFilter, string> = { all: "No notes yet.", human: "No human notes", system: "No system notes", ai: "No AI notes" };
const BADGE_BASE = "rounded px-1.5 py-0.5 font-semibold";
const SYSTEM_BADGE = `${BADGE_BASE} bg-note-system-border text-note-system-fg`;
const AI_BADGE = `${BADGE_BASE} bg-note-ai-border text-note-ai-fg`;
const noteTone =(n: Note) =>
  n.author_type === "system" ? "border-note-system-border bg-note-system-bg"
  : n.author_type === "ai" ? "border-note-ai-border bg-note-ai-bg"
  : n.visibility === "internal" ? "border-amber-200 bg-amber-50"
  : "border-slate-200 bg-surface";

export function NotesCard({ ticket: t, notes, canWrite, onDone }: { ticket: Ticket; notes: Note[]; canWrite: boolean; onDone: () => void }) {
  const [body, setBody] = useState("");
  const [visibility, setVisibility] = useState<"internal" | "customer">("internal");
  const [email, setEmail] = useState(false);
  const [filter, setFilter] = useState<AuthorFilter>("all");
  const shown = filter === "all" ? notes : notes.filter((n) => n.author_type === filter);
  const label = filter === "all" ? "" : `${filter === "ai" ? "AI" : filter} `;
  const announcement = shown.length === 0 ? EMPTY_FILTER[filter].replace(/\.$/, "") : `Showing ${shown.length} ${label}${shown.length === 1 ? "note" : "notes"}`;
  const canned = useQuery({ queryKey: ["canned"], enabled: canWrite, queryFn: () => api<CannedResponse[]>("/canned-responses") });
  const insertCanned = (id: string) => {
    const c = canned.data?.find((x) => String(x.id) === id);
    if (!c) return;
    const text = fillCanned(c.body, { contact_name: t.contact_name ?? "there", ticket_number: String(t.number) });
    setBody(body ? `${body}\n${text}` : text);
  };
  const add = useMutation({
    mutationFn: () => api(`/tickets/${t.id}/notes`, { method: "POST", json: { body, visibility, send_email: email && visibility === "customer" } }),
    onSuccess: () => {
      setBody("");
      setEmail(false);
      // A new note is always human; show it instead of a filtered view that hides it.
      setFilter((f) => (f === "system" || f === "ai" ? "all" : f));
      onDone();
    },
  });
  return (
    <Card title="Notes">
      <div role="group" aria-label="Filter notes by author" className="mb-2 flex flex-wrap gap-1">
        {AUTHOR_FILTERS.map(([key, label]) => {
          const count = key === "all" ? notes.length : notes.filter((n) => n.author_type === key).length;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={`rounded-lg border px-2 py-1 text-xs ${filter === key ? "border-blue-600 bg-blue-50 font-semibold text-blue-700" : "border-slate-300 text-slate-600 hover:bg-slate-100"}`}
            >
              {label} ({count})
            </button>
          );
        })}
      </div>
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
      <ul className="space-y-2">
        {shown.map((n) => (
          <li key={n.id} className={`rounded border p-3 text-sm ${noteTone(n)}`}>
            <div className="mb-1 flex flex-wrap justify-between gap-2 text-xs text-slate-500">
              <span>
                <b>{n.author_name ?? n.author_email ?? "system"}</b>
                {n.author_type === "system" && <span className={`ml-1 ${SYSTEM_BADGE}`}>System</span>}
                {n.author_type === "ai" && <span className={`ml-1 ${AI_BADGE}`}>AI</span>}
                {" "}· {n.source === "email" ? "email from customer" : n.visibility === "internal" ? "internal note" : "visible to customer"}
                {n.email_status && n.source !== "email" && ` · email ${n.email_status}`}
              </span>
              <span>{fmtDateTime(n.created_at)}</span>
            </div>
            <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{n.body}</p>
          </li>
        ))}
        {notes.length === 0 && <li className="text-sm text-slate-500">No notes yet.</li>}
        {notes.length > 0 && shown.length === 0 && <li className="text-sm text-slate-500">{EMPTY_FILTER[filter]}</li>}
      </ul>
      {canWrite && (
        <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
          {(canned.data?.length ?? 0) > 0 && (
            <select aria-label="Insert canned response" className={inputCls} value="" onChange={(e) => insertCanned(e.target.value)}>
              <option value="">Insert canned response…</option>
              {canned.data!.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
          <Field label="Add a note"><textarea className={inputCls} rows={3} required value={body} onChange={(e) => setBody(e.target.value)} /></Field>
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <label className="flex items-center gap-1"><input type="radio" checked={visibility === "internal"} onChange={() => setVisibility("internal")} />Internal</label>
            <label className="flex items-center gap-1"><input type="radio" checked={visibility === "customer"} onChange={() => setVisibility("customer")} />Visible to customer</label>
            {visibility === "customer" && (
              <label className="flex items-center gap-1"><input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} />Email it to the customer</label>
            )}
            <Button type="submit" disabled={add.isPending}>Add note</Button>
          </div>
          <ErrorMsg error={add.error} />
        </form>
      )}
    </Card>
  );
}

function ChargesCard({ ticket: t, canWrite, onDone }: { ticket: Ticket; canWrite: boolean; onDone: () => void }) {
  const charges = useQuery({ queryKey: ["charges", t.id], queryFn: () => api<Charge[]>(`/product-charges?ticket_id=${t.id}`) });
  const products = useQuery({ queryKey: ["products", "active"], queryFn: () => api<Product[]>("/products") });
  const [f, setF] = useState({ product_id: "", quantity: "1" });
  const add = useMutation({
    mutationFn: () => api("/product-charges", { method: "POST", json: { organization_id: t.organization_id, ticket_id: t.id, product_id: Number(f.product_id), quantity: f.quantity } }),
    onSuccess: () => { setF({ product_id: "", quantity: "1" }); onDone(); },
  });
  const [confirming, setConfirming] = useState<number | null>(null);
  const voidIt = useMutation({
    mutationFn: (id: number) => api(`/product-charges/${id}/void`, { method: "POST" }),
    onSuccess: () => { setConfirming(null); onDone(); },
  });
  const live = (charges.data ?? []).filter((c) => !c.voided_at);
  return (
    <Card title="Parts and products">
      <ul className="text-sm">
        {live.map((c) => (
          <li key={c.id} className="border-t border-slate-100 py-1">
            <div className="flex items-center justify-between gap-2">
              <span>{Number(c.quantity)} × {c.description} @ {money(c.unit_price_cents)}{c.invoice_line_id ? " · invoiced" : ""}</span>
              {!c.invoice_line_id && canWrite && confirming !== c.id && (
                <Button variant="danger" onClick={() => { voidIt.reset(); setConfirming(c.id); }}>Void</Button>
              )}
            </div>
            {confirming === c.id && (
              <div className="mt-1">
                <ConfirmInline
                  danger
                  prompt={`Void ${Number(c.quantity)} × ${c.description}? This cannot be undone.`}
                  confirmLabel="Void"
                  onConfirm={() => voidIt.mutate(c.id)}
                  onCancel={() => setConfirming(null)}
                />
              </div>
            )}
          </li>
        ))}
        {live.length === 0 && <li className="text-slate-500">None. Products sold on this ticket go on the client's next invoice.</li>}
      </ul>
      <ErrorMsg error={add.error ?? voidIt.error} />
      {canWrite && (
        <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
          <Field label="Product"><select className={inputCls} required value={f.product_id} onChange={(e) => setF({ ...f, product_id: e.target.value })}><option value="">Select…</option>{products.data?.map((p) => <option key={p.id} value={p.id}>{p.name} ({money(p.unit_price_cents)})</option>)}</select></Field>
          <div className="w-20"><Field label="Qty"><input className={inputCls} value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></Field></div>
          <Button type="submit" variant="secondary">Add to ticket</Button>
        </form>
      )}
    </Card>
  );
}

/** For a file the scanner gave up on, for example because it ran out of memory. */
function ScanAgain({ attachmentId, ticketId }: { attachmentId: number; ticketId: number }) {
  const qc = useQueryClient();
  const scan = useMutation({
    mutationFn: () => api(`/attachments/${attachmentId}/rescan`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["files", ticketId] }),
  });
  return (
    <>
      <button type="button" className="ml-2 min-h-11 text-blue-700 hover:underline disabled:opacity-60 sm:min-h-0" disabled={scan.isPending} onClick={() => scan.mutate()}>Scan again</button>
      <ErrorMsg error={scan.error} />
    </>
  );
}
