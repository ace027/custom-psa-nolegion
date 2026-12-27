import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormEvent, useState } from "react";
import { RiskAcceptance, SecurityFinding, api, securityCheckText } from "../api";
import Panel from "../components/Panel";
import { useToast } from "../components/Toast";
import { Button, ErrorMsg, Field, inputCls } from "../ui";
import useBusinessToday from "../useBusinessToday";

const DEFAULT_DAYS = 90;
const MAX_DAYS = 366; // the server's limit
const plusDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);

/** Accept one device's problem until a date. It stays listed, but leaves the counts. */
export default function AcceptRiskForm({ finding, onClose }: { finding: SecurityFinding; onClose: () => void }) {
  const today = useBusinessToday();
  const qc = useQueryClient();
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState(() => plusDays(today, DEFAULT_DAYS));
  const [tried, setTried] = useState(false);
  const reasonError = reason.trim().length < 3 ? "Say why this is acceptable." : undefined;
  const untilError = !until || until < today || until > plusDays(today, MAX_DAYS) ? "Pick a date from today to one year ahead." : undefined;
  const save = useMutation({
    mutationFn: () => api<RiskAcceptance>("/security/accepted-risks", { method: "POST", json: { asset_id: finding.asset_id, check: finding.check, reason, expires_on: until } }),
    onSuccess: () => {
      toast({ message: `Risk accepted for ${finding.asset_name}` });
      onClose();
      return qc.invalidateQueries({ queryKey: ["security"] });
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!reasonError && !untilError) save.mutate();
  };
  return (
    <Panel title={`Accept risk: ${securityCheckText(finding.check)} on ${finding.asset_name}`} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-3">
        <p className="text-sm text-slate-600">The problem stays listed but is no longer counted. It counts again after the end date.</p>
        <Field label="Reason" required error={tried && reasonError}>
          <input className={inputCls} value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <Field label="Accept until" required error={tried && untilError}>
          <input type="date" className={inputCls} value={until} min={today} max={plusDays(today, MAX_DAYS)} onChange={(e) => setUntil(e.target.value)} />
        </Field>
        {save.error && <ErrorMsg error={save.error} />}
        <Button type="submit" disabled={save.isPending}>Accept risk</Button>
      </form>
    </Panel>
  );
}
