import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Notice, NoticeStatus, Page, SendResult, api } from "../../api";
import { can, useMe } from "../../auth";
import ConfirmInline from "../../components/ConfirmInline";
import PageHeader from "../../components/PageHeader";
import { Skeleton } from "../../components/States";
import StatusBadge, { noticeBadge } from "../../components/StatusBadge";
import useUrlState from "../../components/useUrlState";
import { fmtDateTime, fmtRelative } from "../../format";
import { money } from "../../money";
import { Button, ErrorMsg, inputCls } from "../../ui";
import { useReceivables } from "./Receivables";

export function usePendingNotices(enabled = true) {
  return useQuery({ queryKey: ["notices", "pending"], queryFn: () => api<Page<Notice>>("/billing-notices?status=pending&limit=200"), refetchInterval: 60_000, enabled });
}

const VIEWS: NoticeStatus[] = ["pending", "sent", "dismissed", "expired"];

function useCount(status: NoticeStatus) {
  return useQuery({ queryKey: ["notices", "count", status], queryFn: () => api<Page<Notice>>(`/billing-notices?status=${status}&limit=1`) }).data?.total;
}

function Counts({ view, onPick }: { view: NoticeStatus; onPick: (v: NoticeStatus) => void }) {
  const counts = { pending: useCount("pending"), sent: useCount("sent"), dismissed: useCount("dismissed"), expired: useCount("expired") };
  return (
    <div role="group" aria-label="Show" className="flex flex-wrap gap-1">
      {VIEWS.map((v) => (
        <button key={v} type="button" aria-pressed={view === v} className={`rounded-lg px-3 py-1.5 text-sm ${view === v ? "bg-slate-800 text-slate-50" : "border border-slate-300 bg-surface"}`} onClick={() => onPick(v)}>
          {noticeBadge(v).label}{counts[v] !== undefined ? ` ${counts[v]}` : ""}
        </button>
      ))}
    </div>
  );
}

export default function Reminders() {
  const { data: me } = useMe();
  const canWrite = can(me, "billing:write");
  const canSend = can(me, "billing:finalize");
  const qc = useQueryClient();
  const [f, setF] = useUrlState({ view: "pending" });
  const view: NoticeStatus = VIEWS.includes(f.view as NoticeStatus) ? (f.view as NoticeStatus) : "pending";
  const list = useQuery({ queryKey: ["notices", view], queryFn: () => api<Page<Notice>>(`/billing-notices?status=${view}&limit=200`) });
  const rec = useReceivables();
  const [picked, setPicked] = useState<number[]>([]);
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [menu, setMenu] = useState(false);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["notices"] }); setPicked([]); setConfirmBulk(false); };
  const prepare = useMutation({
    mutationFn: (what: "reminders" | "statements") => api<{ created: number }>(`/billing-notices/prepare-${what}`, { method: "POST" }),
    onSuccess: refresh,
  });
  const bulk = useMutation({ mutationFn: () => api<SendResult[]>("/billing-notices/send", { method: "POST", json: { ids: picked } }), onSuccess: refresh });
  const items = list.data?.items ?? [];
  const sendable = items.filter((n) => n.status === "pending" && !n.blocked_reason && !n.stale).map((n) => n.id);
  const failed = bulk.data?.filter((r) => !r.ok) ?? [];
  const pickedItems = items.filter((n) => picked.includes(n.id));
  const overdue = (rec.data?.rows ?? []).filter((r) => r.overdue_invoice_count > 0).map((r) => r.organization_name);
  const runPrepare = (what: "reminders" | "statements") => { setMenu(false); prepare.mutate(what); };
  return (
    <div className="space-y-4">
      <PageHeader
        title="Client emails"
        subtitle={<>Invoice emails, reminders and statements are <b>prepared for you and wait for your approval</b>, except for clients you opted in to automatic sending. Read each one, edit it if you like, then approve it. Approved messages go out from the support mailbox and replies land as tickets.</>}
        actions={canWrite && (
          <div className="relative">
            <Button variant="secondary" aria-expanded={menu} onClick={() => setMenu(!menu)}>Prepare…</Button>
            {menu && (
              <div className="absolute right-0 top-full z-30 mt-1 w-72 rounded-lg border border-slate-200 bg-surface p-1 shadow-card">
                <button type="button" className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-slate-100" onClick={() => runPrepare("reminders")}>Payment reminders<span className="block text-xs text-slate-500">For overdue invoices. They wait for your approval, or for the automatic sending time.</span></button>
                <button type="button" className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-slate-100" onClick={() => runPrepare("statements")}>Monthly statements<span className="block text-xs text-slate-500">For all clients with a balance. They wait for your approval, or for the automatic sending time.</span></button>
              </div>
            )}
          </div>
        )}
      />
      <Counts view={view} onPick={(v) => { setF({ view: v }); setPicked([]); }} />
      {prepare.data && <p role="status" className="text-sm text-slate-600">{prepare.data.created === 0 ? "Nothing new to prepare." : `${prepare.data.created} prepared.`}</p>}
      <ErrorMsg error={list.error ?? prepare.error ?? bulk.error} />
      {failed.length > 0 && <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">Not sent: {failed.map((x) => `#${x.id} ${x.error}`).join("; ")}</p>}
      {view === "pending" && canSend && items.length > 0 && (
        confirmBulk ? (
          <ConfirmInline
            prompt={`Send ${pickedItems.length} email${pickedItems.length === 1 ? "" : "s"} totalling ${money(pickedItems.reduce((t, n) => t + n.total_due_cents, 0))}? This cannot be undone.`}
            summary={pickedItems.map((n) => `${n.organization_name} ${money(n.total_due_cents)}`).join("; ")}
            confirmLabel={`Send ${pickedItems.length}`}
            onConfirm={() => bulk.mutate()}
            onCancel={() => setConfirmBulk(false)}
          />
        ) : (
          <div className="flex gap-2 text-sm">
            <Button variant="secondary" onClick={() => setPicked(picked.length === sendable.length ? [] : sendable)}>{picked.length === sendable.length && picked.length > 0 ? "Clear selection" : "Select all ready"}</Button>
            <Button disabled={picked.length === 0} onClick={() => setConfirmBulk(true)}>Send {picked.length} selected</Button>
          </div>
        )
      )}
      {list.isLoading && <Skeleton />}
      {items.length === 0 && !list.isLoading && (
        view === "pending" ? (
          <div className="space-y-2 py-3 text-sm text-slate-500">
            <p>Nothing waiting for review.{overdue.length > 0 && ` ${overdue.length} client${overdue.length === 1 ? " has" : "s have"} overdue invoices: ${overdue.join(", ")}.`}</p>
            {canWrite && overdue.length > 0 && <Button onClick={() => prepare.mutate("reminders")}>Prepare reminders</Button>}
          </div>
        ) : <p className="py-3 text-sm text-slate-500">No {view} notices.</p>
      )}
      {items.map((n) => (
        <NoticeCard key={n.id} n={n} canWrite={canWrite} canSend={canSend} picked={picked.includes(n.id)} onPick={(on) => setPicked(on ? [...picked, n.id] : picked.filter((x) => x !== n.id))} onChanged={refresh} />
      ))}
    </div>
  );
}

function NoticeCard({ n, canWrite, canSend, picked, onPick, onChanged }: { n: Notice; canWrite: boolean; canSend: boolean; picked: boolean; onPick: (on: boolean) => void; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState<string | null>(null);
  const [body, setBody] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState<"send" | "dismiss" | null>(null);
  const pending = n.status === "pending";
  const dirty = subject !== null || body !== null;
  const post = (action: string, json?: object) => api<Notice>(`/billing-notices/${n.id}/${action}`, { method: "POST", json });
  const save = useMutation({ mutationFn: () => api(`/billing-notices/${n.id}`, { method: "PATCH", json: { ...(subject !== null ? { subject } : {}), ...(body !== null ? { body_text: body } : {}) } }), onSuccess: () => { setSubject(null); setBody(null); onChanged(); } });
  const refreshIt = useMutation({ mutationFn: () => post("refresh"), onSuccess: () => { setSubject(null); setBody(null); onChanged(); } });
  const send = useMutation({ mutationFn: () => post("send"), onSuccess: onChanged });
  const dismiss = useMutation({ mutationFn: () => post("dismiss", { reason }), onSuccess: onChanged });
  const badge = noticeBadge(n.status);
  const to = n.to_emails.length ? n.to_emails.join(", ") : "nobody";
  return (
    <section className="rounded-lg border border-slate-200 bg-surface p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        {pending && canSend && <input type="checkbox" aria-label={`Select ${n.organization_name}`} disabled={!!n.blocked_reason || n.stale} checked={picked} onChange={(e) => onPick(e.target.checked)} />}
        <h3 className="font-semibold">{n.organization_name}</h3>
        <StatusBadge tone="neutral">{n.kind === "statement" ? "Statement" : n.kind === "invoice" ? "Invoice" : n.manual ? "Reminder (manual)" : `Reminder: ${n.stage_name}`}</StatusBadge>
        <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
        <span className="text-sm text-slate-600">{money(n.total_due_cents)} · {n.invoices.length} invoice{n.invoices.length === 1 ? "" : "s"}</span>
        <span className="flex-1" />
        <span className="text-xs text-slate-500" title={fmtDateTime(pending ? n.created_at : n.decided_at)}>{pending ? `prepared ${fmtRelative(n.created_at)}` : `${n.auto_sent ? "sent automatically" : n.status} ${fmtRelative(n.decided_at)}${n.email_status ? ` · email ${n.email_status}` : ""}`}</span>
      </div>
      <p className="mt-1 text-sm text-slate-600">To: {to}</p>
      <p className="text-sm text-slate-800">{n.subject}</p>
      {n.blocked_reason && <p role="alert" className="mt-2 rounded bg-amber-50 px-3 py-2 text-sm text-amber-900">Blocked: {n.blocked_reason}</p>}
      {n.stale && pending && <p role="alert" className="mt-2 rounded bg-amber-50 px-3 py-2 text-sm text-amber-900">Balances have changed since this was prepared. Refresh it before sending (this rewrites the text from the template).</p>}
      {n.auto_send_at && <p className="mt-2 rounded bg-blue-50 px-3 py-2 text-sm text-blue-700">Sends automatically {fmtDateTime(n.auto_send_at)}. Dismiss it to stop that.</p>}
      {n.dismiss_reason && <p className="mt-2 text-sm text-slate-600">Dismissed: {n.dismiss_reason}</p>}
      <div className="mt-2"><Button variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide" : pending && canWrite ? "Review" : "View"}</Button></div>
      {open && (
        <>
          <ul className="mt-2 text-sm text-slate-600">
            {n.invoices.map((i) => <li key={i.invoice_id}>{i.number} · due {i.due_date} · {i.days_past_due} days late · {money(i.balance_cents)}{i.new_stage ? " · new stage" : ""}</li>)}
          </ul>
          {pending && canWrite ? (
            <div className="mt-2 space-y-2">
              <input aria-label="Subject" className={inputCls} value={subject ?? n.subject} onChange={(e) => setSubject(e.target.value)} />
              <textarea aria-label="Message" className={inputCls} rows={10} value={body ?? n.body_text} onChange={(e) => setBody(e.target.value)} />
            </div>
          ) : (
            <pre className="mt-2 whitespace-pre-wrap font-sans text-sm text-slate-700">{n.body_text}</pre>
          )}
          <ErrorMsg error={save.error ?? refreshIt.error ?? send.error ?? dismiss.error} />
          {pending && !confirm && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {canWrite && dirty && <Button variant="secondary" onClick={() => save.mutate()}>Save edits</Button>}
              {canWrite && <Button variant="secondary" onClick={() => refreshIt.mutate()}>Refresh</Button>}
              {canSend && !n.blocked_reason && <Button disabled={dirty || n.stale} title={dirty ? "Save your edits first" : undefined} onClick={() => setConfirm("send")}>Approve &amp; send</Button>}
              {canSend && <Button variant="danger" onClick={() => setConfirm("dismiss")}>Dismiss</Button>}
            </div>
          )}
          {confirm === "send" && (
            <div className="mt-2">
              <ConfirmInline prompt={`Send to ${to} for ${money(n.total_due_cents)} (${n.organization_name})? It is emailed at once and cannot be undone.`} confirmLabel="Send email" onConfirm={() => send.mutate()} onCancel={() => setConfirm(null)} />
            </div>
          )}
          {confirm === "dismiss" && (
            <div className="mt-2">
              <ConfirmInline danger prompt={`Dismiss the email to ${n.organization_name}?`} confirmLabel="Confirm dismiss" reason={{ label: "Dismiss reason", value: reason, onChange: setReason, required: true, minLength: 3 }} onConfirm={() => dismiss.mutate()} onCancel={() => setConfirm(null)} />
            </div>
          )}
        </>
      )}
    </section>
  );
}
