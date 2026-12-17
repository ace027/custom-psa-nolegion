import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AppSettings, Stage, api, crmApi } from "../../../api";
import PercentInput from "../../../components/PercentInput";
import SaveStatus from "../../../components/SaveStatus";
import SettingsList from "../../../components/SettingsList";
import StatusBadge from "../../../components/StatusBadge";
import { Button, Card, ErrorMsg, Field, inputCls } from "../../../ui";
import { saveState, useSettingsPatch } from "./TemplateField";

export default function SalesSettings() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight">Sales</h1>
      <RenewalCard />
      <StagesCard />
    </div>
  );
}

function RenewalCard() {
  const q = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings>("/settings") });
  const [days, setDays] = useState<number[] | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [bad, setBad] = useState("");
  const save = useSettingsPatch();
  const s = q.data;
  if (!s) return null;
  const shown = days ?? s.renewal_reminder_days ?? [];
  const addDay = () => {
    const n = Number(adding);
    if (!Number.isInteger(n) || n < 1 || n > 365) return setBad("Enter a whole number of days between 1 and 365.");
    if (shown.includes(n)) return setBad(`${n} days is already in the list.`);
    if (shown.length >= 5) return setBad("At most 5 reminders.");
    setBad("");
    setDays([...shown, n].sort((a, b) => b - a));
    setAdding(null);
  };
  return (
    <Card title="Renewal reminders">
      <form
        aria-label="Renewal reminders"
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (shown.length < 1) return setBad("Add at least one reminder day, for example 90 days.");
          setBad("");
          save.mutate({ renewal_reminder_days: shown, renewal_email: (email ?? s.renewal_email ?? "").trim() }, { onSuccess: () => { setDays(null); setEmail(null); } });
        }}
      >
        <div>
          <span className="mb-1 block text-sm font-medium text-slate-700">Remind before an agreement ends</span>
          <ul className="flex flex-wrap items-center gap-2">
            {shown.map((n) => (
              <li key={n} className="flex items-center gap-1 rounded-full border border-slate-300 py-0.5 pl-3 pr-1 text-sm">
                {n} days
                <button type="button" aria-label={`Remove ${n} days`} className="grid h-7 w-7 place-items-center rounded-full hover:bg-slate-100" onClick={() => setDays(shown.filter((d) => d !== n))}>×</button>
              </li>
            ))}
            <li>
              {adding === null ? (
                <button type="button" className="min-h-8 text-sm font-medium text-blue-700 hover:underline" onClick={() => setAdding("")}>+ Add</button>
              ) : (
                <span className="flex items-center gap-1">
                  <input aria-label="Days before the end" className={inputCls + " w-20"} inputMode="numeric" autoFocus value={adding} onChange={(e) => setAdding(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addDay(); } }} />
                  <Button type="button" variant="secondary" onClick={addDay}>Add day</Button>
                </span>
              )}
            </li>
          </ul>
        </div>
        <div className="max-w-sm">
          <Field label="Renewal reminder email" hint="Leave empty for no email">
            <input type="email" className={inputCls} value={email ?? s.renewal_email ?? ""} onChange={(e) => setEmail(e.target.value)} />
          </Field>
        </div>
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

type StageJson = { name?: string; position?: number; probability_bp?: number; kind?: Stage["kind"]; active?: boolean };
const KIND_TONE = { open: "info", won: "success", lost: "neutral" } as const;

function StagesCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["crm", "stages"], queryFn: crmApi.stages });
  const [kind, setKind] = useState<Stage["kind"]>("open");
  const [editing, setEditing] = useState<Stage | null>(null);
  const [bp, setBp] = useState(0);
  const refresh = () => qc.invalidateQueries({ queryKey: ["crm"] });
  const add = useMutation({ mutationFn: (j: StageJson & { name: string }) => crmApi.createStage(j), onSuccess: refresh });
  const patch = useMutation({ mutationFn: ({ id, json }: { id: number; json: StageJson }) => crmApi.updateStage(id, json), onSuccess: refresh });
  const move = useMutation({
    // shortcut: swaps the two positions; if both stages share a position nothing visibly moves. Upgrade if the server allows duplicates.
    mutationFn: ([a, b]: [Stage, Stage]) => Promise.all([crmApi.updateStage(a.id, { position: b.position }), crmApi.updateStage(b.id, { position: a.position })]),
    onSuccess: refresh,
  });
  const stages = [...(q.data ?? [])].sort((a, b) => a.position - b.position);
  const set = (st: Stage, json: StageJson) => patch.mutate({ id: st.id, json });
  const state = saveState({ isPending: patch.isPending || move.isPending, isError: patch.isError || move.isError, isSuccess: patch.isSuccess || move.isSuccess });
  return (
    <Card title="Sales pipeline stages">
      <SettingsList
        items={stages}
        getName={(st) => st.name}
        getKey={(st) => st.id}
        isArchived={(st) => !st.active}
        onRename={(st, name) => set(st, { name })}
        onArchive={(st) => set(st, { active: false })}
        onRestore={(st) => set(st, { active: true })}
        onAdd={(name) => add.mutate({ name, position: Math.max(0, ...stages.map((x) => x.position)) + 1, probability_bp: 5000, kind })}
        addLabel="Add stage"
        badges={(st) => (
          <>
            <span className="text-sm tabular-nums text-slate-700">{st.probability_bp / 100} %</span>
            <StatusBadge tone={KIND_TONE[st.kind]}>{st.kind[0].toUpperCase() + st.kind.slice(1)}</StatusBadge>
            <label className="flex min-h-8 items-center gap-1 text-sm">
              <input type="checkbox" role="switch" checked={st.active} onChange={(e) => set(st, { active: e.target.checked })} />
              Active
            </label>
          </>
        )}
        extraActions={(st) => {
          const i = stages.indexOf(st);
          return [
            { label: "Edit probability", onClick: () => { setEditing(st); setBp(st.probability_bp); } },
            ...(i > 0 ? [{ label: "Move up", onClick: () => move.mutate([st, stages[i - 1]]) }] : []),
            ...(i < stages.length - 1 ? [{ label: "Move down", onClick: () => move.mutate([st, stages[i + 1]]) }] : []),
          ];
        }}
      />
      {editing && (
        <form
          aria-label={`Probability of ${editing.name}`}
          className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-200 pt-3"
          onSubmit={(e) => { e.preventDefault(); set(editing, { probability_bp: bp }); setEditing(null); }}
        >
          <PercentInput label={`Probability of ${editing.name}`} value={bp} onChange={setBp} />
          <Button type="submit" disabled={bp > 10000}>Save</Button>
          <Button type="button" variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
        </form>
      )}
      <div className="mt-3 max-w-xs">
        <Field label="Kind of the next new stage" hint="Fixed once the stage is created.">
          <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as Stage["kind"])}>
            <option value="open">Open</option><option value="won">Won</option><option value="lost">Lost</option>
          </select>
        </Field>
      </div>
      <div className="mt-2"><SaveStatus state={state} error={patch.error ?? move.error} /></div>
      <ErrorMsg error={q.error ?? add.error ?? patch.error ?? move.error} />
      <p className="mt-2 text-xs text-slate-500">Archive a stage to hide its column; opportunities in it keep their stage.</p>
    </Card>
  );
}
