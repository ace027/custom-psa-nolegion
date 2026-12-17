import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ReactNode, useState } from "react";
import { ROLES, ROLE_HELP, Role, User, UserListItem, api, getCostRate, getCostRates, putCostRate } from "../api";
import { useMe } from "../auth";
import ConfirmInline from "../components/ConfirmInline";
import DataTable, { Column } from "../components/DataTable";
import MoneyInput from "../components/MoneyInput";
import PageHeader from "../components/PageHeader";
import Panel from "../components/Panel";
import StatusBadge from "../components/StatusBadge";
import usePhone from "../components/usePhone";
import { money, parseMoney } from "../money";
import { Button, ErrorMsg, Field, inputCls } from "../ui";
import { RowMenu, itemCls } from "./procurement/Vendors";

export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", manager: "Manager", tech: "Tech", billing: "Billing", read_only: "Read only" };

type Act = { id: number; kind: "role" | "rate" | "active" };

export default function Users() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const phone = usePhone();
  const users = useQuery({
    queryKey: ["users"],
    queryFn: async (): Promise<UserListItem[]> => {
      // cost rates come from their own admin-only endpoint, never the general users list
      const [list, rates] = await Promise.all([api<User[]>("/users"), getCostRates()]);
      const byUser = new Map(rates.map((r) => [r.user_id, r.cost_rate_cents]));
      return list.map((u) => ({ ...u, cost_rate_cents: byUser.get(u.id) ?? null }));
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["users"] });
  const [adding, setAdding] = useState(false);
  const [act, setAct] = useState<Act | null>(null);
  const [newRole, setNewRole] = useState<Role | null>(null);
  const [form, setForm] = useState({ email: "", display_name: "", role: "tech" as Role });
  const patch = useMutation({
    mutationFn: ({ id, ...json }: { id: number; role?: Role; is_active?: boolean }) => api(`/users/${id}`, { method: "PATCH", json }),
    onSuccess: () => { setAct(null); setNewRole(null); refresh(); },
  });
  const create = useMutation({
    mutationFn: () => api("/users", { method: "POST", json: form }),
    onSuccess: () => {
      setForm({ email: "", display_name: "", role: "tech" });
      setAdding(false);
      refresh();
    },
  });
  const start = (a: Act) => { setAct(a); setNewRole(null); setAdding(false); patch.reset(); };
  const target = act ? users.data?.find((u) => u.id === act.id) : undefined;
  const rate = (u: UserListItem): ReactNode =>
    u.cost_rate_cents === null || u.cost_rate_cents === undefined ? <span className="text-amber-700">Not set</span> : `${money(u.cost_rate_cents)} / h`;
  const menu = (u: UserListItem): ReactNode =>
    // Your own row has no actions: you cannot demote or lock yourself out.
    u.id === me?.id ? null : (
      <RowMenu label={`Actions for ${u.display_name}`}>
        {(close) => (
          <>
            <button type="button" role="menuitem" className={itemCls} onClick={() => { start({ id: u.id, kind: "role" }); close(); }}>Change role</button>
            <button type="button" role="menuitem" className={itemCls} onClick={() => { start({ id: u.id, kind: "rate" }); close(); }}>Set cost rate</button>
            <button type="button" role="menuitem" className={itemCls} onClick={() => { start({ id: u.id, kind: "active" }); close(); }}>{u.is_active ? "Deactivate" : "Reactivate"}</button>
          </>
        )}
      </RowMenu>
    );
  const status = (u: UserListItem) => <StatusBadge tone={u.is_active ? "success" : "neutral"}>{u.is_active ? "Active" : "Deactivated"}</StatusBadge>;
  const columns: Column<UserListItem>[] = [
    { key: "name", header: "Name", cell: (u) => u.display_name },
    { key: "email", header: "Email", cell: (u) => u.email },
    { key: "role", header: "Role", cell: (u) => ROLE_LABEL[u.role] },
    { key: "status", header: "Status", cell: status },
    { key: "rate", header: "Cost rate", numeric: true, cell: rate },
    { key: "actions", header: "Actions", cell: menu },
  ];
  return (
    <div className="space-y-4">
      <PageHeader
        title="Users"
        subtitle="Staff sign in with Microsoft Entra ID, but only after an admin has added them here."
        actions={!adding && <Button onClick={() => { setAdding(true); setAct(null); }}>Add user</Button>}
      />
      <ErrorMsg error={users.error} />
      {adding && (
        <Panel title="Add user" onClose={() => setAdding(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Email"><input className={inputCls} type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
              <Field label="Display name"><input className={inputCls} required value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} /></Field>
              <Field label="Role">
                <select className={inputCls} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                  {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </select>
              </Field>
            </div>
            <p className="text-sm text-slate-600">{ROLE_LABEL[form.role]}: {ROLE_HELP[form.role]}</p>
            <ErrorMsg error={create.error} />
            <Button type="submit" disabled={create.isPending}>Add user</Button>
          </form>
        </Panel>
      )}
      {act && target && act.kind === "role" && (
        <Panel title={`Change role for ${target.display_name}`} onClose={() => setAct(null)}>
          <div className="space-y-3">
            <Field label="Role">
              <select className={inputCls} value={newRole ?? target.role} onChange={(e) => setNewRole(e.target.value === target.role ? null : (e.target.value as Role))}>
                {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
            </Field>
            {newRole && (
              <ConfirmInline
                prompt={`Make ${target.display_name} ${newRole === "admin" ? "an" : "a"} ${ROLE_LABEL[newRole]}?`}
                summary={`${ROLE_LABEL[newRole]}: ${ROLE_HELP[newRole]} Now: ${ROLE_LABEL[target.role]}: ${ROLE_HELP[target.role]}`}
                confirmLabel="Change role"
                onConfirm={() => patch.mutate({ id: target.id, role: newRole })}
                onCancel={() => setNewRole(null)}
              />
            )}
            <ErrorMsg error={patch.error} />
          </div>
        </Panel>
      )}
      {act && target && act.kind === "rate" && <CostRateForm key={target.id} userId={target.id} name={target.display_name} onClose={() => setAct(null)} />}
      {act && target && act.kind === "active" && (
        <>
          <ConfirmInline
            danger={target.is_active}
            prompt={
              target.is_active
                ? `Deactivate ${target.display_name}? They can no longer sign in. Their tickets and history stay.`
                : `Reactivate ${target.display_name}? They can sign in again as ${ROLE_LABEL[target.role]}.`
            }
            confirmLabel={target.is_active ? "Deactivate" : "Reactivate"}
            onConfirm={() => patch.mutate({ id: target.id, is_active: !target.is_active })}
            onCancel={() => setAct(null)}
          />
          <ErrorMsg error={patch.error} />
        </>
      )}
      {phone ? (
        <ul className="space-y-2">
          {users.data?.map((u) => (
            <li key={u.id} className="space-y-1 rounded-xl border border-slate-200 bg-surface p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <strong>{u.display_name}</strong>
                {menu(u)}
              </div>
              <p className="break-all text-slate-500">{u.email}</p>
              <div className="flex flex-wrap items-center gap-2">
                <span>{ROLE_LABEL[u.role]}</span>
                {status(u)}
                <span>{rate(u)}</span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <DataTable caption="Users" columns={columns} rows={users.data ?? []} loading={users.isLoading} rowKey={(u) => u.id} />
      )}
    </div>
  );
}

/** Admin-only: the hourly internal cost of a person's time, used for profitability. Never sent to other users. */
function CostRateForm({ userId, name, onClose }: { userId: number; name: string; onClose: () => void }) {
  const qc = useQueryClient();
  const rate = useQuery({ queryKey: ["cost-rate", userId], queryFn: () => getCostRate(userId) });
  const [text, setText] = useState<string | null>(null);
  const current = rate.data ? (rate.data.cost_rate_cents === null ? "" : (rate.data.cost_rate_cents / 100).toFixed(2)) : "";
  const value = text ?? current;
  const parsed = value.trim() === "" ? null : parseMoney(value);
  const invalid = value.trim() !== "" && (parsed === null || parsed < 0);
  const save = useMutation({
    mutationFn: () => putCostRate(userId, parsed),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["cost-rate", userId] });
      qc.invalidateQueries({ queryKey: ["users"] });
      onClose();
    },
  });
  return (
    <Panel title={`Cost rate for ${name}`} onClose={onClose}>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (!invalid) save.mutate(); }}>
        <MoneyInput label="Cost rate (per hour)" value={value} onChange={setText} error={invalid ? "Enter a plain amount such as 90.00." : undefined} />
        <span className="pb-2 text-sm text-slate-500">/ h</span>
        <Button type="submit" disabled={invalid || save.isPending || rate.isLoading}>Save cost rate</Button>
        <ErrorMsg error={rate.error ?? save.error} />
      </form>
    </Panel>
  );
}
