import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, Ticket, TicketRmmRun, listTicketRmmRuns } from "../api";
import { can, useMe } from "../auth";
import StatusBadge, { Tone } from "../components/StatusBadge";
import { fmtDateTime } from "../format";
import ActionDialog from "../rmm/ActionDialog";
import RmmErrorBanner, { isRmmError } from "../rmm/RmmErrorBanner";
import { Button, Card, ErrorMsg } from "../ui";

const TONE: Record<string, Tone> = { queued: "info", succeeded: "success", failed: "danger", rolled_back: "warning", rejected: "danger", expired: "neutral" };
const label = (s: string) => { const t = s.replace("_", " "); return t[0].toUpperCase() + t.slice(1); };
const POLL_MS = 10_000;

export default function TicketRmmRunsCard({ ticket: t }: { ticket: Ticket }) {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const key = ["ticket-rmm-runs", t.id];
  const runs = useQuery({
    queryKey: key,
    queryFn: () => listTicketRmmRuns(t.id),
    enabled: can(me, "rmm:view"),
    // Keep polling while any run is unfinished.
    refetchInterval: (q) => (q.state.data?.some((r) => !r.finished_at) ? POLL_MS : false),
  });
  if (!can(me, "rmm:view")) return null;
  const items: TicketRmmRun[] = runs.data ?? [];
  const noDevice = runs.error instanceof ApiError && runs.error.status === 409;
  return (
    <Card title="RMM actions" actions={can(me, "rmm:act") && !noDevice ? <Button variant="secondary" onClick={() => setOpen(true)}>Run action</Button> : undefined}>
      <RmmErrorBanner error={runs.error} />
      {noDevice ? (
        <p className="text-sm text-slate-600">This ticket has no RMM device.</p>
      ) : (
        <>
          {runs.error && !isRmmError(runs.error) && <ErrorMsg error={runs.error} />}
          {runs.data && items.length === 0 && <p className="text-sm text-slate-500">No RMM actions have been run from this ticket.</p>}
          <ul className="divide-y divide-slate-100">
            {items.map((r) => (
              <li key={r.id} className="space-y-0.5 py-2 text-sm">
                <p className="flex flex-wrap items-center gap-2">
                  <b className="font-medium">{r.title}</b>
                  <StatusBadge tone={TONE[r.status] ?? "neutral"}>{label(r.status)}</StatusBadge>
                </p>
                <p className="text-slate-600">
                  Started by {r.started_by ?? "unknown"} on {fmtDateTime(r.created_at)}
                  {r.finished_at && <>, finished {fmtDateTime(r.finished_at)}</>}
                </p>
                {r.reason && <p className="break-words text-slate-600 [overflow-wrap:anywhere]">Reason: {r.reason}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
      {open && (
        <ActionDialog
          mode="ticket"
          ticketId={t.id}
          onClose={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            for (const k of [key, ["time", t.id], ["notes", t.id]]) qc.invalidateQueries({ queryKey: k });
          }}
        />
      )}
    </Card>
  );
}
