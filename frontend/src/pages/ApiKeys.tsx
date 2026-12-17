import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ApiKey, createApiKey, listApiKeys, revokeApiKey } from "../api";
import { useMe } from "../auth";
import ConfirmInline from "../components/ConfirmInline";
import DataTable, { Column } from "../components/DataTable";
import PageHeader from "../components/PageHeader";
import Panel from "../components/Panel";
import StatusBadge from "../components/StatusBadge";
import { fmtDate, fmtRelative } from "../format";
import { Button, Card, ErrorMsg, Field, inputCls } from "../ui";
import { RowMenu, itemCls } from "./procurement/Vendors";
import { KEY_FORBIDDEN, PERMISSION_GROUPS, PERMISSION_LABELS, summarizePermissions } from "./permissionLabels";

const STATE = { active: { tone: "success", text: "Active" }, expired: { tone: "warning", text: "Expired" }, revoked: { tone: "neutral", text: "Revoked" } } as const;

export default function ApiKeys() {
  const qc = useQueryClient();
  const me = useMe();
  const list = useQuery({ queryKey: ["api-keys"], queryFn: listApiKeys });
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<ApiKey | null>(null);
  const [name, setName] = useState("");
  const [days, setDays] = useState(365);
  const [perms, setPerms] = useState<string[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const keyRef = useRef<HTMLInputElement>(null);
  const copy = () => {
    if (!token) return;
    const fail = () => {
      setCopied(false);
      setCopyFailed(true);
      keyRef.current?.focus();
      keyRef.current?.select();
    };
    if (!navigator.clipboard?.writeText) return fail();
    navigator.clipboard.writeText(token).then(() => { setCopyFailed(false); setCopied(true); }, fail);
  };
  // The creator's own permissions, never the ones a key may not carry.
  const offered = (me.data?.permissions ?? []).filter((p) => !KEY_FORBIDDEN.includes(p));
  const groups = [
    ...PERMISSION_GROUPS.map((g) => ({ title: g.title, perms: g.perms.filter((p) => offered.includes(p)) })),
    // Codes without a group (new permissions) still show, under Other, so nothing is silently unavailable.
    { title: "Other", perms: offered.filter((p) => !PERMISSION_GROUPS.some((g) => g.perms.includes(p))).sort() },
  ].filter((g) => g.perms.length > 0);
  const create = useMutation({
    mutationFn: () => createApiKey({ name, permissions: perms, expires_in_days: days }),
    onSuccess: (r) => {
      setToken(r.token);
      setCopied(false);
      setCopyFailed(false);
      setName("");
      setPerms([]);
      setCreating(false);
      qc.invalidateQueries({ queryKey: ["api-keys"] });
    },
  });
  const revoke = useMutation({
    mutationFn: (id: number) => revokeApiKey(id),
    onSuccess: () => {
      setRevoking(null);
      qc.invalidateQueries({ queryKey: ["api-keys"] });
    },
  });
  const columns: Column<ApiKey>[] = [
    { key: "name", header: "Name", cell: (k) => k.name },
    { key: "prefix", header: "Key", cell: (k) => <span className="font-mono">{`psa_${k.prefix}_…`}</span> },
    { key: "perms", header: "Permissions", cell: (k) => summarizePermissions(k.permissions) },
    { key: "owner", header: "Owner", cell: (k) => k.owner_name },
    { key: "state", header: "State", cell: (k) => <StatusBadge tone={STATE[k.state].tone}>{STATE[k.state].text}</StatusBadge> },
    { key: "expires", header: "Expires", cell: (k) => fmtDate(k.expires_at) },
    { key: "used", header: "Last used", cell: (k) => (k.last_used_at ? fmtRelative(k.last_used_at) : "Never") },
    {
      key: "actions",
      header: "Actions",
      cell: (k) =>
        k.state === "active" ? (
          <RowMenu label={`Actions for ${k.name}`}>
            {(close) => <button type="button" role="menuitem" className={itemCls} onClick={() => { setRevoking(k); close(); }}>Revoke {k.name}</button>}
          </RowMenu>
        ) : null,
    },
  ];
  return (
    <div className="space-y-4">
      <PageHeader
        title="API keys"
        subtitle={<>Keys let scripts and tools call the API with <code>Authorization: Bearer psa_…</code>. A key can only use the permissions you give it, and only while its owner still holds them.</>}
        actions={!creating && <Button onClick={() => setCreating(true)}>Create key</Button>}
      />
      {token && (
        <Card title="Your new key">
          <p role="alert" className="mb-2 rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">Copy this key now. It will not be shown again.</p>
          <div className="flex gap-2">
            <input ref={keyRef} aria-label="New API key" readOnly className={`${inputCls} font-mono`} value={token} onFocus={(e) => e.currentTarget.select()} />
            <Button variant="secondary" onClick={copy}>{copied ? "Copied" : "Copy"}</Button>
            <Button variant="secondary" onClick={() => setToken(null)}>Dismiss</Button>
          </div>
          {copyFailed && <p role="status" className="mt-2 text-sm text-red-700">Could not copy automatically. Press Ctrl+C to copy the selected key.</p>}
        </Card>
      )}
      {creating && (
        <Panel title="Create key" onClose={() => setCreating(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name"><input className={inputCls} required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></Field>
              <Field label="Expires in (days)">
                <input className={inputCls} type="number" min={1} max={730} required value={days} onChange={(e) => setDays(Number(e.target.value))} />
              </Field>
            </div>
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium">Permissions</legend>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" onClick={() => setPerms(offered.filter((p) => p.endsWith(":read")))}>Read only</Button>
                <Button type="button" variant="secondary" onClick={() => setPerms(offered)}>Same as my role</Button>
              </div>
              {groups.map((g) => (
                <fieldset key={g.title}>
                  <legend className="text-xs font-semibold uppercase text-slate-500">{g.title}</legend>
                  <div className="grid gap-1 sm:grid-cols-2">
                    {g.perms.map((p) => (
                      <label key={p} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={perms.includes(p)} onChange={(e) => setPerms(e.target.checked ? [...perms, p] : perms.filter((x) => x !== p))} />
                        <span>{PERMISSION_LABELS[p] ?? p} <span className="text-xs text-slate-500">{p}</span></span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
            </fieldset>
            <ErrorMsg error={create.error} />
            <div className="flex items-center gap-2">
              <Button type="submit" disabled={create.isPending || name.trim() === "" || perms.length === 0}>Create key</Button>
              {perms.length === 0 && <span className="text-sm text-slate-600">Choose at least one permission.</span>}
            </div>
          </form>
        </Panel>
      )}
      <ErrorMsg error={list.error ?? revoke.error} />
      {revoking && (
        <ConfirmInline
          danger
          prompt={`Revoke "${revoking.name}"? It was last used ${revoking.last_used_at ? fmtRelative(revoking.last_used_at) : "never"}. Anything using it stops working immediately.`}
          confirmLabel="Revoke key"
          onConfirm={() => revoke.mutate(revoking.id)}
          onCancel={() => setRevoking(null)}
        />
      )}
      <DataTable caption="API keys" columns={columns} rows={list.data ?? []} loading={list.isLoading} rowKey={(k) => k.id} empty="No API keys yet." />
    </div>
  );
}
