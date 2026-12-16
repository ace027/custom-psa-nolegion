import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormEvent, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Opportunity, Organization, Stage, api, crmApi } from "../../api";
import { can, useMe } from "../../auth";
import ConfirmInline from "../../components/ConfirmInline";
import MoneyInput from "../../components/MoneyInput";
import PageHeader from "../../components/PageHeader";
import Panel from "../../components/Panel";
import { EmptyState, Skeleton } from "../../components/States";
import { useToast } from "../../components/Toast";
import usePhone from "../../components/usePhone";
import { money, parseMoney } from "../../money";
import { Button, ErrorMsg, Field, inputCls } from "../../ui";
import { DropMenu, SALES_TABS, fmtDay } from "./Sales";

/**
 * Moving one deal to another stage. Lost asks for a reason and Won asks to confirm, both in the page;
 * a Won move then offers Undo in a toast. Shared by the Pipeline cards and the opportunity header.
 */
export function useStageMove(o: Opportunity) {
  const qc = useQueryClient();
  const toast = useToast();
  const [pending, setPending] = useState<Stage | null>(null);
  const [reason, setReason] = useState("");
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["crm"] });
  const move = useMutation({
    mutationFn: ({ stage, why }: { stage: Stage; why?: string }) => crmApi.moveStage(o.id, stage.id, why),
    onSuccess: async (_x, { stage }) => {
      const back = o.stage_id;
      setPending(null);
      setReason("");
      await refresh();
      if (stage.kind === "won")
        toast({
          message: `“${o.name}” marked won`,
          undo: () => crmApi.moveStage(o.id, back).then(refresh, (e: Error) => toast({ message: `Could not undo: ${e.message}` })),
        });
    },
  });
  const pick = (stage: Stage) => {
    if (stage.id === o.stage_id) return;
    move.reset();
    setReason("");
    if (stage.kind === "open") {
      setPending(null);
      move.mutate({ stage });
    } else setPending(stage);
  };
  const cancel = () => {
    setPending(null);
    move.reset();
    setTimeout(() => buttonRef.current?.focus(), 0);
  };
  const lost = pending?.kind === "lost";
  const panel = (
    <>
      {pending && (
        <ConfirmInline
          prompt={lost ? `Why was “${o.name}” lost?` : `Mark “${o.name}” as won? It counts in this month's forecast.`}
          confirmLabel={lost ? "Mark lost" : "Mark won"}
          danger={lost}
          onConfirm={() => move.mutate({ stage: pending, why: lost ? reason.trim() : undefined })}
          onCancel={cancel}
          reason={lost ? { label: "Lost reason", value: reason, onChange: setReason, required: true } : undefined}
        />
      )}
      <ErrorMsg error={move.error} />
    </>
  );
  return { pick, panel, busy: move.isPending, buttonRef };
}

/** Compact "Move to ▾" menu listing every other active stage. */
export function MoveButton({ o, stages, mv }: { o: Opportunity; stages: Stage[]; mv: ReturnType<typeof useStageMove> }) {
  return (
    <DropMenu
      srLabel={`stage for ${o.name}`}
      disabled={mv.busy}
      buttonRef={mv.buttonRef}
      items={stages.filter((s) => s.active && s.id !== o.stage_id).map((s) => ({ label: s.name, onSelect: () => mv.pick(s) }))}
    >
      Move to <span aria-hidden="true">▾</span>
    </DropMenu>
  );
}

function OppCard({ o, stages, write }: { o: Opportunity; stages: Stage[]; write: boolean }) {
  const mv = useStageMove(o);
  return (
    <li className={`${mv.busy ? "opacity-60 " : ""}space-y-2 rounded-lg border border-slate-200 bg-surface p-2 text-sm shadow-card`}>
      <div>
        <Link className="font-medium text-blue-700 hover:underline" to={`/crm/opportunities/${o.id}`}>{o.name}</Link>
        <div className="text-xs text-slate-600">{o.organization_name}</div>
        <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-600">
          <span>{o.monthly_cents === null ? "—" : `${money(o.monthly_cents)}/mo`}</span>
          <span>{o.expected_close_date ? `Close ${fmtDay(o.expected_close_date)}` : "No close date"}</span>
          <span>{o.owner_name ?? "Unowned"}</span>
        </div>
      </div>
      {write && <MoveButton o={o} stages={stages} mv={mv} />}
      {write && mv.panel}
    </li>
  );
}

function NewOpportunity({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const orgs = useQuery({ queryKey: ["orgs-all"], queryFn: () => api<Organization[] | { items: Organization[] }>("/organizations") });
  const list = (Array.isArray(orgs.data) ? orgs.data : orgs.data?.items ?? []).filter((x) => !x.archived_at);
  const [org, setOrg] = useState("");
  const [name, setName] = useState("");
  const [monthly, setMonthly] = useState("");
  const [bad, setBad] = useState("");
  const add = useMutation({
    mutationFn: (cents: number) => crmApi.createOpportunity({ organization_id: Number(org), name: name.trim(), monthly_cents: cents }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["crm"] }); toast({ message: "Opportunity created" }); onClose(); },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const cents = parseMoney(monthly);
    if (cents === null || cents < 0) return setBad("Enter the monthly amount, for example 1500.00.");
    setBad("");
    add.mutate(cents);
  };
  return (
    <Panel title="New opportunity" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-3">
        <Field label="Client" required>
          <select className={inputCls} required value={org} onChange={(e) => setOrg(e.target.value)}>
            <option value="">Choose a client…</option>
            {list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </Field>
        <Field label="Name" required><input className={inputCls} required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <MoneyInput label="Monthly value" value={monthly} onChange={setMonthly} error={bad} />
        <div className="space-y-2 sm:col-span-3">
          <ErrorMsg error={add.error} />
          <Button type="submit" disabled={add.isPending || !org || !name.trim()}>Create opportunity</Button>
        </div>
      </form>
    </Panel>
  );
}

export default function Pipeline() {
  const { data: me } = useMe();
  const write = can(me, "crm:write");
  const phone = usePhone();
  const stages = useQuery({ queryKey: ["crm", "stages"], queryFn: crmApi.stages });
  const opps = useQuery({ queryKey: ["crm", "opportunities"], queryFn: () => crmApi.opportunities() });
  const [adding, setAdding] = useState(false);
  const [closed, setClosed] = useState<"won" | "lost" | null>(null);
  const [laneId, setLaneId] = useState<number | null>(null);
  const all = opps.data ?? [];
  const sorted = [...(stages.data ?? [])].sort((a, b) => a.position - b.position);
  // Open lanes: active stages, plus a deactivated one that still holds deals, so none vanish.
  const lanes = sorted.filter((s) => s.kind === "open" && (s.active || all.some((o) => o.stage_id === s.id)));
  const lane = lanes.find((l) => l.id === laneId) ?? lanes[0];
  const shown = phone && lane ? [lane] : lanes;
  const closedDeals = (k: "won" | "lost") => all.filter((o) => o.stage_kind === k);
  const loading = stages.isLoading || opps.isLoading;
  const newBtn = write ? <Button onClick={() => setAdding(true)}>New opportunity</Button> : undefined;
  const count = (s: Stage) => all.filter((o) => o.stage_id === s.id).length;
  return (
    <div className="space-y-3">
      <PageHeader title="Pipeline" tabs={SALES_TABS} actions={newBtn} />
      {write && adding && <NewOpportunity onClose={() => setAdding(false)} />}
      <ErrorMsg error={stages.error ?? opps.error} />
      {loading && <Skeleton lines={4} />}
      {stages.data && lanes.length === 0 && <EmptyState message="No pipeline stages are set up. An admin can add them in Settings." />}
      {lanes.length > 0 && !opps.isLoading && all.length === 0 && (
        <EmptyState message="No opportunities yet. Convert a lead or add one from a client page." action={write && !adding ? <Button variant="secondary" onClick={() => setAdding(true)}>New opportunity</Button> : undefined} />
      )}
      {!loading && lanes.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {phone && lane && (
              <label className="flex items-center gap-2 text-sm font-medium">
                Stage
                <select className={inputCls} value={lane.id} onChange={(e) => setLaneId(Number(e.target.value))}>
                  {lanes.map((s) => <option key={s.id} value={s.id}>{s.name} ({count(s)})</option>)}
                </select>
              </label>
            )}
            <span className="flex-1" />
            {(["won", "lost"] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={closed === k}
                onClick={() => setClosed(closed === k ? null : k)}
                className={`rounded-full border px-3 py-1 text-sm font-medium ${closed === k ? "border-blue-600 bg-blue-50" : "border-slate-300 bg-surface hover:bg-slate-100"}`}
              >
                {k === "won" ? "Won" : "Lost"}: {closedDeals(k).length}
              </button>
            ))}
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {shown.map((col) => {
              const items = all.filter((o) => o.stage_id === col.id);
              // A withheld (null) amount is left out of the lane total.
              const total = items.reduce((n, o) => n + (o.monthly_cents ?? 0), 0);
              return (
                <section key={col.id} aria-label={col.name} className="w-full shrink-0 rounded-xl border border-slate-200 bg-surface p-2 md:w-72">
                  <h2 className="mb-2 px-1 text-sm font-semibold text-slate-700">
                    {col.name}{col.active ? "" : " (inactive)"} ({items.length})
                    <span className="block text-xs font-normal text-slate-500">{money(total)}/mo</span>
                  </h2>
                  <ul className="space-y-2">
                    {items.map((o) => <OppCard key={o.id} o={o} stages={sorted} write={write} />)}
                  </ul>
                </section>
              );
            })}
          </div>
          {closed && (
            <section aria-label={closed === "won" ? "Won opportunities" : "Lost opportunities"} className="rounded-xl border border-slate-200 bg-surface p-3">
              <h2 className="mb-2 text-sm font-semibold">{closed === "won" ? "Won" : "Lost"}</h2>
              {closedDeals(closed).length === 0 ? (
                <p className="text-sm text-slate-500">None yet.</p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {closedDeals(closed).map((o) => (
                    <li key={o.id}>
                      <Link className="text-blue-700 hover:underline" to={`/crm/opportunities/${o.id}`}>{o.name}</Link>
                      <span className="text-slate-600"> · {o.organization_name} · {o.monthly_cents === null ? "—" : `${money(o.monthly_cents)}/mo`}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
