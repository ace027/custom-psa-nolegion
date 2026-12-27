import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CustomFieldDef, Organization, Page, Ticket, api } from "../api";
import { CustomFieldInputs, FieldValues, fieldError } from "../components/CustomFields";
import { ErrorState, Skeleton } from "../components/States";
import { useLookups } from "../lookups";
import { Button, ErrorMsg, Field, inputCls } from "../ui";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])';

/** Modal form; a full-screen sheet on phones. Esc closes, Tab stays inside, focus returns on close. */
export default function NewTicketDialog({ open, onClose, defaultOrganizationId }: { open: boolean; onClose: () => void; defaultOrganizationId?: number }) {
  if (!open) return null;
  return <Dialog onClose={onClose} defaultOrganizationId={defaultOrganizationId} />;
}

function Dialog({ onClose, defaultOrganizationId }: { onClose: () => void; defaultOrganizationId?: number }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [nt, setNt] = useState({ organization_id: defaultOrganizationId ? String(defaultOrganizationId) : "", subject: "", description: "", type_id: "" });
  const [values, setValues] = useState<FieldValues>({});
  const [submitted, setSubmitted] = useState(false);
  const orgs = useQuery({
    queryKey: ["orgs", "", false],
    queryFn: () => api<Page<Organization>>("/organizations?limit=200&include_archived=false&q="),
  });
  const { ticketTypes } = useLookups();
  const fields = useQuery({
    queryKey: ["type-fields", nt.type_id],
    enabled: !!nt.type_id,
    queryFn: () => api<CustomFieldDef[]>(`/ticket-types/${nt.type_id}/fields`),
  });
  const defs = nt.type_id ? fields.data ?? [] : [];
  const create = useMutation({
    mutationFn: () =>
      api<Ticket>("/tickets", {
        method: "POST",
        json: {
          organization_id: Number(nt.organization_id), subject: nt.subject.trim(), description: nt.description || null,
          ...(nt.type_id && { type_id: Number(nt.type_id), custom_values: values }),
        },
      }),
    onSuccess: (t) => {
      qc.invalidateQueries({ queryKey: ["tickets"] });
      nav(`/tickets/${t.id}`);
    },
  });

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("select, input, textarea")?.focus();
    return () => back?.focus?.();
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== "Tab" || !ref.current) return;
    const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const [first, last] = [items[0], items[items.length - 1]];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const errors = {
    organization_id: nt.organization_id ? undefined : "Choose a client.",
    subject: nt.subject.trim() ? undefined : "Enter a subject.",
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!errors.organization_id && !errors.subject && !defs.some((d) => fieldError(d, values[d.id]))) create.mutate();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 sm:grid sm:place-items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        className="h-full w-full overflow-y-auto bg-surface p-5 sm:h-auto sm:max-h-[90vh] sm:max-w-lg sm:rounded-xl sm:border sm:border-slate-200 sm:shadow-card"
      >
        <h2 id={titleId} className="mb-3 text-lg font-semibold">New ticket</h2>
        <form className="space-y-3" noValidate onSubmit={submit}>
          <Field label="Client" required error={submitted && errors.organization_id}>
            <select className={inputCls} value={nt.organization_id} onChange={(e) => setNt({ ...nt, organization_id: e.target.value })}>
              <option value="">Select…</option>
              {orgs.data?.items.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </Field>
          <Field label="Subject" required error={submitted && errors.subject}>
            <input className={inputCls} value={nt.subject} onChange={(e) => setNt({ ...nt, subject: e.target.value })} />
          </Field>
          <Field label="Description">
            <textarea className={inputCls} rows={5} value={nt.description} onChange={(e) => setNt({ ...nt, description: e.target.value })} />
          </Field>
          {ticketTypes.length > 0 && (
            <Field label="Type">
              <select className={inputCls} value={nt.type_id} onChange={(e) => { setNt({ ...nt, type_id: e.target.value }); setValues({}); }}>
                <option value="">None</option>
                {ticketTypes.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </Field>
          )}
          {fields.isLoading && <Skeleton lines={2} />}
          <ErrorState error={fields.error} onRetry={() => fields.refetch()} />
          <CustomFieldInputs defs={defs} values={values} onChange={setValues} showErrors={submitted} />
          <ErrorMsg error={create.error} />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={create.isPending || fields.isLoading}>Create ticket</Button>
          </div>
        </form>
      </div>
    </div>
  );
}
