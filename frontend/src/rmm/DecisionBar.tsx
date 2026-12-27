import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { fmtDate, isoDateIn } from "../format";
import { Button, ErrorMsg, Field, inputCls } from "../ui";
import { rmmPut } from "./api";
import { MAX_DECISIONS, type ClientUpdate, type DecisionChoice } from "./patching";
import RmmErrorBanner, { isRmmError } from "./RmmErrorBanner";

const DONE: Record<DecisionChoice, string> = { approved: "Approved", declined: "Declined", deferred: "Deferred", none: "Took back the decision on" };
const count = (n: number) => `${n} ${n === 1 ? "update" : "updates"}`;

/** Decides on the picked updates for a whole client. The RMM takes all of them or none. */
export default function DecisionBar({ clientId, clientName, picked, onDone }: { clientId: string; clientName: string; picked: ClientUpdate[]; onDone: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<"declined" | "deferred" | null>(null);
  const [until, setUntil] = useState("");
  const [note, setNote] = useState("");
  const decide = useMutation({
    mutationFn: (decision: DecisionChoice) =>
      rmmPut<unknown>(`clients/${encodeURIComponent(clientId)}/update-decisions`, {
        updates: picked.map(({ source, key }) => ({ source, key })),
        decision,
        ...(decision === "deferred" && { defer_until: new Date(`${until}T00:00`).toISOString() }),
        ...((decision === "deferred" || decision === "declined") && note.trim() && { note: note.trim() }),
      }).then(() => picked.length),
    onSuccess: () => {
      setForm(null);
      setNote("");
      setUntil("");
      onDone();
      return qc.invalidateQueries({ queryKey: ["rmm", "patching"] });
    },
  });
  const inDays = (n: number) => isoDateIn(undefined, new Date(Date.now() + n * 86_400_000));
  const tomorrow = inDays(1);
  const last = inDays(365); // the RMM takes a year at most
  const over = picked.length > MAX_DECISIONS;
  const off = picked.length === 0 || over || decide.isPending;
  const why = over ? `Pick at most ${MAX_DECISIONS} updates` : picked.length === 0 ? "Pick updates first" : undefined;
  const badDate = form === "deferred" && (until < tomorrow || until > last);

  return (
    <section aria-label="Decide" className="space-y-3 rounded-lg border border-slate-200 bg-surface p-3 text-sm">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <p className="sm:mr-auto" aria-live="polite">{count(picked.length)} picked{over && <span className="text-red-700">. Pick at most {MAX_DECISIONS} at once.</span>}</p>
        <Button type="button" className="min-h-11 sm:min-h-0" disabled={off} title={why} onClick={() => decide.mutate("approved")}>Approve</Button>
        <Button type="button" variant="secondary" className="min-h-11 sm:min-h-0" disabled={off} title={why} aria-expanded={form === "deferred"} onClick={() => setForm("deferred")}>Defer…</Button>
        <Button type="button" variant="secondary" className="min-h-11 sm:min-h-0" disabled={off} title={why} aria-expanded={form === "declined"} onClick={() => setForm("declined")}>Decline…</Button>
        <Button type="button" variant="secondary" className="min-h-11 sm:min-h-0" disabled={off} title={why} onClick={() => decide.mutate("none")}>Take back decision</Button>
      </div>
      {form && picked.length > 0 && (
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (!badDate) decide.mutate(form); }}>
          {form === "deferred" && (
            <Field label="Defer until" required hint={until && !badDate ? `Waits for a decision again on ${fmtDate(until)}.` : "From tomorrow to a year from now."}>
              <input type="date" className={inputCls} min={tomorrow} max={last} value={until} onChange={(e) => setUntil(e.target.value)} />
            </Field>
          )}
          <Field label="Note" hint="Shown to other technicians.">
            <input className={inputCls} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex flex-col gap-2 sm:col-span-2 sm:flex-row">
            <Button type="submit" className="min-h-11 sm:min-h-0" disabled={off || badDate} title={badDate ? "Choose a date first" : why}>{form === "deferred" ? "Defer" : "Decline"} {count(picked.length)}</Button>
            <Button type="button" variant="secondary" className="min-h-11 sm:min-h-0" onClick={() => setForm(null)}>Cancel</Button>
          </div>
        </form>
      )}
      <RmmErrorBanner error={decide.error} />
      {decide.error && !isRmmError(decide.error) && <ErrorMsg error={decide.error} />}
      {decide.isSuccess && picked.length === 0 && <p role="status" className="text-green-800">{DONE[decide.variables]} {count(decide.data)} for {clientName}.</p>}
    </section>
  );
}
