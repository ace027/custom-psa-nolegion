import { useCallback, useEffect, useRef, useState } from "react";
import { relayTarget } from "./relay";

// Live tools of a Windows device: JSON requests over the shell relay (custom-rmm docs/live-tools.md).

export type StartType = "automatic" | "automatic_delayed" | "manual" | "disabled";
export type ServiceState = "running" | "stopped" | "paused" | "start_pending" | "stop_pending" | "pause_pending" | "continue_pending";

export interface ToolService {
  name: string;
  display_name: string;
  description: string | null;
  status: ServiceState;
  start_type: StartType | null;
  account: string | null;
  pid: number | null;
}

export interface ToolProcess {
  pid: number;
  parent_pid: number;
  name: string;
  path: string | null;
  user: string | null;
  memory_bytes: number | null;
  started_at_ms: number | null;
  cpu_time_ms: number | null;
  cpu_percent: number | null;
}

export type RegData =
  | { type: "REG_SZ" | "REG_EXPAND_SZ" | "REG_QWORD" | "REG_BINARY"; data: string }
  | { type: "REG_MULTI_SZ"; data: string[] }
  | { type: "REG_DWORD"; data: number }
  | { type: "OTHER"; data: { code: number; hex: string } };
export type RegType = Exclude<RegData["type"], "OTHER">;
export type RegValue = RegData & { name: string; size: number; truncated: boolean };
export interface RegKey { subkeys: string[]; values: RegValue[]; incomplete: boolean }

/** A request the device or the RMM turned down, or that got no answer. */
export class ToolError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

export type ToolCall = <T>(op: string, params?: Record<string, unknown>) => Promise<T>;
export type ToolsStatus = { state: "connecting" } | { state: "ready" } | { state: "ended"; reason: string; /** a change got no answer */ unsure?: boolean };

const MAX_WAITING = 16; // the RMM refuses more

/** One tools session on the relay. `call` resolves with `result` (reads) or undefined (changes); `changing`: a change waits for its answer. */
export function useToolsSession(wsBase: string, wsUrl: string): { status: ToolsStatus; changing: boolean; call: ToolCall; close: () => void } {
  const [status, setStatus] = useState<ToolsStatus>({ state: "connecting" });
  const [changes, setChanges] = useState(0);
  const sock = useRef<WebSocket | null>(null);
  const waiting = useRef(new Map<number, { change: boolean; resolve: (v: unknown) => void; reject: (e: Error) => void }>());
  const lastId = useRef(0);

  useEffect(() => {
    const pending = waiting.current;
    const drop = () => {
      sock.current = null;
      const unsure = [...pending.values()].some((w) => w.change);
      for (const w of pending.values()) w.reject(new ToolError("lost", "The session ended before the device answered."));
      pending.clear();
      return unsure;
    };
    const target = relayTarget(wsBase, wsUrl);
    if (target === null) {
      setStatus({ state: "ended", reason: "Invalid session address" });
      return;
    }
    const ws = new WebSocket(target);
    let reason = "";
    ws.onmessage = (e: MessageEvent) => {
      if (typeof e.data !== "string") return;
      let m: { type?: string; reason?: string; message?: string; id?: number; ok?: boolean; result?: unknown; error?: { code: string; message: string } };
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (m.type === "ready") {
        sock.current = ws;
        setStatus({ state: "ready" });
      } else if (m.type === "closed") reason = m.message || m.reason || "closed";
      else if (typeof m.id === "number") {
        const w = pending.get(m.id);
        pending.delete(m.id);
        if (m.ok) w?.resolve(m.result);
        else w?.reject(new ToolError(m.error?.code ?? "failed", m.error?.message || "The device gave no reason."));
      }
    };
    ws.onerror = () => { reason ||= "connection error"; };
    ws.onclose = (e: CloseEvent) => {
      setStatus({ state: "ended", reason: reason || e.reason || `code ${e.code}`, unsure: drop() });
    };
    return () => {
      ws.onclose = ws.onmessage = ws.onerror = null;
      ws.close();
      drop();
    };
  }, [wsBase, wsUrl]);

  const call = useCallback(<T,>(op: string, params?: Record<string, unknown>) => new Promise<T>((resolve, reject) => {
    const ws = sock.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return reject(new ToolError("closed", "The session is not open."));
    if (waiting.current.size >= MAX_WAITING) return reject(new ToolError("busy", "Too many requests are waiting for the device. Try again in a moment."));
    const id = ++lastId.current;
    const change = !/\.(list|get_value)$/.test(op);
    const settle = <A,>(then: (a: A) => void) => (a: A) => {
      if (change) setChanges((n) => n - 1);
      then(a);
    };
    if (change) setChanges((n) => n + 1);
    waiting.current.set(id, { change, resolve: settle(resolve as (v: unknown) => void), reject: settle(reject) });
    ws.send(JSON.stringify({ id, op, params }));
  }), []);
  const close = useCallback(() => sock.current?.close(), []);
  return { status, changing: changes > 0, call, close };
}

// ---- registry values ----

export const REG_TYPE_LABEL: Record<RegType, string> = {
  REG_SZ: "Text (REG_SZ)",
  REG_EXPAND_SZ: "Text with %variables% (REG_EXPAND_SZ)",
  REG_MULTI_SZ: "List of texts (REG_MULTI_SZ)",
  REG_DWORD: "32-bit number (REG_DWORD)",
  REG_QWORD: "64-bit number (REG_QWORD)",
  REG_BINARY: "Bytes (REG_BINARY)",
};
export const REG_TYPE_HINT: Partial<Record<RegType, string>> = {
  REG_MULTI_SZ: "One text per line.",
  REG_DWORD: "Decimal, or hexadecimal starting with 0x.",
  REG_QWORD: "Decimal, or hexadecimal starting with 0x.",
  REG_BINARY: "Two hexadecimal digits per byte.",
};

export const childPath = (path: string, name: string) => (path ? `${path}\\${name}` : name);
export const parentPath = (path: string) => (path.includes("\\") ? path.slice(0, path.lastIndexOf("\\")) : "");

const pairs = (hex: string) => hex.replace(/(..)(?=.)/g, "$1 ");

/** A value on one line of the table. */
export function regText(v: RegData): string {
  switch (v.type) {
    case "REG_MULTI_SZ": return v.data.join(" | ");
    case "REG_DWORD": return `${v.data} (0x${v.data.toString(16)})`;
    case "REG_QWORD": return `${v.data} (0x${BigInt(v.data).toString(16)})`;
    case "REG_BINARY": return pairs(v.data);
    case "OTHER": return pairs(v.data.hex);
    default: return v.data;
  }
}

/** The text a value is edited as, or null when this page cannot write it back unchanged. */
export function regEditText(v: RegData): string | null {
  switch (v.type) {
    case "OTHER": return null;
    case "REG_MULTI_SZ": return v.data.some((s) => /[\r\n]/.test(s)) ? null : v.data.join("\n");
    case "REG_DWORD": return String(v.data);
    case "REG_BINARY": return pairs(v.data);
    // A text box turns every line break into \n, so only one kind can be restored (see parseReg).
    default: return /\r(?!\n)/.test(v.data) || (/\r\n/.test(v.data) && /(^|[^\r])\n/.test(v.data)) ? null : v.data.replace(/\r\n/g, "\n");
  }
}

/** The typed value, or what is wrong with it. `crlf`: the value had Windows line breaks before. */
export function parseReg(type: RegType, text: string, crlf = false): { value: RegData } | { error: string } {
  switch (type) {
    case "REG_SZ":
    case "REG_EXPAND_SZ":
      return { value: { type, data: crlf ? text.replace(/\n/g, "\r\n") : text } };
    case "REG_MULTI_SZ":
      return { value: { type, data: text.split("\n").filter(Boolean) } };
    case "REG_BINARY": {
      const hex = text.replace(/\s+/g, "").toLowerCase();
      return /^([0-9a-f]{2})*$/.test(hex) ? { value: { type, data: hex } } : { error: "Enter two hexadecimal digits per byte." };
    }
    default: {
      const s = text.trim();
      const bits = type === "REG_DWORD" ? 32n : 64n;
      const n = /^(0x[0-9a-f]+|\d+)$/i.test(s) ? BigInt(s) : null;
      if (n === null || n >= 1n << bits) return { error: `Enter a whole number from 0 to ${(1n << bits) - 1n}.` };
      return { value: type === "REG_DWORD" ? { type, data: Number(n) } : { type, data: String(n) } };
    }
  }
}
