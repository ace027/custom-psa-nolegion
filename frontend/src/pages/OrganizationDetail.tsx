import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ReactNode, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CLIENT_STATUS_LABEL, Contact, Organization, Site, api } from "../api";
import { can, useMe } from "../auth";
import ConfirmInline from "../components/ConfirmInline";
import PageHeader from "../components/PageHeader";
import SaveStatus, { SaveState } from "../components/SaveStatus";
import { EmptyState, Skeleton } from "../components/States";
import StatusBadge, { Tone } from "../components/StatusBadge";
import { useToast } from "../components/Toast";
import usePhone from "../components/usePhone";
import useUrlState from "../components/useUrlState";
import { Button, Card, ErrorMsg, Field, inputCls } from "../ui";
import HuduArticlesCard from "./HuduArticlesCard";
import OrgAssetsCard from "./OrgAssetsCard";
import OrgBillingCard from "./OrgBillingCard";
import OrgHoursCard from "./OrgHoursCard";
import OrgInventoryCard from "./OrgInventoryCard";
import OrgOpportunitiesCard from "./OrgOpportunitiesCard";
import OrgProjectsCard from "./OrgProjectsCard";
import NewTicketDialog from "./NewTicketDialog";
import { useClientScope } from "../clientScope";

const STATUS_TONE: Record<Organization["status"], Tone> = { active: "neutral", prospect: "info", inactive: "neutral" };

// The tabs live in ?tab= (App.tsx routes only /organizations/:id), so PageHeader's path-based tabs cannot be used.
function OrgTabs({ tabs, current, onPick }: { tabs: { key: string; label: string }[]; current: string; onPick: (key: string) => void }) {
  const phone = usePhone();
  if (phone)
    return (
      <label className="mb-4 block text-sm">
        <span className="mb-1 block font-medium text-slate-700">Page</span>
        <select className={inputCls} value={current} onChange={(e) => onPick(e.target.value)}>
          {tabs.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </select>
      </label>
    );
  return (
    <nav aria-label="Page sections" className="mb-4 flex items-end gap-1 overflow-x-auto border-b border-slate-200">
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          aria-current={t.key === current ? "page" : undefined}
          onClick={() => onPick(t.key)}
          className={`whitespace-nowrap rounded-t px-3 py-1.5 text-sm ${t.key === current ? "border-b-2 border-blue-600 font-medium" : "text-slate-600 hover:bg-slate-100"}`}
        >
          {t.label}
        </button>
      ))}
    </nav>
  );
}

export default function OrganizationDetail() {
  const { orgId: id, apiPath } = useClientScope();
  const { data: me } = useMe();
  const canWrite = can(me, "org:write");
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries();
  const [u, setU] = useUrlState({ tab: "overview" });
  const [ticketOpen, setTicketOpen] = useState(false);

  const org = useQuery({ queryKey: ["org", id], enabled: id !== null, queryFn: () => api<Organization>(apiPath()) });
  const sites = useQuery({
    queryKey: ["sites", id],
    enabled: id !== null,
    queryFn: () => api<Site[]>(`${apiPath("sites")}?include_archived=true`),
  });
  const contacts = useQuery({
    queryKey: ["contacts", id],
    enabled: id !== null,
    queryFn: () => api<Contact[]>(`${apiPath("contacts")}?include_archived=true`),
  });

  if (org.isLoading) return <Skeleton lines={4} />;
  if (!org.data) return <ErrorMsg error={org.error ?? "Not found"} />;
  const o = org.data;
  const tabs = [
    { key: "overview", label: "Overview" },
    { key: "devices", label: "Devices" },
    ...(can(me, "invoice:read") ? [{ key: "billing", label: "Billing" }] : []),
    ...(can(me, "crm:read") || can(me, "procurement:read") ? [{ key: "sales", label: "Sales" }] : []),
    { key: "settings", label: "Settings" },
  ];
  const tab = tabs.some((t) => t.key === u.tab) ? u.tab : "overview";
  const primary = contacts.data?.find((c) => c.is_primary && !c.archived_at);
  const site = sites.data?.find((s) => !s.archived_at);
  const subtitle = [primary && `${primary.name}${primary.title ? `, ${primary.title}` : ""}`, primary?.phone, site?.name].filter(Boolean).join(" · ");
  return (
    <div className="space-y-4">
      <PageHeader
        breadcrumb={<Link to="/organizations" className="hover:underline">← Clients</Link>}
        title={
          <>
            {o.name}{" "}
            {o.archived_at ? <StatusBadge tone="neutral">Archived</StatusBadge> : <StatusBadge tone={STATUS_TONE[o.status]}>{CLIENT_STATUS_LABEL[o.status]}</StatusBadge>}
          </>
        }
        subtitle={subtitle || undefined}
        actions={can(me, "ticket:write") && <Button onClick={() => setTicketOpen(true)}>New ticket</Button>}
      />
      <NewTicketDialog open={ticketOpen} onClose={() => setTicketOpen(false)} defaultOrganizationId={o.id} />
      <OrgTabs tabs={tabs} current={tab} onPick={(key) => setU({ tab: key }, { replace: false })} />
      {tab === "overview" && (
        <>
          <ContactsCard contacts={contacts.data ?? []} sites={sites.data ?? []} loading={contacts.isLoading} canWrite={canWrite} onDone={refresh} />
          <SitesCard sites={sites.data ?? []} loading={sites.isLoading} canWrite={canWrite} onDone={refresh} />
          {can(me, "ticket:read") && <OrgProjectsCard orgId={o.id} />}
          {can(me, "ticket:read") && <HuduArticlesCard organizationId={o.id} isAdmin={can(me, "integration:manage")} />}
        </>
      )}
      {tab === "devices" && <OrgAssetsCard org={o} />}
      {tab === "billing" && <OrgBillingCard orgName={o.name} />}
      {tab === "sales" && (
        <>
          {can(me, "crm:read") && <OrgOpportunitiesCard orgId={o.id} />}
          {can(me, "procurement:read") && <OrgInventoryCard />}
        </>
      )}
      {tab === "settings" && <OrgForm org={o} canWrite={canWrite} onDone={refresh} />}
    </div>
  );
}

type OrgFields = Pick<Organization, "name" | "status" | "billing_address" | "notes" | "entra_tenant_id">;

function OrgForm({ org, canWrite, onDone }: { org: Organization; canWrite: boolean; onDone: () => void }) {
  const [form, setForm] = useState(org);
  useEffect(() => setForm(org), [org]);
  const { apiPath } = useClientScope();
  const { data: me } = useMe();
  const toast = useToast();
  const canTenant = can(me, "portal:manage");
  const canArchive = can(me, "org:archive");
  const [confirming, setConfirming] = useState(false);
  // only admins may set the tenant id; others must not send it or the API refuses the save
  const body = (o: OrgFields) => ({ name: o.name, status: o.status, billing_address: o.billing_address, notes: o.notes, ...(canTenant ? { entra_tenant_id: o.entra_tenant_id || null } : {}) });
  const save = useMutation({
    mutationFn: () => api(apiPath(), { method: "PATCH", json: body(form) }),
    onSuccess: () => {
      onDone();
      toast({ message: `Changes saved for ${form.name}`, undo: () => api(apiPath(), { method: "PATCH", json: body(org) }).then(onDone, onDone) });
    },
  });
  const archive = useMutation({
    mutationFn: (restore: boolean) => api(apiPath(restore ? "unarchive" : "archive"), { method: "POST" }),
    onSuccess: (_, restore) => {
      setConfirming(false);
      onDone();
      toast({ message: `${org.name} ${restore ? "restored" : "archived"}`, undo: () => api(apiPath(restore ? "archive" : "unarchive"), { method: "POST" }).then(onDone, onDone) });
    },
  });
  const state: SaveState = save.isPending ? "saving" : save.isError ? "error" : save.isSuccess ? "saved" : "idle";
  return (
    <>
      <Card title="Details" actions={<SaveStatus state={state} error={save.error} />}>
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <Field label="Name">
            <input className={inputCls} disabled={!canWrite} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Status">
            <select className={inputCls} disabled={!canWrite} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Organization["status"] })}>
              {(Object.keys(CLIENT_STATUS_LABEL) as Organization["status"][]).map((s) => <option key={s} value={s}>{CLIENT_STATUS_LABEL[s]}</option>)}
            </select>
          </Field>
          <Field label="Billing address">
            <textarea className={inputCls} disabled={!canWrite} value={form.billing_address ?? ""} onChange={(e) => setForm({ ...form, billing_address: e.target.value })} />
          </Field>
          <Field label="Notes">
            <textarea className={inputCls} disabled={!canWrite} value={form.notes ?? ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Field>
          <div>
            <Field label="Client Entra tenant ID">
              <input className={inputCls} disabled={!canWrite || !canTenant} readOnly={!canTenant} value={form.entra_tenant_id ?? ""} onChange={(e) => setForm({ ...form, entra_tenant_id: e.target.value })} aria-describedby="entra-tenant-help" />
            </Field>
            <p id="entra-tenant-help" className="mt-1 text-xs text-slate-500">From the client's Entra admin centre, enables portal Microsoft sign-in{!canTenant && ". Only an admin can change it."}</p>
          </div>
          {canWrite && (
            <div className="col-span-full">
              <Button type="submit" disabled={save.isPending}>Save</Button>
            </div>
          )}
        </form>
      </Card>
      <OrgHoursCard orgName={org.name} />
      {canArchive && (
        <Card title={org.archived_at ? "Restore client" : "Archive client"}>
          <ErrorMsg error={archive.error} />
          {org.archived_at ? (
            <Button variant="secondary" disabled={archive.isPending} onClick={() => archive.mutate(true)}>Restore</Button>
          ) : confirming ? (
            <ConfirmInline
              danger
              prompt={`Archive ${org.name}? It disappears from lists and pickers. Tickets and invoices are kept.`}
              confirmLabel="Archive"
              onConfirm={() => archive.mutate(false)}
              onCancel={() => setConfirming(false)}
            />
          ) : (
            <Button variant="danger" onClick={() => setConfirming(true)}>Archive client</Button>
          )}
        </Card>
      )}
    </>
  );
}

const ArchivedBadge = () => <StatusBadge tone="neutral">Archived</StatusBadge>;

type Flip = "archive" | "unarchive";

function SitesCard({ sites, loading, canWrite, onDone }: { sites: Site[]; loading: boolean; canWrite: boolean; onDone: () => void }) {
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const { apiPath } = useClientScope();
  const toast = useToast();
  const add = useMutation({
    mutationFn: () => api(apiPath("sites"), { method: "POST", json: { name, city: city || null } }),
    onSuccess: () => {
      setName("");
      setCity("");
      onDone();
    },
  });
  const flip = (s: Site, to: Flip) => api(`/sites/${s.id}/${to}`, { method: "POST" });
  const toggle = useMutation({
    mutationFn: (s: Site) => flip(s, s.archived_at ? "unarchive" : "archive"),
    onSuccess: (_, s) => {
      onDone();
      toast({ message: `${s.name} ${s.archived_at ? "restored" : "archived"}`, undo: () => flip(s, s.archived_at ? "archive" : "unarchive").then(onDone, onDone) });
    },
  });
  return (
    <Card title="Sites">
      {loading && <Skeleton />}
      {!loading && sites.length === 0 && <EmptyState message="No sites yet." />}
      <ul className="divide-y divide-slate-100 text-sm">
        {sites.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-2 py-1.5">
            <span className={s.archived_at ? "text-slate-500" : ""}>
              {s.name}
              {s.city ? ` — ${s.city}` : ""} {s.archived_at && <ArchivedBadge />}
            </span>
            {canWrite && (
              <Button variant="secondary" onClick={() => toggle.mutate(s)}>
                {s.archived_at ? "Restore" : "Archive"}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <ErrorMsg error={add.error ?? toggle.error} />
      {canWrite && (
        <form
          className="mt-3 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <Field label="Site name">
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required />
          </Field>
          <Field label="City">
            <input className={inputCls} value={city} onChange={(e) => setCity(e.target.value)} />
          </Field>
          <Button type="submit">Add site</Button>
        </form>
      )}
    </Card>
  );
}

type PortalPatch = Partial<Pick<Contact, "portal_access" | "portal_org_tickets" | "portal_assets" | "portal_quotes" | "portal_security">> & { unlink_entra?: boolean };

function ContactsCard({ contacts, sites, loading, canWrite, onDone }: { contacts: Contact[]; sites: Site[]; loading: boolean; canWrite: boolean; onDone: () => void }) {
  const blank = { name: "", email: "", phone: "", title: "", site_id: "", is_primary: false, is_billing_contact: false };
  const [form, setForm] = useState(blank);
  const { apiPath } = useClientScope();
  const toast = useToast();
  const add = useMutation({
    mutationFn: () =>
      api(apiPath("contacts"), {
        method: "POST",
        json: {
          name: form.name,
          email: form.email || null,
          phone: form.phone || null,
          title: form.title || null,
          site_id: form.site_id ? Number(form.site_id) : null,
          is_primary: form.is_primary,
          is_billing_contact: form.is_billing_contact,
        },
      }),
    onSuccess: () => {
      setForm(blank);
      onDone();
    },
  });
  const flip = (c: Contact, to: Flip) => api(`/contacts/${c.id}/${to}`, { method: "POST" });
  const toggle = useMutation({
    mutationFn: (c: Contact) => flip(c, c.archived_at ? "unarchive" : "archive"),
    onSuccess: (_, c) => {
      onDone();
      toast({ message: `${c.name} ${c.archived_at ? "restored" : "archived"}`, undo: () => flip(c, c.archived_at ? "archive" : "unarchive").then(onDone, onDone) });
    },
  });
  const patch = (c: Contact, json: PortalPatch) => api(`/contacts/${c.id}`, { method: "PATCH", json });
  const portal = useMutation({
    mutationFn: ({ c, patch: p }: { c: Contact; patch: PortalPatch; message: string }) => patch(c, p),
    onSuccess: (_, { c, patch: p, message }) => {
      onDone();
      // A Microsoft unlink cannot be undone from here, so it gets a notice without Undo.
      const back: PortalPatch = {};
      for (const k of ["portal_access", "portal_org_tickets", "portal_assets", "portal_quotes", "portal_security"] as const) if (k in p) back[k] = c[k];
      toast({ message, undo: p.unlink_entra ? undefined : () => patch(c, back).then(onDone, onDone) });
    },
  });
  const [unlinking, setUnlinking] = useState<Contact | null>(null);
  const { data: me } = useMe();
  const isAdmin = can(me, "portal:manage");
  const makePrimary = useMutation({
    mutationFn: (c: Contact) => patch(c, { is_primary: true } as PortalPatch),
    onSuccess: (_, c) => {
      onDone();
      toast({ message: `${c.name} is now the primary contact` });
    },
  });
  const setPortal = (c: Contact, p: PortalPatch, message: string) => portal.mutate({ c, patch: p, message });
  const roles = (c: Contact): ReactNode => (
    <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
      {c.archived_at && <ArchivedBadge />}
      {c.is_primary && <StatusBadge tone="info">Primary</StatusBadge>}
      {c.is_billing_contact && <StatusBadge tone="success">Billing</StatusBadge>}
      {c.entra_linked && <StatusBadge tone="info">Microsoft linked</StatusBadge>}
      {c.portal_access && <StatusBadge tone="neutral">Portal{c.portal_org_tickets ? " (all company tickets)" : ""}{c.portal_assets ? " (devices)" : ""}{c.portal_quotes ? " (signs quotes)" : ""}{c.portal_security ? " (security)" : ""}</StatusBadge>}
    </span>
  );
  const menu = (c: Contact) => {
    const items: [string, () => void][] = [];
    if (!c.is_primary && !c.archived_at) items.push(["Make primary", () => makePrimary.mutate(c)]);
    if (!c.archived_at && c.email && !c.portal_access && isAdmin) items.push(["Give portal access", () => setPortal(c, { portal_access: true }, `Portal access given to ${c.name}`)]);
    if (c.portal_access) items.push(["Remove portal access", () => setPortal(c, { portal_access: false, portal_org_tickets: false, portal_assets: false, portal_quotes: false, portal_security: false }, `Portal access removed for ${c.name}`)]);
    if (c.portal_access && isAdmin) items.push([c.portal_org_tickets ? "Own tickets only" : "See all company tickets", () => setPortal(c, { portal_org_tickets: !c.portal_org_tickets }, `Ticket visibility changed for ${c.name}`)]);
    if (c.portal_access && isAdmin) items.push([c.portal_assets ? "Hide devices" : "Show devices", () => setPortal(c, { portal_assets: !c.portal_assets }, `Device visibility changed for ${c.name}`)]);
    if (c.portal_access && isAdmin) items.push([c.portal_quotes ? "Stop signing quotes" : "Allow signing quotes", () => setPortal(c, { portal_quotes: !c.portal_quotes }, `Quote signing changed for ${c.name}`)]);
    if (c.portal_access && isAdmin) items.push([c.portal_security ? "Hide security summary" : "Show security summary", () => setPortal(c, { portal_security: !c.portal_security }, `Security visibility changed for ${c.name}`)]);
    if (c.entra_linked) items.push(["Unlink Microsoft", () => setUnlinking(c)]);
    items.push([c.archived_at ? "Restore" : "Archive", () => toggle.mutate(c)]);
    return (
      <details className="relative shrink-0">
        <summary aria-label={`Actions for ${c.name}`} className="flex h-9 min-w-11 cursor-pointer list-none items-center justify-center rounded-lg border border-slate-300 bg-surface text-lg leading-none sm:h-8 sm:min-w-8">
          ⋯
        </summary>
        <div className="absolute right-0 z-20 mt-1 flex w-56 flex-col rounded-lg border border-slate-200 bg-surface p-1 shadow-lg">
          {items.map(([label, run]) => (
            <button
              key={label}
              type="button"
              className="min-h-11 rounded px-3 text-left text-sm hover:bg-slate-100 sm:min-h-8"
              onClick={(e) => {
                e.currentTarget.closest("details")?.removeAttribute("open");
                run();
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </details>
    );
  };
  return (
    <Card title="Contacts">
      {loading && <Skeleton />}
      {!loading && contacts.length === 0 && <EmptyState message="No contacts yet." />}
      <ul className="divide-y divide-slate-100 text-sm">
        {contacts.map((c) => (
          <li key={c.id} className="py-2">
            <div className="flex items-start justify-between gap-2">
            <div className={`min-w-0 break-words ${c.archived_at ? "text-slate-500" : ""}`}>
              <p>
                <span className="font-medium">{c.name}</span>
                {c.title ? `, ${c.title}` : ""}
                {roles(c)}
              </p>
              {(c.email || c.phone) && <p className="text-slate-600">{[c.email, c.phone].filter(Boolean).join(" · ")}</p>}
            </div>
            {canWrite && menu(c)}
            </div>
            {unlinking?.id === c.id && (
              <div className="mt-2">
                <ConfirmInline
                  danger
                  prompt={`Unlink Microsoft from ${c.name}? They can no longer sign in to the portal with Microsoft, and this cannot be undone here.`}
                  confirmLabel="Confirm unlink"
                  onConfirm={() => { setUnlinking(null); setPortal(c, { unlink_entra: true }, `Microsoft unlinked from ${c.name}`); }}
                  onCancel={() => setUnlinking(null)}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
      <ErrorMsg error={add.error ?? toggle.error ?? makePrimary.error ?? portal.error} />
      {canWrite && (
        <form
          className="mt-3 grid gap-2 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <Field label="Name"><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
          <Field label="Email"><input className={inputCls} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Phone"><input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label="Title"><input className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
          <Field label="Site">
            <select className={inputCls} value={form.site_id} onChange={(e) => setForm({ ...form, site_id: e.target.value })}>
              <option value="">—</option>
              {sites.filter((s) => !s.archived_at).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <div className="flex items-end gap-4 text-sm">
            <label className="flex items-center gap-1"><input type="checkbox" checked={form.is_primary} onChange={(e) => setForm({ ...form, is_primary: e.target.checked })} />Primary</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={form.is_billing_contact} onChange={(e) => setForm({ ...form, is_billing_contact: e.target.checked })} />Billing</label>
          </div>
          <div className="col-span-full"><Button type="submit">Add contact</Button></div>
        </form>
      )}
    </Card>
  );
}
