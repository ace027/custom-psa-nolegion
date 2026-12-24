import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ClientMap, Integration, Organization, Page, SyncRun, api, setRmmWebhookSecret } from "../api";
import ErrorBoundary from "../components/ErrorBoundary";
import PageHeader from "../components/PageHeader";
import Panel from "../components/Panel";
import StatusBadge from "../components/StatusBadge";
import { Button, Card, ErrorMsg, Field, fmt, inputCls } from "../ui";
import RmmAlertsCard from "./RmmAlertsCard";

const SYSTEMS = [["rmm", "Custom RMM"], ["hudu", "Hudu"]] as const;
const CRED_FIELDS = {
  rmm: [["tenant_id", "Tenant ID"], ["client_id", "Client ID"], ["client_secret", "Client secret"]],
  hudu: [["api_key", "API key"]],
} as const;
const HUDU_CONFIG =JSON.stringify(
  { layouts: { Switches: "network", Firewalls: "network" }, warranty_end_field: "Warranty Expiration" },
  null,
  2,
);

export default function Integrations() {
  return <ErrorBoundary><IntegrationsPage /></ErrorBoundary>;
}

function IntegrationsPage() {
  const list = useQuery({ queryKey: ["integrations"], queryFn: () => api<Integration[]>("/integrations") });
  return (
    <div className="space-y-4">
      <PageHeader
        title="Integrations"
        subtitle="The PSA only reads from Hudu, so use a read-only account there. It pushes clients and sites to your RMM, so the RMM credentials need write access. Credentials are stored encrypted and are never shown again after you save them."
      />
      <ErrorMsg error={list.error} />
      {list.data && SYSTEMS.map(([kind, label]) => {
        const found = list.data.filter((i) => i.kind === kind);
        // One card per connection; a system with none gets one "Not connected" card.
        return found.length > 0
          ? found.map((i) => <SystemCard key={i.id} kind={kind} label={label} integration={i} onSaved={() => list.refetch()} />)
          : <SystemCard key={kind} kind={kind} label={label} />;
      })}
    </div>
  );
}

function SystemCard({ kind, label, integration: i, onSaved }: { kind: Integration["kind"]; label: string; integration?: Integration; onSaved?: () => void }) {
  const [open, setOpen] = useState(false);
  const badge = !i ? <StatusBadge tone="neutral">Not connected</StatusBadge>
    : !i.enabled ? <StatusBadge tone="neutral">Turned off</StatusBadge>
    : i.status === "error" ? <StatusBadge tone="danger">Error</StatusBadge>
    : <StatusBadge tone="success">Connected</StatusBadge>;
  return (
    <div className="space-y-4">
      <Card
        title={i && i.name !== label ? `${label}: ${i.name}` : label}
        actions={<div className="flex items-center gap-2">{badge}<Button variant={i ? "secondary" : "primary"} onClick={() => setOpen(!open)} aria-expanded={open}>{i ? "Manage" : "Connect"}</Button></div>}
      >
        <p className="text-sm text-slate-600">{kind === "rmm" ? "Connection to your own RMM." : "Documentation and related articles."}</p>
        {i?.rmm_push && <RmmPushStatus integration={i} push={i.rmm_push} onDone={onSaved} />}
        {i?.last_error && <p role="alert" className="mt-2 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{i.last_error}</p>}
      </Card>
      {open && (
        <Panel title={i ? `Manage ${label}` : `Connect ${label}`} onClose={() => setOpen(false)}>
          {i ? <IntegrationCard integration={i} /> : <ConnectForm kind={kind} onDone={() => setOpen(false)} />}
        </Panel>
      )}
      {open && i && kind === "rmm" && <RmmWebhookCard integration={i} onSaved={onSaved ?? (() => {})} />}
      {open && i && kind === "rmm" && <RmmAlertsCard integration={i} onSaved={onSaved ?? (() => {})} />}
    </div>
  );
}

function RmmWebhookCard({ integration: i, onSaved }: { integration: Integration; onSaved: () => void }) {
  const [secret, setSecret] = useState("");
  const url = `${window.location.origin}${i.webhook_path ?? ""}`;
  const [copied, setCopied] = useState<"ok" | "failed" | null>(null);
  const copy = () => {
    const write = navigator.clipboard?.writeText(url);
    if (!write) return setCopied("failed");
    write.then(() => setCopied("ok"), () => setCopied("failed"));
  };
  const save = useMutation({
    mutationFn: () => setRmmWebhookSecret(i.id, secret),
    onSuccess: () => { setSecret(""); onSaved(); },
  });
  return (
    <Card title="Webhook">
      <div className="space-y-3 text-sm">
        <div>
          <p className="text-slate-600">Receiver URL</p>
          <div className="flex items-center gap-2">
            <code className="break-all rounded bg-slate-100 px-2 py-1">{url}</code>
            <Button type="button" variant="secondary" aria-label="Copy receiver URL" onClick={copy}>Copy</Button>
          </div>
          <p role="status" className={copied === "failed" ? "text-red-700" : "text-green-700"}>
            {copied === "ok" ? "Copied" : copied === "failed" ? "Could not copy. Select the URL and copy it by hand." : ""}
          </p>
        </div>
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div className="flex-1">
            <Field label="Webhook secret">
              <input className={inputCls} type="password" autoComplete="off" required placeholder="whsec_..." value={secret} onChange={(e) => setSecret(e.target.value)} />
            </Field>
          </div>
          <Button type="submit" disabled={save.isPending}>Save</Button>
        </form>
        <p className="text-slate-600">Secret: {i.webhook_secret_set ? "Set" : "Not set"}</p>
        <ErrorMsg error={save.error} />
      </div>
    </Card>
  );
}

function RmmPushStatus({ integration: i, push, onDone }: { integration: Integration; push: NonNullable<Integration["rmm_push"]>; onDone?: () => void }) {
  const retry = useMutation({ mutationFn: () => api(`/integrations/${i.id}/rmm-push/retry`, { method: "POST" }), onSuccess: () => onDone?.() });
  return (
    <div className="mt-2 text-sm text-slate-600">
      <p role="status">Sync to RMM: {push.pending} pending, {push.failed} failed</p>
      {push.pending > 0 && <p className="text-xs text-slate-500">Queued clients and sites are pushed to the RMM by the background worker, usually within a minute.</p>}
      {push.failed > 0 && (
        <div className="mt-1 flex items-center gap-2">
          {push.last_error && <p role="alert" className="rounded bg-red-50 px-3 py-2 text-red-700">{push.last_error}</p>}
          <Button variant="secondary" disabled={retry.isPending} onClick={() => retry.mutate()}>{retry.isPending ? "Retrying…" : "Retry failed"}</Button>
        </div>
      )}
      <ErrorMsg error={retry.error} />
    </div>
  );
}

/** Secret input, masked until the person asks to see it. */
function SecretField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex items-end gap-2">
      <div className="flex-1">
        <Field label={label}>
          <input className={inputCls} type={shown ? "text" : "password"} autoComplete="off" required value={value} onChange={(e) => onChange(e.target.value)} />
        </Field>
      </div>
      <Button type="button" variant="secondary" aria-pressed={shown} onClick={() => setShown(!shown)}>Show</Button>
    </div>
  );
}

const SECRET = new Set(["client_secret", "api_key"]);

function IntegrationCard({ integration: i }: { integration: Integration }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["integrations"] });
  const [open, setOpen] = useState(false);
  const [rotate, setRotate] = useState<Record<string, string> | null>(null);
  const test = useMutation({
    mutationFn: () => api<{ ok: boolean; error: string | null }>(`/integrations/${i.id}/test`, { method: "POST" }),
    onSuccess: refresh,
  });
  const sync = useMutation({ mutationFn: () => api(`/integrations/${i.id}/sync`, { method: "POST" }), onSuccess: refresh });
  const toggle = useMutation({
    mutationFn: () => api(`/integrations/${i.id}`, { method: "PATCH", json: { enabled: !i.enabled } }),
    onSuccess: refresh,
  });
  const save = useMutation({
    mutationFn: () => api(`/integrations/${i.id}`, { method: "PATCH", json: { credentials: rotate } }),
    onSuccess: () => { setRotate(null); refresh(); },
  });
  return (
    <div>
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
        <div><dt className="inline text-slate-500">Address: </dt><dd className="inline">{i.base_url}</dd></div>
        <div><dt className="inline text-slate-500">Credentials: </dt><dd className="inline">{i.credentials_set ? `set ${fmt(i.credentials_set_at)}` : "not set"}</dd></div>
        <div><dt className="inline text-slate-500">Last successful sync: </dt><dd className="inline">{fmt(i.last_sync_at)}</dd></div>
        {i.sync_requested && <div className="text-blue-700">Sync requested; the worker will pick it up within a minute.</div>}
      </dl>
      {i.last_error && <p role="alert" className="mt-2 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{i.last_error}</p>}
      {test.data && (
        <p role="status" className={`mt-2 text-sm ${test.data.ok ? "text-green-700" : "text-red-700"}`}>
          {test.data.ok ? "Connection works." : `Connection failed: ${test.data.error}`}
        </p>
      )}
      <ErrorMsg error={test.error ?? sync.error ?? toggle.error ?? save.error} />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => test.mutate()} disabled={test.isPending}>Test connection</Button>
        <Button variant="secondary" onClick={() => sync.mutate()} disabled={!i.enabled || sync.isPending}>Sync now</Button>
        <Button variant="secondary" onClick={() => setOpen(!open)}>{open ? "Hide" : "Clients and history"}</Button>
        <Button variant="secondary" onClick={() => setRotate(rotate ? null : {})}>Replace credentials</Button>
        <Button variant="danger" onClick={() => toggle.mutate()}>{i.enabled ? "Turn off" : "Turn on"}</Button>
      </div>
      {rotate && (
        <form className="mt-3 grid gap-2 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          {CRED_FIELDS[i.kind].map(([key, label]) => SECRET.has(key)
            ? <SecretField key={key} label={label} value={rotate[key] ?? ""} onChange={(v) => setRotate({ ...rotate, [key]: v })} />
            : <Field key={key} label={label}><input className={inputCls} autoComplete="off" required value={rotate[key] ?? ""} onChange={(e) => setRotate({ ...rotate, [key]: e.target.value })} /></Field>)}
          <div className="col-span-full"><Button type="submit" disabled={save.isPending}>Save new credentials</Button></div>
        </form>
      )}
      {open && <Detail integration={i} />}
    </div>
  );
}

function Detail({ integration: i }: { integration: Integration }) {
  const qc = useQueryClient();
  const clients = useQuery({ queryKey: ["integration-clients", i.id], queryFn: () => api<ClientMap[]>(`/integrations/${i.id}/clients`) });
  const runs = useQuery({ queryKey: ["integration-runs", i.id], queryFn: () => api<SyncRun[]>(`/integrations/${i.id}/runs`) });
  const orgs = useQuery({ queryKey: ["integration-orgs"], queryFn: () => api<Page<Organization>>("/organizations?limit=200") });
  const reload = () => qc.invalidateQueries({ queryKey: ["integration-clients", i.id] });
  const fetchClients = useMutation({ mutationFn: () => api(`/integrations/${i.id}/clients/refresh`, { method: "POST" }), onSuccess: reload });
  const map = useMutation({
    mutationFn: (v: { id: number; organization_id: number | null; ignored: boolean }) =>
      api(`/integrations/${i.id}/clients/${v.id}`, { method: "PUT", json: { organization_id: v.organization_id, ignored: v.ignored } }),
    onSuccess: reload,
  });
  const todo = clients.data?.filter((c) => c.needs_mapping).length ?? 0;
  return (
    <div className="mt-4 space-y-4 border-t border-slate-200 pt-3">
      <div>
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-sm font-medium">Clients in this system {todo > 0 && <span className="ml-1 rounded bg-amber-100 px-1.5 text-xs text-amber-800">{todo} to map</span>}</h3>
          <Button variant="secondary" onClick={() => fetchClients.mutate()} disabled={fetchClients.isPending}>Fetch client list</Button>
        </div>
        <ErrorMsg error={fetchClients.error ?? map.error} />
        <table className="w-full text-left text-sm">
          <tbody>
            {clients.data?.map((c) => (
              <tr key={c.id} className="border-b border-slate-100">
                <td className="p-1">{c.external_name}</td>
                <td className="p-1">
                  <select
                    aria-label={`Map ${c.external_name}`}
                    className={inputCls}
                    value={c.ignored ? "ignore" : (c.organization_id ?? "")}
                    onChange={(e) => {
                      const v = e.target.value;
                      map.mutate({ id: c.id, organization_id: v && v !== "ignore" ? Number(v) : null, ignored: v === "ignore" });
                    }}
                  >
                    <option value="">Not mapped yet</option>
                    <option value="ignore">Ignore this client</option>
                    {orgs.data?.items.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                </td>
                <td className="p-1 text-xs text-slate-500">
                  {c.suggested_organization_id && (
                    <button className="text-blue-700 hover:underline" onClick={() => map.mutate({ id: c.id, organization_id: c.suggested_organization_id, ignored: false })}>
                      Use suggested match
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {clients.data?.length === 0 && <tr><td className="p-2 text-slate-500">Nothing yet. Fetch the client list.</td></tr>}
          </tbody>
        </table>
      </div>
      <div>
        <h3 className="mb-1 text-sm font-medium">Recent syncs</h3>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-slate-500"><tr><th className="p-1">Started</th><th>Result</th><th>Added</th><th>Changed</th><th>Retired</th><th>Clients</th></tr></thead>
          <tbody>
            {runs.data?.map((r) => (
              <tr key={r.id} className="border-b border-slate-100" title={r.error ?? ""}>
                <td className="p-1">{fmt(r.started_at)}</td>
                <td className={r.status === "ok" ? "text-green-700" : r.status === "partial" ? "text-amber-700" : "text-red-700"}>{r.status}</td>
                <td>{r.added}</td><td>{r.changed}</td><td>{r.retired}</td>
                <td>{r.clients_synced}{r.clients_failed > 0 && <span className="text-red-700"> ({r.clients_failed} failed)</span>}</td>
              </tr>
            ))}
            {runs.data?.length === 0 && <tr><td colSpan={6} className="p-2 text-slate-500">No syncs yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ConnectForm({ kind, onDone }: { kind: Integration["kind"]; onDone: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [url, setUrl] = useState("https://");
  const [appIdUri, setAppIdUri] = useState("");
  const [creds, setCreds] = useState<Record<string, string>>({});
  const [config, setConfig] = useState(HUDU_CONFIG);
  const connect = useMutation({
    mutationFn: () =>
      api("/integrations", {
        method: "POST",
        json: { kind, name, base_url: url, credentials: creds, config: kind === "hudu" ? JSON.parse(config) : kind === "rmm" ? { app_id_uri: appIdUri } : {} },
      }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["integrations"] }); onDone(); },
  });
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); connect.mutate(); }}>
      <Field label="Name"><input className={inputCls} required value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <div>
        <Field label="Address (https)"><input className={inputCls} type="url" required placeholder="https://rmm.example.com" value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
        {kind === "rmm" && <p className="mt-1 text-xs text-slate-500">The PSA calls /healthz at this address to test the connection.</p>}
      </div>
      {CRED_FIELDS[kind].map(([key, label]) => SECRET.has(key)
        ? <SecretField key={key} label={label} value={creds[key] ?? ""} onChange={(v) => setCreds({ ...creds, [key]: v })} />
        : <Field key={key} label={label}><input className={inputCls} autoComplete="off" required value={creds[key] ?? ""} onChange={(e) => setCreds({ ...creds, [key]: e.target.value })} /></Field>)}
      {kind === "rmm" && (
        <div className="col-span-full">
          <Field label="Application ID URI">
            <input className={inputCls} required placeholder="api://..." autoComplete="off" value={appIdUri} onChange={(e) => setAppIdUri(e.target.value)} />
          </Field>
          <p className="mt-1 text-xs text-slate-500">The RMM app registration's Application ID URI. The PSA's Entra app needs the RMM.Integration app role.</p>
        </div>
      )}
      {kind === "hudu" && (
        <div className="col-span-full">
          <Field label="Which Hudu asset layouts to import, and the warranty field (JSON)">
            <textarea className={`${inputCls} font-mono`} rows={6} value={config} onChange={(e) => setConfig(e.target.value)} />
          </Field>
          <p className="mt-1 text-xs text-slate-500">Only layouts listed here are imported. Kinds: computer, server, network, other.</p>
        </div>
      )}
      <div className="col-span-full space-y-2">
        <ErrorMsg error={connect.error} />
        <Button type="submit" disabled={connect.isPending}>Connect</Button>
      </div>
    </form>
  );
}
