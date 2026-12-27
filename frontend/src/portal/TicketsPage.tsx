import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormEvent, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ApiError, PortalTicket, PortalTicketType, api } from "../api";
import { CustomFieldInputs, FieldValues, fieldError } from "../components/CustomFields";
import DataTable, { Column } from "../components/DataTable";
import PageHeader from "../components/PageHeader";
import Panel from "../components/Panel";
import { EmptyState, ErrorState } from "../components/States";
import StatusBadge, { Tone } from "../components/StatusBadge";
import { useToast } from "../components/Toast";
import usePhone from "../components/usePhone";
import { Button, Field, inputCls } from "../ui";
import DownloadButton from "./DownloadButton";
import { pDateTime, pRelative } from "./portalFormat";

// Client-readable status names, mapped by behaviour (the stored status key), not by the staff's display name.
const CLIENT_STATUS: Record<string, { label: string; tone: Tone }> = {
  new: { label: "New", tone: "neutral" },
  open: { label: "In progress", tone: "info" },
  waiting_on_customer: { label: "Waiting for you", tone: "warning" },
  resolved: { label: "Resolved", tone: "success" },
  closed: { label: "Closed", tone: "neutral" },
};
export const clientStatus = (t: { status: string; status_name?: string }) =>
  CLIENT_STATUS[t.status] ?? { label: t.status_name ?? t.status.replace(/_/g, " "), tone: "neutral" as Tone };
export const isDone = (status: string) => status === "resolved" || status === "closed";

export default function Tickets() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["portal", "tickets"], queryFn: () => api<PortalTicket[]>("/portal/tickets") });
  const [f, setF] = useState({ subject: "", description: "" });
  const [creating, setCreating] = useState(false);
  const [typeId, setTypeId] = useState("");
  const [values, setValues] = useState<FieldValues>({});
  const [submitted, setSubmitted] = useState(false);
  const typesQuery = useQuery({ queryKey: ["portal", "ticket-types"], enabled: creating, queryFn: () => api<PortalTicketType[]>("/portal/ticket-types") });
  const types = Array.isArray(typesQuery.data) ? typesQuery.data : [];
  const defs = types.find((x) => String(x.id) === typeId)?.fields ?? [];
  const chooseType = (id: string) => { setTypeId(id); setValues({}); setSubmitted(false); };
  const [showClosed, setShowClosed] = useState(false);
  const [menu, setMenu] = useState(false);
  const nav = useNavigate();
  const phone = usePhone();
  // A limited contact who followed a link to Invoices, Devices or Proposals is sent here with the reason.
  const denied = (useLocation().state as { denied?: "invoices" | "devices" | "proposals" | "security results" } | null)?.denied;
  const showToast = useToast();
  useEffect(() => {
    if (denied) showToast({ message: `You do not have access to ${denied}. Ask your account contact if you need it.` });
  }, [denied, showToast]);
  const open = useMutation({
    mutationFn: () => api<PortalTicket>("/portal/tickets", { method: "POST", json: { ...f, ...(typeId && { type_id: Number(typeId), custom_values: values }) } }),
    onSuccess: (t) => { setF({ subject: "", description: "" }); chooseType(""); qc.invalidateQueries({ queryKey: ["portal", "tickets"] }); nav(`/portal/tickets/${t.id}`); },
  });

  const all = list.data ?? [];
  const hidden = all.filter((t) => isDone(t.status)).length;
  const rows = showClosed ? all : all.filter((t) => !isDone(t.status));
  const newTicket = <Button type="button" onClick={() => setCreating(true)}>New ticket</Button>;

  const columns: Column<PortalTicket>[] = [
    { key: "ticket", header: "Ticket", cell: (t) => <Link className="text-blue-700 hover:underline" to={`/portal/tickets/${t.id}`}>#{t.number} {t.subject}</Link> },
    { key: "status", header: "Status", cell: (t) => { const s = clientStatus(t); return <StatusBadge tone={s.tone}>{s.label}</StatusBadge>; } },
    ...(all.some((t) => t.requested_by) ? [{ key: "by", header: "Requested by", cell: (t: PortalTicket) => t.requested_by ?? "" }] : []),
    { key: "updated", header: "Last updated", cell: (t) => <span title={pDateTime(t.updated_at)}>{pRelative(t.updated_at)}</span> },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="Tickets" actions={newTicket} />
      {creating && (
        <Panel title="New ticket" onClose={() => setCreating(false)}>
          <form className="space-y-2" onSubmit={(e: FormEvent) => { e.preventDefault(); setSubmitted(true); if (!defs.some((d) => fieldError(d, values[d.id]))) open.mutate(); }}>
            <Field label="Subject"><input className={inputCls} required minLength={3} maxLength={200} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></Field>
            <Field label="What is happening?"><textarea className={inputCls} required rows={5} maxLength={10000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
            {types.length > 0 && (
              <Field label="Type of request">
                <select className={inputCls} value={typeId} onChange={(e) => chooseType(e.target.value)}>
                  <option value="">General</option>
                  {types.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </Field>
            )}
            <CustomFieldInputs defs={defs} values={values} onChange={setValues} showErrors={submitted} />
            <Button type="submit" disabled={open.isPending}>{open.isPending ? "Opening…" : "Open ticket"}</Button>
            {open.isError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{open.error instanceof ApiError && open.error.status === 409 ? open.error.message : "We could not send your request. Check your connection and try again."}</p>}
          </form>
        </Panel>
      )}
      {list.error ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-0">
              <input type="checkbox" role="switch" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} />
              Show closed{!showClosed && hidden > 0 ? ` (${hidden} hidden)` : ""}
            </label>
            <div className="relative">
              <button type="button" aria-label="More actions" aria-haspopup="menu" aria-expanded={menu} className="min-h-11 rounded-lg px-3 py-1.5 hover:bg-slate-100 sm:min-h-0" onClick={() => setMenu(!menu)}>⋯</button>
              {menu && (
                <div role="menu" className="absolute right-0 z-20 mt-1 min-w-40 rounded-lg border border-slate-200 bg-surface py-1 shadow-lg">
                  <DownloadButton url="/api/v1/portal/export/tickets.csv" filename="tickets.csv" label="Download CSV" variant="menuitem" />
                </div>
              )}
            </div>
          </div>
          {phone && !list.isLoading && rows.length > 0 ? (
            <ul className="space-y-2">
              {rows.map((t) => {
                const s = clientStatus(t);
                return (
                  <li key={t.id} className="rounded-lg border border-slate-200 bg-surface p-3 text-sm">
                    <Link className="font-medium text-blue-700 hover:underline" to={`/portal/tickets/${t.id}`}>#{t.number} {t.subject}</Link>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-slate-500">
                      <StatusBadge tone={s.tone}>{s.label}</StatusBadge>
                      {t.requested_by && <span>{t.requested_by}</span>}
                      <span title={pDateTime(t.updated_at)}>{pRelative(t.updated_at)}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <DataTable
              caption="Your tickets"
              columns={columns}
              rows={rows}
              rowKey={(t) => t.id}
              loading={list.isLoading}
              empty={all.length === 0 ? <EmptyState message="You have no tickets yet." action={newTicket} /> : "No open tickets. Turn on Show closed to see the rest."}
            />
          )}
        </>
      )}
    </div>
  );
}
