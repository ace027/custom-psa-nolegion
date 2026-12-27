import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AppSettings, MailStatus, SetAsideMail, api } from "../../../api";
import ConfirmInline from "../../../components/ConfirmInline";
import Panel from "../../../components/Panel";
import SaveStatus from "../../../components/SaveStatus";
import StatusBadge from "../../../components/StatusBadge";
import { can, useMe } from "../../../auth";
import { getCalendarSyncStatus, schedulingKeys } from "../../../scheduling/api";
import { ageMinutes, isStale } from "../../../scheduling/board";
import { fmtDateTime } from "../../../format";
import { Button, Card, ErrorMsg, Field, fmt, inputCls } from "../../../ui";
import LeadDays from "./LeadDays";
import TemplateField, { ClientEmailSwitch, EmailPreview, saveState, useSettingsPatch } from "./TemplateField";

export default function MailCalendarSettings() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight">Mail and calendar</h1>
      <MailCard />
      <SetAsideCard />
      <StaffEmailCard />
      <EmailAutomationCard />
      <StaffAlertsCard />
      <AppointmentEmailsCard />
      <OutlookSyncCard />
    </div>
  );
}

// The guides live in the repository's docs/ folder. Loaded on click, so a build or dev server that cannot reach
// that folder only loses the guide text, not the page.
const guideFiles = import.meta.glob("../../../../../docs/{MAIL,CALENDAR}_SETUP.md", { query: "?raw", import: "default" }) as Record<string, () => Promise<string>>;
const loadGuide = (file: string) =>
  (guideFiles[`../../../../../docs/${file}`]?.() ?? Promise.reject(new Error("missing"))).catch(
    () => `The setup guide could not be loaded here. Open docs/${file} in the repository.`,
  );

/** The repository's setup guide, shown as wrapped plain text. */
function GuideButton({ title, file }: { title: string; file: string }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => { setText("Loading…"); loadGuide(file).then(setText); }}>Setup guide</Button>
      {text !== null && (
        <div className="mt-3 basis-full">
          <Panel title={title} onClose={() => setText(null)}>
            <pre className="whitespace-pre-wrap break-words text-xs">{text}</pre>
          </Panel>
        </div>
      )}
    </>
  );
}

const STALE_MS = 5 * 60_000;

function MailCard() {
  const q = useQuery({ queryKey: ["mail-status"], queryFn: () => api<MailStatus>("/mail/status"), refetchInterval: 30_000 });
  const s = q.data;
  const workerDown = !!s && (!s.worker_seen_at || Date.now() - new Date(s.worker_seen_at).getTime() > STALE_MS);
  return (
    <Card title="Mailbox connector" actions={<GuideButton title="Mail setup guide" file="MAIL_SETUP.md" />}>
      <ErrorMsg error={q.error} />
      {s && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          {!s.configured ? <StatusBadge tone="warning">Not configured</StatusBadge>
            : workerDown ? <StatusBadge tone="danger">Worker not running</StatusBadge>
            : <StatusBadge tone="success">Connected</StatusBadge>}
          <span className="text-slate-700">
            {!s.configured ? "Email-to-ticket is off until the mailbox is set up. Open the setup guide and follow it."
              : workerDown ? "The background worker has not checked in. Ask whoever runs the server to start it."
              : s.last_error ? "Connected, but the last poll failed. The error is shown below." : "Mail is being read and sent."}
          </span>
        </div>
      )}
      {s && (
        <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
          <dt className="text-slate-500">Mailbox</dt><dd>{s.mailbox ?? "—"}</dd>
          <dt className="text-slate-500">Billing mail is sent from</dt><dd>{s.accounting_mailbox ?? s.mailbox ?? "—"}</dd>
          <dt className="text-slate-500">Worker last seen</dt>
          <dd className={workerDown ? "text-red-700" : ""}>{s.worker_seen_at ? fmt(s.worker_seen_at) : "never"}</dd>
          <dt className="text-slate-500">Last poll</dt><dd>{fmt(s.last_poll_at)}</dd>
          <dt className="text-slate-500">Last success</dt><dd>{fmt(s.last_success_at)}</dd>
          <dt className="text-slate-500">Emails ingested</dt><dd>{s.messages_ingested}</dd>
          <dt className="text-slate-500">Outbound pending / failed</dt><dd>{s.outbound_pending} / {s.outbound_failed}</dd>
          <dt className="text-slate-500">Tickets needing triage</dt><dd>{s.tickets_needing_triage}</dd>
          <dt className="text-slate-500">Malware scanning</dt>
          <dd className={s.scanner_error ? "text-red-700" : ""}>
            {!s.scanner_enabled ? "Off" : s.scanner_error ? "Scanner not reachable" : s.scanner_checked_at ? "On" : "Starting"}
          </dd>
        </dl>
      )}
      {s?.last_error && <p className="mt-2 rounded bg-red-50 p-2 text-sm text-red-700">{fmt(s.last_error_at)}: {s.last_error}</p>}
      {s?.scanner_enabled && s.scanner_error && (
        <p className="mt-2 rounded bg-red-50 p-2 text-sm text-red-700">{s.scanner_error}. New attachments cannot be downloaded until it is back. Ask whoever runs the server to check the clamav container.</p>
      )}
      {s?.last_send_error && (
        <div role="alert" className="mt-2 rounded border border-red-600 p-2 text-sm text-red-700">
          <b>Last send failure</b> ({fmt(s.last_send_error_at)}): {s.last_send_error}
        </div>
      )}
      <AccountingSender />
    </Card>
  );
}

/** Emails the worker gave up on. Hidden while there are none. */
function SetAsideCard() {
  const qc = useQueryClient();
  const [dismissing, setDismissing] = useState<number | null>(null);
  const q = useQuery({ queryKey: ["mail-set-aside"], queryFn: () => api<SetAsideMail[]>("/mail/set-aside"), refetchInterval: 30_000 });
  const act = useMutation({
    mutationFn: ({ id, action }: { id: number; action: "retry" | "dismiss" }) => api(`/mail/set-aside/${id}/${action}`, { method: "POST" }),
    onSettled: () => {
      setDismissing(null);
      qc.invalidateQueries({ queryKey: ["mail-set-aside"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
  const rows = Array.isArray(q.data) ? q.data : [];
  if (!q.error && rows.length === 0) return null;
  return (
    <Card title="Emails that could not be read">
      <ErrorMsg error={q.error} />
      <p className="mb-2 text-sm text-slate-700">These did not become tickets. Each one is still in the mailbox, marked as read.</p>
      <ul className="divide-y divide-slate-100 text-sm">
        {rows.map((m) => (
          <li key={m.id} className="space-y-2 py-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 break-words">
                <div className="font-medium">{m.subject || "(no subject)"}</div>
                <div className="text-slate-500">From {m.from_email ?? "an unknown sender"} · {fmtDateTime(m.received_at ?? m.first_failed_at)}</div>
                <div className="text-red-700">{m.error}</div>
              </div>
              {m.status === "retry_requested" ? <span className="text-slate-500">Trying again on the next poll</span> : (
                <div className="flex gap-2">
                  <Button type="button" variant="secondary" disabled={act.isPending} onClick={() => act.mutate({ id: m.id, action: "retry" })}>Try again</Button>
                  <Button type="button" variant="secondary" disabled={act.isPending} onClick={() => setDismissing(m.id)}>Dismiss</Button>
                </div>
              )}
            </div>
            {dismissing === m.id && (
              <ConfirmInline
                prompt={`Take "${m.subject || "(no subject)"}" off the list? No ticket will be created. The email stays in the mailbox.`}
                confirmLabel="Dismiss email"
                onConfirm={() => act.mutate({ id: m.id, action: "dismiss" })}
                onCancel={() => setDismissing(null)}
              />
            )}
          </li>
        ))}
      </ul>
      <ErrorMsg error={act.error} />
    </Card>
  );
}

function AccountingSender() {
  const { data: me } = useMe();
  const q = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings>("/settings") });
  const [value, setValue] = useState<string | null>(null);
  const save = useSettingsPatch();
  if (!q.data || !can(me, "config:manage")) return null;
  return (
    <form
      aria-label="Accounting sender" className="mt-3 border-t border-slate-200 pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate({ accounting_mailbox: (value ?? "").trim() }, { onSuccess: () => setValue(null) });
      }}
    >
      <Field label="Accounting sender address" hint="Statements, payment reminders and invoice emails are sent from this mailbox. Leave empty to send them from the support mailbox. It must be added to the mail app's scope; see Accounting mailbox in the setup guide.">
        <input className={inputCls} type="email" placeholder="accounting@yourmsp.com" value={value ?? q.data.accounting_mailbox ?? ""} onChange={(e) => setValue(e.target.value)} />
      </Field>
      <ErrorMsg error={save.error} />
      <div className="mt-2 flex items-center gap-3">
        <Button type="submit" disabled={save.isPending}>Save</Button>
        <SaveStatus state={saveState(save)} error={save.error} />
      </div>
    </form>
  );
}

function StaffEmailCard() {
  const q = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings>("/settings") });
  const save = useSettingsPatch();
  if (!q.data) return null;
  return (
    <Card title="Staff email">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" role="switch" checked={!!q.data.notify_staff} disabled={save.isPending} onChange={(e) => save.mutate({ notify_staff: e.target.checked })} />
          Email staff about their tickets (assigned, SLA, customer reply)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" role="switch" checked={!!q.data.timesheet_reminders_enabled} disabled={save.isPending} onChange={(e) => save.mutate({ timesheet_reminders_enabled: e.target.checked })} />
          Remind staff who have not submitted last week's timesheet
        </label>
        <SaveStatus state={saveState(save)} error={save.error} />
      </div>
      <p className="mt-2 text-xs text-slate-500">Timesheet reminders go out once a week, from the start of business hours on Monday. Turning them on later in the week sends last week's reminders right away. Each person can opt out in their profile.</p>
      <ErrorMsg error={save.error} />
    </Card>
  );
}

export function OutlookSyncCard() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const isAdmin = me?.role === "admin";
  const q = useQuery({ queryKey: schedulingKeys.syncStatus(), queryFn: getCalendarSyncStatus, enabled: can(me, "schedule:read"), retry: false, refetchInterval: 60_000 });
  const save = useMutation({
    mutationFn: (outlook_sync_enabled: boolean) => api("/settings", { method: "PATCH", json: { outlook_sync_enabled } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: schedulingKeys.all });
      qc.invalidateQueries({ queryKey: ["lookup"] });
    },
  });
  if (!can(me, "schedule:read")) return null;
  const s = q.data;
  const now = new Date();
  return (
    <Card title="Outlook calendar sync" actions={<GuideButton title="Calendar setup guide" file="CALENDAR_SETUP.md" />}>
      <ErrorMsg error={q.error} />
      {q.isLoading && <p className="text-sm text-slate-500">Loading…</p>}
      {s && (
        <div className="space-y-2 text-sm">
          {isAdmin ? (
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex min-h-[44px] items-center gap-2">
                <input type="checkbox" className="h-5 w-5" checked={s.enabled} disabled={save.isPending} onChange={(e) => save.mutate(e.target.checked)} />
                Push appointments to techs' Outlook calendars and show their Outlook busy time on the dispatch board
              </label>
              <SaveStatus state={saveState(save)} error={save.error} />
            </div>
          ) : (
            <p>Outlook sync is <b>{s.enabled ? "on" : "off"}</b>. Only an admin can change this.</p>
          )}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
            <dt className="text-slate-500">Waiting to sync</dt><dd>{s.pending}</dd>
            <dt className="text-slate-500">Failed</dt><dd className={s.failed > 0 ? "font-semibold text-red-700" : ""}>{s.failed}</dd>
            <dt className="text-slate-500">Busy time updated</dt>
            <dd className={s.enabled && isStale(s.busy_fetched_at, now) ? "text-amber-800" : ""}>
              {s.busy_fetched_at ? `${ageMinutes(s.busy_fetched_at, now)} min ago` : "never"}
            </dd>
            <dt className="text-slate-500">Busy fetch errors</dt><dd>{s.busy_errors}</dd>
          </dl>
          <p className="text-xs text-slate-500">One way, PSA to Outlook. Needs the Exchange permission steps in the setup guide before it is switched on.</p>
        </div>
      )}
      <ErrorMsg error={save.error} />
    </Card>
  );
}

export function AppointmentEmailsCard() {
  const q = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings & { appointment_emails_enabled?: boolean }>("/settings") });
  const save = useSettingsPatch();
  if (!q.data) return null;
  return (
    <Card title="Appointment emails">
      <div className="flex flex-wrap items-center gap-3">
        <ClientEmailSwitch
          label="Send appointment emails"
          checked={q.data.appointment_emails_enabled === true}
          disabled={save.isPending}
          onChange={(appointment_emails_enabled) => save.mutate({ appointment_emails_enabled })}
          preview={<p className="mt-1 text-slate-700">The ticket contact gets a short email such as "Your appointment has been moved." with the ticket and the new time.</p>}
        />
        <SaveStatus state={saveState(save)} error={save.error} />
      </div>
      <p className="mt-2 text-xs text-slate-500">Email the ticket contact when a client-visible appointment is booked, moved or cancelled</p>
      <ErrorMsg error={save.error} />
    </Card>
  );
}

function StaffAlertsCard() {
  const q = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings>("/settings") });
  const [edit, setEdit] = useState<Partial<AppSettings>>({});
  const [bad, setBad] = useState("");
  const save = useSettingsPatch();
  if (!q.data) return null;
  const s = { ...q.data, ...edit };
  const upd = (p: Partial<AppSettings>) => { setBad(""); setEdit({ ...edit, ...p }); };
  const days = s.warranty_alert_days ?? [];
  return (
    <Card title="Staff alerts">
      <form
        className="space-y-3"
        aria-label="Staff alerts"
        onSubmit={(e) => {
          e.preventDefault();
          if (days.length < 1) return setBad("Add at least one alert day, for example 30 days.");
          save.mutate(edit, { onSuccess: () => setEdit({}) });
        }}
      >
        <p className="text-xs text-slate-500">These go to your team, never to clients.</p>
        <Field label="When a customer rates a ticket 1 or 2, email this address" hint="Leave empty for no email">
          <input className={inputCls} type="email" value={s.csat_alert_email ?? ""} onChange={(e) => upd({ csat_alert_email: e.target.value.trim() })} />
        </Field>
        <Field label="When warranties are about to end, email this address" hint="Leave empty for no email">
          <input className={inputCls} type="email" value={s.warranty_alert_email ?? ""} onChange={(e) => upd({ warranty_alert_email: e.target.value.trim() })} />
        </Field>
        <LeadDays label="Alert before a warranty ends" days={days} onChange={(warranty_alert_days) => upd({ warranty_alert_days })} />
        <p className="text-xs text-slate-500">Each device is listed once per alert day. Turning this on sends one email with every device already inside the window.</p>
        {bad && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{bad}</p>}
        <ErrorMsg error={save.error} />
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={save.isPending}>Save</Button>
          <SaveStatus state={saveState(save)} error={save.error} />
        </div>
      </form>
    </Card>
  );
}

const ACK_NAMES = ["ticket_number", "contact_name", "company", "subject"];

function EmailAutomationCard() {
  const q = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings>("/settings") });
  const [edit, setEdit] = useState<Partial<AppSettings>>({});
  const save = useSettingsPatch();
  if (!q.data) return null;
  const s = { ...q.data, ...edit };
  const upd = (p: Partial<AppSettings>) => setEdit({ ...edit, ...p });
  const now = (p: Partial<AppSettings>) => save.mutate(p);
  return (
    <Card title="Auto-acknowledgement and escalation">
      <form
        className="space-y-3"
        aria-label="Auto-acknowledgement and escalation"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate({ ...edit, escalation_email: edit.escalation_email ?? undefined }, { onSuccess: () => setEdit({}) });
        }}
      >
        <ClientEmailSwitch
          label="Email a confirmation when a known client emails in a new request"
          checked={s.auto_ack_enabled}
          disabled={save.isPending}
          onChange={(auto_ack_enabled) => now({ auto_ack_enabled })}
          preview={<EmailPreview subject={s.auto_ack_subject} body={s.auto_ack_body} />}
        />
        <p className="text-xs text-slate-500">Never sent to unknown senders, automated mail or replies; at most 3 per address per day; one per ticket. The subject always keeps the [#number] tag so replies thread.</p>
        <TemplateField label="Subject" names={ACK_NAMES} value={s.auto_ack_subject} onChange={(v) => upd({ auto_ack_subject: v })} />
        <TemplateField label="Message" names={ACK_NAMES} multiline value={s.auto_ack_body} onChange={(v) => upd({ auto_ack_body: v })} />
        <Field label="When a ticket breaches its SLA, email this address" hint="Leave empty for no email">
          <input className={inputCls} type="email" value={s.escalation_email ?? ""} onChange={(e) => upd({ escalation_email: e.target.value })} />
        </Field>
        {!s.escalation_email && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">SLA breaches are not emailed to anyone until an address is set.</p>}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={s.escalation_bump_priority} onChange={(e) => upd({ escalation_bump_priority: e.target.checked })} />
          Also raise the ticket's priority by one step
        </label>
        <p className="text-xs text-slate-500">Each ticket escalates once. Turning this on escalates tickets that are already breached.</p>
        <ClientEmailSwitch
          label="Email a satisfaction survey (1 to 5) when a ticket is first resolved"
          checked={s.csat_enabled}
          disabled={save.isPending}
          onChange={(csat_enabled) => now({ csat_enabled })}
          preview={<p className="mt-1 text-slate-700">The ticket's contact is asked to rate the ticket from 1 to 5. Each link works once and expires after 30 days.</p>}
        />
        <p className="text-xs text-slate-500">One survey per ticket, only to the ticket's contact at a known client. The customer confirms on a page, so mail scanners cannot answer for them.</p>
        <ErrorMsg error={save.error} />
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={save.isPending}>Save</Button>
          <SaveStatus state={saveState(save)} error={save.error} />
        </div>
      </form>
    </Card>
  );
}
