import { useQuery } from "@tanstack/react-query";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { useEffect, useId, useRef, useState } from "react";
import { ApiError } from "../api";
import { Button, ErrorMsg, Field, inputCls } from "../ui";
import { fetchRecording, isSize, parseCast, saveRecording, type Cast } from "./asciicast";
import RmmErrorBanner, { isRmmError } from "./RmmErrorBanner";
import { useDialog } from "./ShellDialog";

const SPEEDS = [1, 2, 4, 8];
const TICK_MS = 50;

const clock = (s: number): string => {
  const n = Math.floor(s);
  const h = Math.floor(n / 3600);
  const mm = String(Math.floor(n / 60) % 60);
  const ss = String(n % 60).padStart(2, "0");
  return h ? `${h}:${mm.padStart(2, "0")}:${ss}` : `${mm}:${ss}`;
};

/** The box can be shorter than the recorded terminal: keep the cursor row in view. */
function follow(term: Terminal): void {
  const box = term.element?.parentElement;
  if (!box) return;
  const row = term.element!.offsetHeight / term.rows;
  const bottom = (term.buffer.active.cursorY + 1) * row;
  box.scrollTop = Math.min(Math.max(box.scrollTop, bottom - box.clientHeight), bottom - row);
}

/** Writes events[from..] up to `time` and returns the next index. Resizes are queued behind the output before them. `done` runs once xterm has parsed it all. */
function writeUpTo(term: Terminal, { events }: Cast, from: number, time: number, done?: () => void): number {
  let out = "";
  let i = from;
  for (; i < events.length && events[i].t <= time; i++) {
    const e = events[i];
    if (e.type === "o") {
      out += e.data;
      continue;
    }
    const [cols, rows] = e.data.split("x").map(Number);
    if (!isSize(cols) || !isSize(rows)) continue;
    term.write(out, () => term.resize(cols, rows));
    out = "";
  }
  term.write(out, () => {
    follow(term);
    done?.();
  });
  return i;
}

function Playback({ cast }: { cast: Cast }) {
  const host = useRef<HTMLDivElement>(null);
  const term = useRef<Terminal | null>(null);
  const next = useRef(0);
  const pos = useRef(0);
  const replaying = useRef(false);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  // One replay in flight at a time: queueing one per slider event overflows xterm's write buffer.
  const replay = (to: number) => {
    const t = term.current!;
    replaying.current = true;
    // Both queued, not called directly: output still waiting in xterm's buffer must not land after the reset.
    t.write("", () => t.resize(cast.cols, cast.rows));
    t.write("\x1bc"); // full reset
    next.current = writeUpTo(t, cast, 0, to, () => {
      replaying.current = false;
      if (term.current === t && pos.current !== to) replay(pos.current); // the slider moved meanwhile
    });
  };

  const seek = (to: number) => {
    pos.current = to;
    setTime(to);
    if (!replaying.current) replay(to);
  };

  useEffect(() => {
    const t = new Terminal({ cols: cast.cols, rows: cast.rows, disableStdin: true, fontSize: 14 });
    t.open(host.current!);
    // Read-only: keys are left to the dialog (Escape, Tab) instead of the terminal.
    t.attachCustomKeyEventHandler(() => false);
    if (t.textarea) t.textarea.tabIndex = -1;
    term.current = t;
    pos.current = 0;
    replaying.current = false;
    next.current = writeUpTo(t, cast, 0, 0);
    return () => {
      term.current = null;
      t.dispose();
    };
  }, [cast]);

  useEffect(() => {
    if (!playing) return;
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      if (replaying.current) {
        last = now; // playback waits for the replay
        return;
      }
      const to = Math.min(pos.current + ((now - last) / 1000) * speed, cast.duration);
      last = now;
      next.current = writeUpTo(term.current!, cast, next.current, to);
      pos.current = to;
      setTime(to);
      if (to >= cast.duration) setPlaying(false);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [playing, speed, cast]);

  const toggle = () => {
    if (!playing && pos.current >= cast.duration) seek(0);
    setPlaying(!playing);
  };

  return (
    <div className="space-y-3">
      <div ref={host} role="group" aria-label="Recorded terminal" tabIndex={0} className="max-h-[50vh] overflow-auto rounded-lg bg-black p-1" />
      {cast.events.length === 0 && <p role="status" className="text-sm text-slate-700">The recording has no output.</p>}
      <input
        type="range"
        className="w-full accent-blue-600"
        aria-label="Position"
        aria-valuetext={`${clock(time)} of ${clock(cast.duration)}`}
        min={0}
        max={cast.duration}
        step="any"
        value={time}
        onChange={(e) => seek(Number(e.target.value))}
      />
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex items-center gap-3">
          <Button type="button" disabled={cast.duration === 0} onClick={toggle}>{playing ? "Pause" : "Play"}</Button>
          <span className="text-sm tabular-nums text-slate-700">{clock(time)} / {clock(cast.duration)}</span>
        </div>
        <div className="w-24">
          <Field label="Speed">
            <select className={inputCls} value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
              {SPEEDS.map((s) => <option key={s} value={s}>{s}x</option>)}
            </select>
          </Field>
        </div>
      </div>
      <p className="text-xs text-slate-500">Pauses longer than 3 s are shortened.</p>
    </div>
  );
}

export default function RecordingPlayer({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const onKeyDown = useDialog(ref, onClose, "button");
  // Fetched once per opening: every fetch is audited by the RMM.
  const file = useQuery({
    queryKey: ["recording", sessionId],
    queryFn: async () => {
      const blob = await fetchRecording(sessionId);
      try {
        return { blob, cast: parseCast(await blob.text()), problem: null };
      } catch (problem) {
        return { blob, cast: null, problem }; // still downloadable
      }
    },
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  });
  const missing = file.error instanceof ApiError && file.error.status === 404 && !isRmmError(file.error);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 sm:grid sm:place-items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        className="h-full w-full overflow-y-auto bg-surface p-5 sm:h-auto sm:max-h-[90vh] sm:max-w-4xl sm:rounded-xl sm:border sm:border-slate-200 sm:shadow-card"
      >
        <div className="mb-3 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-semibold">Recording</h2>
            <p className="break-all text-sm text-slate-500">Session {sessionId}</p>
          </div>
          <Button type="button" variant="secondary" onClick={onClose}>Close</Button>
        </div>
        {file.isLoading && <p role="status" className="text-sm text-slate-700">Loading the recording…</p>}
        {missing ? <p role="alert" className="text-sm text-red-700">No recording was found for this session.</p> : (
          <>
            <RmmErrorBanner error={file.error} />
            {file.error && !isRmmError(file.error) && <ErrorMsg error={file.error} />}
          </>
        )}
        {file.data && (
          <>
            {file.data.cast ? <Playback cast={file.data.cast} /> : <ErrorMsg error={file.data.problem} />}
            <Button type="button" variant="secondary" className="mt-3" onClick={() => saveRecording(sessionId, file.data.blob)}>Download</Button>
          </>
        )}
      </div>
    </div>
  );
}
