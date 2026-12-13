import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Agreement, Ticket, api } from "../api";
import { can, useMe } from "../auth";
import SaveStatus, { SaveState } from "../components/SaveStatus";
import { fmtDateTime } from "../format";
import { useLookups } from "../lookups";
import { Card, Field, inputCls } from "../ui";

// The client's agreements still in force, plus `current` if it has since ended. Needs billing:read.
export function useAgreementOptions(orgId: number | null, current: number | null | undefined) {
  const { data: me } = useMe();
  const q = useQuery({ queryKey: ["agreements"], enabled: can(me, "billing:read"), queryFn: () => api<Agreement[]>("/agreements") });
  const today = new Date().toISOString().slice(0, 10);
  const all = (q.data ?? []).filter((a) => a.organization_id === orgId);
  return { all, options: all.filter((a) => a.id === current || !a.end_date || a.end_date >= today) };
}

type Option = { id: number | string; name: string };

// C6: each select saves on change and says so beside itself; on error the old value comes back.
function DetailSelect({ ticketId, field, label, value, opts, blank, disabled, onDone }: {
  ticketId: number; field: string; label: string; value: string | number | null; opts: Option[]; blank?: string; disabled: boolean;
  onDone: () => Promise<unknown>;
}) {
  const [pending, setPending] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (v: string) => api(`/tickets/${ticketId}`, { method: "PATCH", json: { [field]: v === "" ? null : Number(v) } }),
    // Hold the new value until the ticket has refetched, so the select never flicks back.
    onSuccess: async () => { await onDone(); setPending(null); },
    onError: () => setPending(null),
  });
  const state: SaveState = save.isPending ? "saving" : save.isError ? "error" : save.isSuccess ? "saved" : "idle";
  return (
    <Field label={label} hint={<SaveStatus state={state} error={save.error} />}>
      <select
        className={inputCls}
        disabled={disabled}
        value={pending ?? value ?? ""}
        onChange={(e) => { setPending(e.target.value); save.mutate(e.target.value); }}
      >
        {blank !== undefined && <option value="">{blank}</option>}
        {opts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </Field>
  );
}

/** Status, assignee, priority, queue, category, agreement and SLA dates; a sidebar from 1024 px. */
export default function TicketDetailsPanel({ ticket: t, canWrite, onDone }: { ticket: Ticket; canWrite: boolean; onDone: () => Promise<unknown> }) {
  const lk = useLookups();
  // active statuses, plus the ticket's own if it has since been archived
  const statusOptions = lk.statuses.filter((x) => !x.archived_at || x.id === t.status_id).map((x) => ({ id: x.id, name: x.name }));
  if (statusOptions.length === 0 && t.status_id) statusOptions.push({ id: t.status_id, name: t.status_name ?? t.status });
  const ag = useAgreementOptions(t.organization_id, t.agreement_id);
  const sel = (label: string, value: string | number | null, opts: Option[], field: string, blank?: string) => (
    <DetailSelect ticketId={t.id} field={field} label={label} value={value} opts={opts} blank={blank} disabled={!canWrite} onDone={onDone} />
  );
  return (
    <Card title="Details">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
        {sel("Status", t.status_id ?? null, statusOptions, "status_id")}
        {sel("Assignee", t.assignee_id, lk.techs.map((u) => ({ id: u.id, name: u.display_name })), "assignee_id", "Unassigned")}
        {sel("Priority", t.priority_id, lk.priorities.map((p) => ({ id: p.id, name: p.name })), "priority_id")}
        {sel("Queue", t.queue_id, lk.queues.map((q) => ({ id: q.id, name: q.name })), "queue_id")}
        {sel("Category", t.category_id, lk.categories.map((c) => ({ id: c.id, name: c.name })), "category_id", "None")}
        {t.organization_id != null && (canWrite && ag.all.length > 0
          ? sel("Agreement", t.agreement_id ?? null, ag.options.map((a) => ({ id: a.id, name: a.name })), "agreement_id", "No agreement")
          : <div className="text-sm"><div className="font-medium text-slate-700">Agreement</div><div className="text-slate-600">{ag.all.find((a) => a.id === t.agreement_id)?.name ?? (t.agreement_id ? `Agreement #${t.agreement_id}` : "No agreement")}</div></div>)}
        <div className="text-sm">
          <div className="font-medium text-slate-700">SLA</div>
          <div className="text-slate-600">First response due: {fmtDateTime(t.sla_first_response_due)}{t.first_responded_at ? " (met)" : ""}</div>
          <div className="text-slate-600">Resolution due: {fmtDateTime(t.sla_resolution_due)}</div>
        </div>
      </div>
    </Card>
  );
}
