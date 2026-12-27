import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AppSettings, ReminderStage, api } from "../api";
import SaveStatus from "../components/SaveStatus";
import { Button, Card, ErrorMsg, Field, inputCls } from "../ui";
import TemplateField, { ClientEmailSwitch, EmailPreview, saveState, useSettingsPatch } from "./admin/settings/TemplateField";

const REMINDER_NAMES = ["client", "company", "contact_name", "invoice_list", "invoice_count", "total_due", "oldest_days_late", "as_of", "overdue_total", "credit"];
const INVOICE_NAMES = ["client", "company", "contact_name", "invoice_number", "invoice_total", "due_date"];

const daysPastDue = (n: number) => `${n} ${n === 1 ? "day" : "days"} past due`;

/** One settings card: a client-email switch that saves at once, template fields and one always-visible Save. */
function EmailCard({
  title, intro, switchKey, switchLabel, subjectKey, bodyKey, names, extra, preview,
}: {
  title: string; intro?: string; switchKey: keyof AppSettings; switchLabel: string;
  preview?: React.ReactNode; subjectKey?: keyof AppSettings; bodyKey?: keyof AppSettings; names: string[]; extra?: (s: AppSettings, set: (p: Partial<AppSettings>) => void) => React.ReactNode;
}) {
  const settings = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings>("/settings") });
  const [edit, setEdit] = useState<Partial<AppSettings>>({});
  const save = useSettingsPatch();
  const base = settings.data;
  if (!base) return null;
  const s = { ...base, ...edit };
  const set = (p: Partial<AppSettings>) => setEdit({ ...edit, ...p });
  return (
    <Card title={title}>
      <form
        className="space-y-3"
        aria-label={title}
        onSubmit={(e) => { e.preventDefault(); save.mutate(edit, { onSuccess: () => setEdit({}) }); }}
      >
        {intro && <p className="text-sm text-slate-600">{intro}</p>}
        <ClientEmailSwitch
          label={switchLabel}
          checked={s[switchKey] as boolean}
          disabled={save.isPending}
          onChange={(on) => save.mutate({ [switchKey]: on })}
          preview={subjectKey && bodyKey ? <EmailPreview subject={s[subjectKey] as string} body={s[bodyKey] as string} /> : preview ?? <SchedulePreview />}
        />
        {extra?.(s, set)}
        {subjectKey && <TemplateField label={`${title} subject`} names={names} value={s[subjectKey] as string} onChange={(v) => set({ [subjectKey]: v })} />}
        {bodyKey && <TemplateField label={`${title} body`} names={names} multiline rows={6} value={s[bodyKey] as string} onChange={(v) => set({ [bodyKey]: v })} />}
        <ErrorMsg error={save.error} />
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={save.isPending}>Save</Button>
          <SaveStatus state={saveState(save)} error={save.error} />
        </div>
      </form>
    </Card>
  );
}

function SchedulePreview() {
  const stages = useQuery({ queryKey: ["reminder-stages"], queryFn: () => api<ReminderStage[]>("/billing/reminder-stages") });
  const st = stages.data?.find((x) => x.enabled);
  return st ? <EmailPreview subject={st.subject} body={st.body} /> : <p className="mt-1 text-slate-700">No reminder stage is on yet.</p>;
}

export function InvoiceEmailCard() {
  return (
    <EmailCard
      title="Invoice email" switchKey="auto_prepare_invoice_emails" switchLabel="Prepare an invoice email when an invoice is finalized"
      subjectKey="invoice_email_subject" bodyKey="invoice_email_body" names={INVOICE_NAMES}
    />
  );
}

export function StatementsCard() {
  return (
    <EmailCard
      title="Statements" switchKey="auto_prepare_statements" switchLabel="Prepare statements monthly"
      subjectKey="statement_subject" bodyKey="statement_body" names={REMINDER_NAMES}
    />
  );
}

/** The master switch: each client must also be opted in on its own billing card. */
export function AutoSendCard() {
  return (
    <EmailCard
      title="Automatic sending" switchKey="auto_send_billing_emails" switchLabel="Send prepared emails automatically to opted-in clients" names={[]}
      preview="Only clients you opted in, and only emails prepared from now on."
      intro="Off by default. When on, invoice emails, reminders and statements prepared from then on go out by themselves after the wait below, but only for clients you opt in (client → Billing). Until then you can edit, dismiss or send them on Billing → Client emails; an edit or refresh restarts the wait. An email whose balance changed, or that you prepared by hand, still waits for you."
      extra={(s, set) => (
        <div className="w-64">
          <Field label="Hours to wait before sending (1 to 168)">
            <input className={inputCls} type="number" min={1} max={168} required value={s.auto_send_delay_hours} onChange={(e) => set({ auto_send_delay_hours: Number(e.target.value) })} />
          </Field>
        </div>
      )}
    />
  );
}

export default function RemindersCard() {
  const stages = useQuery({ queryKey: ["reminder-stages"], queryFn: () => api<ReminderStage[]>("/billing/reminder-stages") });
  return (
    <EmailCard
      title="Payment reminders" switchKey="auto_prepare_reminders" switchLabel="Prepare reminders daily" names={REMINDER_NAMES}
      intro="The worker prepares notices and a person approves each one on Billing → Reminders, unless automatic sending is on for that client. Each stage is issued at most once per invoice."
      extra={(s, set) => (
        <>
          <div className="w-64">
            <Field label="Minimum days between reminders to a client">
              <input className={inputCls} type="number" min={0} max={90} value={s.reminder_min_gap_days} onChange={(e) => set({ reminder_min_gap_days: Number(e.target.value) })} />
            </Field>
          </div>
          <h3 className="pt-2 text-sm font-medium">Reminder schedule</h3>
          {stages.data?.map((st) => <StageEditor key={st.id} st={st} />)}
        </>
      )}
    />
  );
}

function StageEditor({ st }: { st: ReminderStage }) {
  const qc = useQueryClient();
  const [e, setE] = useState<Partial<ReminderStage>>({});
  const save = useMutation({
    mutationFn: () => api(`/billing/reminder-stages/${st.id}`, { method: "PATCH", json: e }),
    onSuccess: () => { setE({}); qc.invalidateQueries({ queryKey: ["reminder-stages"] }); },
  });
  const v = { ...st, ...e };
  return (
    <details className="rounded border border-slate-200 p-2 text-sm">
      <summary className="cursor-pointer">{v.name} · {daysPastDue(v.days_past_due)}{v.enabled ? "" : " (off)"}</summary>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <Field label="Name"><input className={inputCls} value={v.name} onChange={(x) => setE({ ...e, name: x.target.value })} /></Field>
        <Field label="Days past due"><input className={inputCls} type="number" min={0} max={365} value={v.days_past_due} onChange={(x) => setE({ ...e, days_past_due: Number(x.target.value) })} /></Field>
        <label className="flex items-end gap-2 pb-2"><input type="checkbox" checked={v.enabled} onChange={(x) => setE({ ...e, enabled: x.target.checked })} />Enabled</label>
        <div className="sm:col-span-3"><TemplateField label={`Subject for ${v.name}`} names={REMINDER_NAMES} value={v.subject} onChange={(x) => setE({ ...e, subject: x })} /></div>
        <div className="sm:col-span-3"><TemplateField label={`Body for ${v.name}`} names={REMINDER_NAMES} multiline rows={8} value={v.body} onChange={(x) => setE({ ...e, body: x })} /></div>
      </div>
      <ErrorMsg error={save.error} />
      <div className="mt-2 flex items-center gap-3">
        <Button type="button" disabled={save.isPending || Object.keys(e).length === 0} onClick={() => save.mutate()}>Save stage</Button>
        <SaveStatus state={saveState(save)} error={save.error} />
      </div>
    </details>
  );
}
