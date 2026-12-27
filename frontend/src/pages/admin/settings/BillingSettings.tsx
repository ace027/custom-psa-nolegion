import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AppSettings, Lookup, api } from "../../../api";
import SaveStatus from "../../../components/SaveStatus";
import SettingsList from "../../../components/SettingsList";
import MoneyInput from "../../../components/MoneyInput";
import LateFeesCard from "../../LateFeesCard";
import RemindersCard, { AutoSendCard, InvoiceEmailCard, StatementsCard } from "../../RemindersCard";
import { Button, Card, ErrorMsg } from "../../../ui";
import { saveState, useSettingsPatch } from "./TemplateField";

export default function BillingSettings() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight">Billing</h1>
      <InvoiceEmailCard />
      <RemindersCard />
      <StatementsCard />
      <AutoSendCard />
      <LateFeesCard />
      <CategoryList title="Internal time categories" path="time-categories" />
      <MileageCard />
      <CategoryList title="Expense categories" path="expense-categories" />
    </div>
  );
}

function CategoryList({ title, path }: { title: string; path: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["cfg", path], queryFn: () => api<Lookup[]>(`/${path}?include_archived=true`) });
  const done = () => {
    qc.invalidateQueries({ queryKey: ["cfg", path] });
    qc.invalidateQueries({ queryKey: ["lookup"] });
  };
  const act = useMutation({
    mutationFn: (r: { url: string; method: string; json?: object }) => api(r.url, { method: r.method, json: r.json }),
    onSuccess: done,
  });
  const post = (url: string, json?: object) => act.mutate({ url: `/${path}${url}`, method: "POST", json });
  return (
    <Card title={title}>
      <SettingsList
        items={q.data ?? []}
        getName={(c) => c.name}
        getKey={(c) => c.id}
        isArchived={(c) => !!c.archived_at}
        onRename={(c, name) => act.mutate({ url: `/${path}/${c.id}`, method: "PATCH", json: { name } })}
        onArchive={(c) => post(`/${c.id}/archive`)}
        onRestore={(c) => post(`/${c.id}/unarchive`)}
        onAdd={(name) => post("", { name })}
        addLabel={`Add to ${title.toLowerCase()}`}
      />
      <ErrorMsg error={q.error ?? act.error} />
    </Card>
  );
}

/** "$0.675" -> 68: whole cents, half up, without floating point. null when it is not an amount. */
export function mileageCents(text: string): number | null {
  const m = /^\$?\s*(\d*)(?:\.(\d*))?$/.exec(text.trim());
  if (!m || (!m[1] && !m[2])) return null;
  const frac = (m[2] ?? "").padEnd(3, "0");
  return Number(m[1] || "0") * 100 + Number(frac.slice(0, 2)) + (Number(frac[2]) >= 5 ? 1 : 0);
}

function MileageCard() {
  const q = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings>("/settings") });
  const [text, setText] = useState<string | null>(null);
  const save = useSettingsPatch();
  if (!q.data) return null;
  const shown = text ?? (q.data.mileage_rate_cents / 100).toFixed(2);
  const cents = mileageCents(shown);
  return (
    <Card title="Mileage rate">
      <form
        aria-label="Mileage rate"
        onSubmit={(e) => {
          e.preventDefault();
          if (cents !== null) save.mutate({ mileage_rate_cents: cents }, { onSuccess: () => setText(null) });
        }}
      >
        <p className="mb-2 text-sm text-slate-600">Each trip copies the rate when it is entered, so changing it never rewrites old trips. Amounts are rounded to whole cents.</p>
        <div className="flex items-end gap-2">
          <MoneyInput label="Mileage rate" value={shown} onChange={setText} error={cents === null ? "Enter an amount like 0.67" : undefined} />
          <span className="pb-2 text-sm text-slate-600">/ mile</span>
        </div>
        {(cents === null || cents === 0) && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Mileage cannot be entered until a rate is set.</p>}
        <ErrorMsg error={save.error} />
        <div className="mt-2 flex items-center gap-3">
          <Button type="submit" disabled={cents === null || save.isPending}>Save</Button>
          <SaveStatus state={saveState(save)} error={save.error} />
        </div>
      </form>
    </Card>
  );
}
