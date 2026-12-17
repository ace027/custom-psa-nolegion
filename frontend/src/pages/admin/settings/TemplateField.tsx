import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { api } from "../../../api";
import ConfirmInline from "../../../components/ConfirmInline";
import { SaveState } from "../../../components/SaveStatus";
import { inputCls } from "../../../ui";

/** Sample values for every placeholder the server fills in, used by previews. */
export const SAMPLE: Record<string, string> = {
  ticket_number: "10012", contact_name: "Pat Payer", company: "Acme Corp", client: "Acme Corp", subject: "Printer is offline",
  invoice_number: "10012", invoice_total: "$100.00", due_date: "2026-10-01", invoice_list: "#10012  $100.00  due 2026-10-01",
  invoice_count: "1", total_due: "$100.00", oldest_days_late: "14", as_of: "2026-10-15", overdue_total: "$100.00", credit: "$0.00",
};

/** Replaces {{x}} and {x} with the sample value; unknown names are left as typed. */
export function renderPreview(text: string, sample: Record<string, string>): string {
  return text.replace(/\{\{\s*(\w+)\s*\}\}|\{(\w+)\}/g, (m, a, b) => sample[a ?? b] ?? m);
}

/** Full-width input or textarea with chips that insert {{name}} at the cursor. */
export default function TemplateField({
  label, value, onChange, names, multiline, rows = 5,
}: {
  label: string; value: string; onChange: (v: string) => void; names: string[]; multiline?: boolean; rows?: number;
}) {
  const id = useId();
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const insert = (name: string) => {
    const el = ref.current;
    const tag = `{{${name}}}`;
    const at = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? at;
    onChange(value.slice(0, at) + tag + value.slice(end));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + tag.length, at + tag.length); });
  };
  return (
    <div className="text-sm">
      <label htmlFor={id} className="mb-1 block font-medium text-slate-700">{label}</label>
      {multiline
        ? <textarea id={id} ref={ref} className={inputCls} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} />
        : <input id={id} ref={ref} className={inputCls} value={value} onChange={(e) => onChange(e.target.value)} />}
      <div className="mt-1 flex flex-wrap gap-1" role="group" aria-label={`Insert into ${label}`}>
        {names.map((n) => (
          <button key={n} type="button" onClick={() => insert(n)} className="min-h-8 rounded-full border border-slate-300 px-2 text-xs text-slate-700 hover:bg-slate-100">
            {`{{${n}}}`}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The subject and body as a client would read them, with sample values. */
export function EmailPreview({ subject, body }: { subject: string; body: string }) {
  return (
    <div className="mt-1 space-y-1 text-slate-700">
      <p>Subject: <b>{renderPreview(subject, SAMPLE)}</b></p>
      <pre className="whitespace-pre-wrap font-sans">{renderPreview(body, SAMPLE)}</pre>
      <p className="text-slate-500">Sample values are shown; real emails use the client's own details.</p>
    </div>
  );
}

/** Switch for an email that goes to clients: turning it off saves at once, turning it on asks first and shows what clients get. */
export function ClientEmailSwitch({
  label, checked, disabled, onChange, preview,
}: {
  label: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void; preview: React.ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox" role="switch" checked={checked} disabled={disabled}
          onChange={(e) => (e.target.checked ? setAsking(true) : (setAsking(false), onChange(false)))}
        />
        {label}
      </label>
      {asking && (
        <ConfirmInline
          prompt="Turn this on? Clients will be emailed."
          summary={preview}
          confirmLabel="Turn on"
          onConfirm={() => { setAsking(false); onChange(true); }}
          onCancel={() => setAsking(false)}
        />
      )}
    </div>
  );
}

/** PATCH /settings; refreshes the shared settings query. */
export function useSettingsPatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (json: object) => api("/settings", { method: "PATCH", json }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lookup"] }),
  });
}

export const saveState = (m: { isPending: boolean; isError: boolean; isSuccess: boolean }): SaveState =>
  m.isPending ? "saving" : m.isError ? "error" : m.isSuccess ? "saved" : "idle";
