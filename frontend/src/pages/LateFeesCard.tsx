import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { AppSettings, api } from "../api";
import MoneyInput from "../components/MoneyInput";
import PercentInput from "../components/PercentInput";
import SaveStatus from "../components/SaveStatus";
import { money, parseMoney } from "../money";
import { Button, Card, ErrorMsg, Field, inputCls } from "../ui";
import { saveState, useSettingsPatch } from "./admin/settings/TemplateField";

export default function LateFeesCard() {
  const settings = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings>("/settings") });
  const s = settings.data;
  const [pct, setPct] = useState<number | null>(null);
  const [flat, setFlat] = useState<string | null>(null);
  const [grace, setGrace] = useState<string | null>(null);
  const [cap, setCap] = useState<string | null>(null);
  const save = useSettingsPatch();
  if (!s) return null;
  const bp = pct ?? s.late_fee_percent_bp;
  const flatText = flat ?? money(s.late_fee_flat_cents).replace("$", "");
  const flatCents = parseMoney(flatText);
  const flatBad = flatCents === null || flatCents < 0;
  const submit = () => {
    const json: Partial<AppSettings> = {};
    if (pct !== null) json.late_fee_percent_bp = pct;
    if (flat !== null && !flatBad) json.late_fee_flat_cents = flatCents;
    if (grace !== null) json.late_fee_grace_days = Number(grace);
    if (cap !== null) json.late_fee_max_per_invoice = Number(cap);
    save.mutate(json, { onSuccess: () => { setPct(null); setFlat(null); setGrace(null); setCap(null); } });
  };
  return (
    <Card title="Late fees">
      <form aria-label="Late fees" onSubmit={(e) => { e.preventDefault(); if (!flatBad) submit(); }}>
        <p className="mb-2 text-sm text-slate-600">
          Nothing is charged by itself. Turn late fees on per client (client page → Billing), then review and approve fees on Billing → Late fees.
          An approved fee is added as a charge on the client&apos;s next invoice. Fees never compound: earlier late-fee lines are left out of the amount a new fee is based on.
        </p>
        <div className="grid gap-3 sm:grid-cols-4">
          <PercentInput label="Percent of balance" value={bp} onChange={setPct} />
          <MoneyInput label="Flat fee" value={flatText} onChange={setFlat} error={flatBad ? "Enter a valid flat fee" : undefined} />
          <Field label="Grace days after due date"><input className={inputCls} type="number" min={0} max={365} value={grace ?? s.late_fee_grace_days} onChange={(e) => setGrace(e.target.value)} /></Field>
          <Field label="Most fees per invoice"><input className={inputCls} type="number" min={1} max={12} value={cap ?? s.late_fee_max_per_invoice} onChange={(e) => setCap(e.target.value)} /></Field>
        </div>
        {bp === 0 && flatCents === 0 && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Late fees are off until a percent or fee is set.</p>}
        <ErrorMsg error={save.error} />
        <div className="mt-2 flex items-center gap-3">
          <Button type="submit" disabled={save.isPending}>Save</Button>
          <SaveStatus state={saveState(save)} error={save.error} />
        </div>
      </form>
    </Card>
  );
}
