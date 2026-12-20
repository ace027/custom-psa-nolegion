import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../ui";

const CLOSE_REASON: Record<string, string> = { unknown_tech: "the device doesn't trust you yet; techlist not updated" };

const SLOW_MS = 20_000;

type Status ={ state: "connecting" } | { state: "connected" } | { state: "disconnected"; reason: string };

/**
 * Terminal on the RMM shell relay (custom-rmm rmm-api relay.rs): binary frames carry terminal bytes both
 * ways; text frames are JSON control, {"type":"resize","cols","rows"} from us and {"type":"exit","code"} or
 * {"type":"closed","reason"} from the RMM. The ticket in wsUrl is the only credential; no auth header.
 */
export default function RmmShell({ wsBase, wsUrl, sessionId, onClose }: { wsBase: string; wsUrl: string; sessionId: string; onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const sock = useRef<WebSocket | null>(null);
  const hintId = useId();
  const [slow, setSlow] = useState(false);
  const [status, setStatus] = useState<Status>({ state: "connecting" });

  useEffect(() => {
    const term = new Terminal({ cursorBlink: true, convertEol: false, fontSize: 14 });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host.current!);

    // The single-use ticket must only go to the RMM origin: wsUrl has to be a plain absolute path.
    let target: string | null = null;
    try {
      const built = new URL(wsUrl, wsBase);
      if (/^\/(?!\/)/.test(wsUrl) && built.origin === new URL(wsBase).origin) target = built.href;
    } catch {
      /* unparseable: refused below */
    }
    if (target === null) {
      setStatus({ state: "disconnected", reason: "Invalid shell address" });
      return () => term.dispose();
    }

    const ws = new WebSocket(target);
    ws.binaryType = "arraybuffer";
    sock.current = ws;
    let reason = "";
    const enc = new TextEncoder();
    const sendResize = (cols: number, rows: number) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "resize", cols, rows }));
    };

    // The agent's shell is not listening yet at onopen, so that first resize can be lost: send it again on the first frame back.
    let heard = false;
    let slowTimer: ReturnType<typeof setTimeout> | undefined;
    ws.onopen = () => {
      slowTimer = setTimeout(() => setSlow(true), SLOW_MS);
      sendResize(term.cols, term.rows);
      term.focus();
    };
    ws.onmessage = (e: MessageEvent) => {
      if (!heard) {
        heard = true;
        clearTimeout(slowTimer);
        setSlow(false);
        sendResize(term.cols, term.rows);
      }
      if (typeof e.data === "string") {
        try {
          const m = JSON.parse(e.data) as { type?: string; code?: number; reason?: string };
          if (m.type === "exit") reason = `shell exited with code ${m.code}`;
          else if (m.type === "closed") reason = m.reason ? (CLOSE_REASON[m.reason] ? `${CLOSE_REASON[m.reason]} (${m.reason})` : m.reason) : "closed";
        } catch {
          /* unknown control frame: ignored, as the relay does */
        }
      } else {
        // Connected means the agent answered; an open socket alone also happens when the agent rejects the session.
        setStatus({ state: "connected" });
        term.write(new Uint8Array(e.data as ArrayBuffer));
      }
    };
    ws.onerror = () => { reason ||= "connection error"; };
    ws.onclose = (e: CloseEvent) => {
      clearTimeout(slowTimer);
      setSlow(false);
      setStatus({ state: "disconnected", reason: reason || e.reason || `code ${e.code}` });
    };

    const input = term.onData((d) => { if (ws.readyState === WebSocket.OPEN) ws.send(enc.encode(d)); });
    const binary = term.onBinary((d) => { if (ws.readyState === WebSocket.OPEN) ws.send(Uint8Array.from(d, (c) => c.charCodeAt(0))); });
    const resized = term.onResize(({ cols, rows }) => sendResize(cols, rows));
    // Observing the host fits once after layout and again on any container size change (rotation, sidebar toggle).
    const ro = new ResizeObserver(() => fit.fit());
    ro.observe(host.current!);

    return () => {
      clearTimeout(slowTimer);
      ro.disconnect();
      input.dispose();
      binary.dispose();
      resized.dispose();
      ws.onclose = ws.onmessage = ws.onerror = ws.onopen = null;
      ws.close();
      term.dispose();
    };
  }, [wsBase, wsUrl]);

  const close = () => {
    sock.current?.close();
    onClose();
  };

  return (
    <section aria-label="Remote shell" className="rounded-xl border border-slate-200 bg-surface p-3 shadow-card sm:p-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 text-sm">
          <h2 className="text-base font-semibold text-slate-900">Shell</h2>
          <p className="break-all text-slate-500">Session {sessionId}</p>
          <p role="status" className={status.state === "disconnected" ? "text-red-700" : "text-slate-700"}>
            {status.state === "connecting" ? "Waiting for the device…" : status.state === "connected" ? "Connected" : `Disconnected: ${status.reason}`}
          </p>
          {slow && status.state === "connecting" && <p className="text-amber-700">No response from the device. If this persists, the techlist may not include you yet, or the agent is offline.</p>}
        </div>
        <Button type="button" variant="secondary" onClick={close}>Close</Button>
      </div>
      <p id={hintId} className="sr-only">Remote terminal. Tab is sent to the shell, so to leave it click elsewhere or use the Close button.</p>
      <div ref={host} role="group" aria-label="Terminal" aria-describedby={hintId} className="h-[28rem] w-full overflow-hidden rounded-lg bg-black p-1" />
    </section>
  );
}
