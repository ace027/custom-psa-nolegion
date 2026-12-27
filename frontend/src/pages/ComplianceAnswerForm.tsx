import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormEvent, useState } from "react";
import { COMPLIANCE_LABEL, ComplianceControl, ComplianceStatus, api } from "../api";
import Panel from "../components/Panel";
import { useToast } from "../components/Toast";
import { Button, ErrorMsg, Field, inputCls } from "../ui";

/** One requirement's answer. Met needs evidence, and not applicable needs a reason. */
export default function ComplianceAnswerForm({ orgId, control, onClose }: { orgId: string; control: ComplianceControl; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [status, setStatus] = useState<ComplianceStatus | "">(control.status ?? "");
  const [owner, setOwner] = useState(control.owner);
  const [evidence, setEvidence] = useState(control.evidence);
  const [note, setNote] = useState(control.note);
  const [tried, setTried] = useState(false);
  const statusError = !status && !control.status ? "Pick an answer." : undefined;
  const evidenceError = status === "met" && !evidence.trim() ? "Say what shows that this is met." : undefined;
  const noteError = status === "not_applicable" && !note.trim() ? "Say why this does not apply." : undefined;
  const save = useMutation({
    mutationFn: () => api(`/security/assessment/${control.control}`, { method: "PUT", json: { organization_id: Number(orgId), status: status || null, owner, evidence, note } }),
    onSuccess: () => {
      toast({ message: status ? `${control.control} saved` : `${control.control} is not assessed again` });
      onClose();
      return qc.invalidateQueries({ queryKey: ["security", "assessment", orgId] });
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!statusError && !evidenceError && !noteError) save.mutate();
  };
  return (
    <Panel title={`Answer ${control.control}`} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-3">
        <p className="text-sm text-slate-600">{control.text}.</p>
        <Field label="Answer" required error={tried && statusError}>
          <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as ComplianceStatus | "")}>
            <option value="">Not assessed</option>
            {Object.entries(COMPLIANCE_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </Field>
        {status && (
          <>
            <Field label="Evidence" required={status === "met"} error={tried && evidenceError}>
              <textarea className={inputCls} rows={3} maxLength={4000} value={evidence} onChange={(e) => setEvidence(e.target.value)} placeholder="A policy, a setting, or a link to where it is kept" />
            </Field>
            <Field label="Note" required={status === "not_applicable"} error={tried && noteError}>
              <textarea className={inputCls} rows={2} maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <Field label="Who looks after it">
              <input className={inputCls} maxLength={200} value={owner} onChange={(e) => setOwner(e.target.value)} />
            </Field>
          </>
        )}
        {!status && control.status && <p className="text-sm text-slate-600">Saving takes the answer back. The audit log keeps it.</p>}
        <ErrorMsg error={save.error} />
        <Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button>
      </form>
    </Panel>
  );
}
