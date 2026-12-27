import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import ConfirmInline from "../components/ConfirmInline";
import DataTable, { Column } from "../components/DataTable";
import { ErrorState } from "../components/States";
import StatusBadge, { Tone } from "../components/StatusBadge";
import { Button, ErrorMsg, Field, inputCls } from "../ui";
import PickedPanel from "./PickedPanel";
import type { ServiceState, StartType, ToolCall, ToolService } from "./tools";

const STATE: Record<ServiceState, { label: string; tone: Tone }> = {
  running: { label: "Running", tone: "success" },
  stopped: { label: "Stopped", tone: "neutral" },
  paused: { label: "Paused", tone: "warning" },
  start_pending: { label: "Starting", tone: "info" },
  stop_pending: { label: "Stopping", tone: "info" },
  pause_pending: { label: "Pausing", tone: "info" },
  continue_pending: { label: "Resuming", tone: "info" },
};
const START: Record<StartType, string> = { automatic: "Automatic", automatic_delayed: "Automatic (delayed)", manual: "Manual", disabled: "Disabled" };
const VERB = { start: "Start", stop: "Stop", restart: "Restart" } as const;
type Change = { op: keyof typeof VERB | "set_start_type"; name: string; start_type?: StartType };

export default function ServicesTool({ sessionId, call }: { sessionId: string; call: ToolCall }) {
  const qc = useQueryClient();
  const key = ["rmm", "tools", sessionId, "services"];
  const [find, setFind] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [startType, setStartType] = useState<StartType | "">("");
  const [asking, setAsking] = useState<"stop" | "restart" | null>(null);
  const q = useQuery({ queryKey: key, queryFn: () => call<ToolService[]>("services.list"), retry: false, gcTime: 0 });
  const change = useMutation({
    mutationFn: ({ op, ...params }: Change) => call(`services.${op}`, params),
    onSettled: () => { setAsking(null); setStartType(""); return qc.invalidateQueries({ queryKey: key }); },
  });
  const pick = (name: string | null) => { setPicked(name); setStartType(""); setAsking(null); change.reset(); };
  const text = find.trim().toLowerCase();
  const rows = (q.data ?? []).filter((s) => !text || s.name.toLowerCase().includes(text) || s.display_name.toLowerCase().includes(text));
  const s = q.data?.find((x) => x.name === picked);
  const run = (op: Change["op"], start_type?: StartType) => change.mutate({ op, name: s!.name, start_type });
  const type = startType || s?.start_type || "";
  const columns: Column<ToolService>[] = [
    { key: "name", header: "Service", cell: (r) => <button type="button" title={r.display_name} className="font-medium text-blue-700 hover:underline" onClick={() => pick(r.name)}>{r.display_name || r.name}</button> },
    { key: "state", header: "Status", cell: (r) => <StatusBadge tone={STATE[r.status]?.tone ?? "neutral"}>{STATE[r.status]?.label ?? r.status}</StatusBadge> },
    { key: "start", header: "Starts", cell: (r) => (r.start_type ? START[r.start_type] : "—") },
    { key: "account", header: "Runs as", cell: (r) => r.account ?? "—" },
    { key: "short", header: "Name", cell: (r) => r.name },
  ];
  return (
    <div className="space-y-3">
      {s && (
        <PickedPanel key={s.name} label={s.display_name}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="font-semibold">{s.display_name} <StatusBadge tone={STATE[s.status]?.tone ?? "neutral"}>{STATE[s.status]?.label ?? s.status}</StatusBadge></h3>
              {s.description && <p className="text-slate-600">{s.description}</p>}
            </div>
            <Button type="button" variant="secondary" onClick={() => pick(null)}>Hide</Button>
          </div>
          {asking ? (
            <ConfirmInline danger prompt={`${VERB[asking]} ${s.display_name}?`} summary="Whatever uses this service on the device is interrupted." confirmLabel={VERB[asking]} onConfirm={() => run(asking)} onCancel={() => setAsking(null)} />
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              {s.status === "stopped"
                ? <Button type="button" className="min-h-11 sm:min-h-0" disabled={change.isPending || s.start_type === "disabled"} title={s.start_type === "disabled" ? "Change how it starts first" : undefined} onClick={() => run("start")}>Start</Button>
                : (
                  <>
                    <Button type="button" variant="danger" className="min-h-11 sm:min-h-0" disabled={change.isPending} onClick={() => setAsking("stop")}>Stop</Button>
                    <Button type="button" variant="danger" className="min-h-11 sm:min-h-0" disabled={change.isPending} onClick={() => setAsking("restart")}>Restart</Button>
                  </>
                )}
              <Field label="Starts">
                <select className={inputCls} disabled={change.isPending} value={type} onChange={(e) => setStartType(e.target.value as StartType)}>
                  {!type && <option value="">Unknown</option>}
                  {(Object.keys(START) as StartType[]).map((k) => <option key={k} value={k}>{START[k]}</option>)}
                </select>
              </Field>
              <Button type="button" variant="secondary" className="min-h-11 sm:min-h-0" disabled={change.isPending || !startType || startType === s.start_type} title={startType && startType !== s.start_type ? undefined : "Choose another way to start first"} onClick={() => run("set_start_type", startType as StartType)}>Save</Button>
            </div>
          )}
          {change.isPending && <p role="status" className="text-slate-600">Waiting for the device…</p>}
          <ErrorMsg error={change.error} />
        </PickedPanel>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <input type="search" aria-label="Find a service" placeholder="Find a service" className={inputCls} value={find} onChange={(e) => setFind(e.target.value)} />
        <Button type="button" variant="secondary" className="min-h-11 sm:min-h-0" disabled={q.isFetching} onClick={() => q.refetch()}>Refresh</Button>
      </div>
      {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <DataTable caption="Services" columns={columns} rows={rows} rowKey={(r) => r.name} loading={q.isLoading} empty="No service matches." />
      )}
    </div>
  );
}
