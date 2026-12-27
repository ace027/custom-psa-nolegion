import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import TimezoneSelect from "../components/TimezoneSelect";
import { fmtDuration } from "../format";
import { Button, ErrorMsg, Field, inputCls } from "../ui";
import { rmmPut } from "./api";
import NumberInput from "./NumberInput";
import { CLASS_LABEL, DAYS, DURATIONS, MAX_AFTER_DAYS, type PatchPolicyInput } from "./patching";
import RmmErrorBanner, { isRmmError } from "./RmmErrorBanner";

function Checks({ legend, hint, error, options, value, onChange }: {
  legend: string;
  hint?: string;
  error?: string;
  options: [string, string][];
  value: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <fieldset className="min-w-0 text-sm sm:col-span-2">
      <legend className="font-medium text-slate-700">{legend}</legend>
      <div className="flex flex-wrap gap-x-4">
        {options.map(([v, label]) => (
          <label key={v} className="flex min-h-11 items-center gap-2 sm:min-h-9">
            <input type="checkbox" checked={value.includes(v)} onChange={(e) => onChange(options.map(([o]) => o).filter((o) => (o === v ? e.target.checked : value.includes(o))))} />
            {label}
          </label>
        ))}
      </div>
      {(error || hint) && <p role={error ? "alert" : undefined} className={`text-xs ${error ? "text-red-700" : "text-slate-500"}`}>{error ?? hint}</p>}
    </fieldset>
  );
}

/** One schedule of a client or of one of its sites. Saving replaces the one that was there. */
export default function ScheduleForm({ clientId, place, start, confirmed, onClose }: { clientId: string; place: string; start: PatchPolicyInput; confirmed: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [p, setP] = useState(start);
  const [after, setAfter] = useState<number | null>(start.auto_after_days);
  const [apps, setApps] = useState(start.auto_apps.join("\n"));
  const [tried, setTried] = useState(false);
  const set = (patch: Partial<PatchPolicyInput>) => setP({ ...p, ...patch });
  const errors = {
    days: p.days.length === 0 ? "Choose at least one day." : undefined,
    start: /^\d\d:\d\d$/.test(p.start_time) ? undefined : "Enter a time.",
    after: after != null && Number.isSafeInteger(after) && after >= 0 && after <= MAX_AFTER_DAYS ? undefined : `Enter a whole number from 0 to ${MAX_AFTER_DAYS}.`,
  };
  const save = useMutation({
    mutationFn: () =>
      rmmPut<unknown>(`clients/${encodeURIComponent(clientId)}/patch-policies`, {
        ...p, auto_after_days: after, auto_apps: [...new Set(apps.split("\n").map((a) => a.trim()).filter(Boolean))],
      }),
    onSuccess: () => { onClose(); return qc.invalidateQueries({ queryKey: ["rmm", "patching"] }); },
  });
  const show = (e?: string) => (tried ? e : undefined);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!Object.values(errors).some(Boolean)) save.mutate();
  };
  const enabledHint = confirmed
    ? (p.enabled ? "This schedule is installing. Changes count right away." : "Off stops new installations. Once it is on again, an admin has to start installing again.")
    : p.site_id ? "Off keeps this site out of the client's schedule and its automatic approvals." : "While it is off, nothing installs or is approved on its own.";
  return (
    <form noValidate aria-label={`Schedule for ${place}`} className="space-y-3 rounded-xl border border-slate-200 bg-surface p-4" onSubmit={submit}>
      <h2 className="font-semibold">Schedule for {place}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Schedule is" hint={enabledHint}>
          <select className={inputCls} value={String(p.enabled)} onChange={(e) => set({ enabled: e.target.value === "true" })}>
            <option value="false">Off</option>
            <option value="true">On</option>
          </select>
        </Field>
        <Field label="Restarts" hint="Only inside the time below, with a warning to people signed in.">
          <select className={inputCls} value={p.restart} onChange={(e) => set({ restart: e.target.value as PatchPolicyInput["restart"] })}>
            <option value="never">Never restart</option>
            <option value="if_needed">Restart if an update needs it</option>
          </select>
        </Field>
        <Checks legend="Days" error={show(errors.days)} options={DAYS.map((d, i) => [String(i + 1), d])} value={p.days.map(String)} onChange={(d) => set({ days: d.map(Number) })} />
        <Field label="Starts at" required error={show(errors.start)}>
          <input type="time" className={inputCls} value={p.start_time} onChange={(e) => set({ start_time: e.target.value })} />
        </Field>
        <Field label="Lasts">
          <select className={inputCls} value={p.duration_minutes} onChange={(e) => set({ duration_minutes: Number(e.target.value) })}>
            {[...new Set([...DURATIONS, p.duration_minutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{fmtDuration(m)}</option>)}
          </select>
        </Field>
        <div className="sm:col-span-2"><TimezoneSelect value={p.timezone} onChange={(timezone) => set({ timezone })} /></div>
        <Checks
          legend="Approve these on their own"
          hint="Leave all empty to approve every Windows update by hand. A declined or deferred update is never approved this way."
          options={Object.entries(CLASS_LABEL).filter(([k]) => k !== "app")}
          value={p.auto_classifications}
          onChange={(auto_classifications) => set({ auto_classifications })}
        />
        <Field label="Days to wait first" error={show(errors.after)} hint="Counted from the release of the update.">
          <NumberInput value={after} onChange={setAfter} />
        </Field>
        {p.winget_enabled !== undefined && (
          <Field label="App updates (unproven)" hint="Uses winget, which Microsoft does not support under the account the agent runs as. While this is off, no app updates are looked for or installed.">
            <select className={inputCls} value={String(p.winget_enabled)} onChange={(e) => set({ winget_enabled: e.target.value === "true" })}>
              <option value="false">Off</option>
              <option value="true">On</option>
            </select>
          </Field>
        )}
        <Field label="Apps to keep up to date" hint="Winget package ids, one per line, such as Google.Chrome. Every new version is approved.">
          <textarea className={inputCls} rows={4} value={apps} onChange={(e) => setApps(e.target.value)} />
        </Field>
      </div>
      <RmmErrorBanner error={save.error} />
      {save.error && !isRmmError(save.error) && <ErrorMsg error={save.error} />}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" className="min-h-11 sm:min-h-0" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save schedule"}</Button>
        <Button type="button" variant="secondary" className="min-h-11 sm:min-h-0" onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}
