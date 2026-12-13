import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Timer, api } from "../api";
import { Button, ErrorMsg } from "../ui";

export const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};

/** The running timer: a compact pill in the sticky header so it is never forgotten. Tapping it
 *  opens the full bar. Only start and stop are announced; the clock itself is aria-hidden. */
export default function TimerBar() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["timer"], queryFn: () => api<Timer | null>("/timer") });
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  const [announce, setAnnounce] = useState("");
  const timer = q.data && typeof q.data === "object" && "started_at" in q.data ? q.data : null;
  const running = !!timer;
  const wasRunning = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);
  useEffect(() => {
    if (!q.isSuccess) return;
    if (wasRunning.current !== undefined && wasRunning.current !== running) setAnnounce(running ? "Timer started" : "Timer stopped");
    wasRunning.current = running;
    if (!running) setOpen(false);
  }, [q.isSuccess, running]);
  const done = () => {
    qc.invalidateQueries({ queryKey: ["timer"] });
    qc.invalidateQueries({ queryKey: ["time"] });
    qc.invalidateQueries({ queryKey: ["timesheet"] });
  };
  const stop = useMutation({ mutationFn: () => api("/timer/stop", { method: "POST" }), onSuccess: done });
  const discard = useMutation({ mutationFn: () => api("/timer", { method: "DELETE" }), onSuccess: done });
  const live = <p role="status" className="sr-only">{announce}</p>;
  if (!timer) return live;
  const elapsed = (now - new Date(timer.started_at).getTime()) / 1000;
  return (
    <>
      {live}
      <div role="status" aria-label="Running timer" className="flex shrink-0 items-center gap-1 rounded-full border border-blue-300 bg-blue-50 py-0.5 pl-1 pr-1 text-xs text-blue-900">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="timer-panel"
          aria-label="Timer details"
          className="flex min-h-8 items-center gap-1.5 rounded-full px-2 hover:bg-blue-100"
          onClick={() => setOpen((o) => !o)}
        >
          <span aria-hidden className="h-2 w-2 rounded-full bg-red-600" />
          <b aria-hidden className="tabular-nums">{clock(elapsed)}</b>
          {timer.ticket_id && (
            <span>
              #{timer.ticket_number}
              <span className="sr-only"> {timer.ticket_subject}</span>
            </span>
          )}
        </button>
        <Button onClick={() => stop.mutate()} disabled={stop.isPending}>Stop</Button>
      </div>
      {(open || stop.error || discard.error) && (
        <div id="timer-panel" className="absolute inset-x-0 top-full flex flex-wrap items-center gap-3 border-b border-blue-300 bg-blue-50 px-4 py-2 text-sm text-blue-900 md:px-8">
          <span>
            {timer.ticket_id ? <Link className="underline" to={`/tickets/${timer.ticket_id}`}>#{timer.ticket_number} {timer.ticket_subject}</Link> : timer.category_name}
            {timer.note && <span className="text-blue-700"> — {timer.note}</span>}
          </span>
          <Button variant="secondary" onClick={() => { if (window.confirm("Discard this timer without saving any time?")) discard.mutate(); }}>Discard</Button>
          <ErrorMsg error={stop.error ?? discard.error} />
        </div>
      )}
    </>
  );
}
