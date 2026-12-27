import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import ConfirmInline from "../components/ConfirmInline";
import DataTable, { Column, Sort } from "../components/DataTable";
import { ErrorState } from "../components/States";
import { fmtDateTime } from "../format";
import { Button, ErrorMsg, fmtBytes, inputCls } from "../ui";
import PickedPanel from "./PickedPanel";
import type { ToolCall, ToolProcess } from "./tools";

const EVERY_MS = 2000;
const VALUE: Record<string, (p: ToolProcess) => string | number> = {
  name: (p) => p.name.toLowerCase(),
  pid: (p) => p.pid,
  cpu: (p) => p.cpu_percent ?? -1,
  memory: (p) => p.memory_bytes ?? -1,
  user: (p) => (p.user ?? "").toLowerCase(),
};
// Ids are reused; the start time tells two processes with one id apart.
const idOf = (p: ToolProcess) => `${p.pid}:${p.started_at_ms}`;

export default function ProcessesTool({ sessionId, call }: { sessionId: string; call: ToolCall }) {
  const qc = useQueryClient();
  const key = ["rmm", "tools", sessionId, "processes"];
  const [find, setFind] = useState("");
  const [sort, setSort] = useState<Sort>({ key: "cpu", dir: "desc" });
  const [picked, setPicked] = useState<ToolProcess | null>(null);
  const [asking, setAsking] = useState<"one" | "tree" | null>(null);
  // Asked again two seconds after each answer, and not while the page is hidden.
  const q = useQuery({ queryKey: key, queryFn: () => call<ToolProcess[]>("processes.list"), retry: false, gcTime: 0, refetchInterval: (s) => (s.state.error ? false : EVERY_MS) });
  const end = useMutation({
    mutationFn: ({ p, tree }: { p: ToolProcess; tree: boolean }) => call("processes.end", { pid: p.pid, started_at_ms: p.started_at_ms, tree }),
    onSettled: () => { setAsking(null); return qc.invalidateQueries({ queryKey: key }); },
  });
  const pick = (p: ToolProcess | null) => { setPicked(p); setAsking(null); end.reset(); };
  const text = find.trim().toLowerCase();
  const value = VALUE[sort.key];
  const sign = sort.dir === "asc" ? 1 : -1;
  const rows = (q.data ?? [])
    .filter((p) => !text || p.name.toLowerCase().includes(text) || String(p.pid) === text || !!p.user?.toLowerCase().includes(text))
    .sort((a, b) => { const [x, y] = [value(a), value(b)]; return (x < y ? -sign : x > y ? sign : 0) || a.pid - b.pid; });
  const now = picked && q.data?.find((p) => idOf(p) === idOf(picked));
  const p = now || picked;
  const columns: Column<ToolProcess>[] = [
    { key: "name", header: "Process", sortable: true, cell: (r) => <button type="button" className="font-medium text-blue-700 hover:underline" title={r.path ?? r.name} onClick={() => pick(r)}>{r.name}</button> },
    { key: "pid", header: "Id", sortable: true, numeric: true, cell: (r) => r.pid },
    { key: "cpu", header: "CPU", sortable: true, numeric: true, cell: (r) => (r.cpu_percent == null ? "—" : `${r.cpu_percent.toFixed(1)} %`) },
    { key: "memory", header: "Memory", sortable: true, numeric: true, cell: (r) => fmtBytes(r.memory_bytes) },
    { key: "user", header: "User", sortable: true, cell: (r) => r.user ?? "—" },
  ];
  return (
    <div className="space-y-3">
      {p && (
        <PickedPanel key={idOf(p)} label={`${p.name} ${p.pid}`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 break-words">
              <h3 className="font-semibold">{p.name} ({p.pid})</h3>
              <p className="text-slate-600">
                {p.path ?? "Path not readable"}{p.started_at_ms != null && `, started ${fmtDateTime(new Date(p.started_at_ms).toISOString())}`}
              </p>
            </div>
            <Button type="button" variant="secondary" onClick={() => pick(null)}>Hide</Button>
          </div>
          {!now && q.data ? (
            <p role="status" className="text-slate-600">This process has ended.</p>
          ) : asking ? (
            <ConfirmInline
              danger
              prompt={asking === "tree" ? `End ${p.name} (${p.pid}) and every process it started?` : `End ${p.name} (${p.pid})?`}
              summary="Unsaved work in it is lost."
              confirmLabel={asking === "tree" ? "End all" : "End process"}
              onConfirm={() => end.mutate({ p, tree: asking === "tree" })}
              onCancel={() => setAsking(null)}
            />
          ) : p.started_at_ms == null ? (
            <p className="text-slate-600">The device does not say when it started, so it cannot be ended from here.</p>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button type="button" variant="danger" className="min-h-11 sm:min-h-0" disabled={end.isPending} onClick={() => setAsking("one")}>End process</Button>
              <Button type="button" variant="danger" className="min-h-11 sm:min-h-0" disabled={end.isPending} onClick={() => setAsking("tree")}>End with everything it started</Button>
            </div>
          )}
          {end.isPending && <p role="status" className="text-slate-600">Waiting for the device…</p>}
          <ErrorMsg error={end.error} />
        </PickedPanel>
      )}
      <input type="search" aria-label="Find a process" placeholder="Find by name, id or user" className={inputCls} value={find} onChange={(e) => setFind(e.target.value)} />
      {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <DataTable caption="Processes" columns={columns} rows={rows} rowKey={idOf} sort={sort} onSort={setSort} loading={q.isLoading} empty="No process matches." />
      )}
    </div>
  );
}
