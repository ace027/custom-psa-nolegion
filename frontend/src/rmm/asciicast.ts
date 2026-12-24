import { ApiError } from "../api";

export type CastEvent = { t: number; type: "o" | "r"; data: string };
export type Cast = { cols: number; rows: number; duration: number; events: CastEvent[] };

/** Idle gaps longer than this play as this. */
export const MAX_GAP = 3;
const MAX_SIZE = 1000; // a larger terminal from a bad file would hang the page

export const isSize = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0 && (n as number) <= MAX_SIZE;

/** asciicast v2: a JSON header line, then [seconds, code, data] lines. Event times are on the playback timeline. */
export function parseCast(text: string): Cast {
  const lines = text.split("\n").filter((l) => l.trim());
  if (lines.length === 0) throw new Error("The recording is empty.");
  const bad = (n: number) => new Error(`The recording is damaged (line ${n}).`);
  const json = (i: number): unknown => {
    try {
      return JSON.parse(lines[i]);
    } catch {
      throw bad(i + 1);
    }
  };
  const header = json(0) as { version?: unknown; width?: unknown; height?: unknown } | null;
  if (header?.version !== 2 || !isSize(header.width) || !isSize(header.height)) throw bad(1);
  const events: CastEvent[] = [];
  let raw = 0;
  let t = 0;
  for (let i = 1; i < lines.length; i++) {
    let line: unknown;
    try {
      line = json(i);
    } catch (e) {
      if (i === lines.length - 1) break; // cut off while being written
      throw e;
    }
    if (!Array.isArray(line) || !Number.isFinite(line[0]) || typeof line[2] !== "string") throw bad(i + 1);
    const [at, type, data] = line as [number, unknown, string];
    t += Math.min(Math.max(at - raw, 0), MAX_GAP);
    raw = Math.max(at, raw);
    if (type === "o" || type === "r") events.push({ t, type, data });
  }
  return { cols: header.width, rows: header.height, duration: t, events };
}

/** A shell recording, fetched through the PSA proxy. */
export async function fetchRecording(sessionId: string): Promise<Blob> {
  const res = await fetch(`/api/v1/rmm/proxy/shell-sessions/${encodeURIComponent(sessionId)}/recording`, { credentials: "same-origin", headers: { "X-Requested-With": "psa" } });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = await res.json();
      message = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, message);
  }
  return res.blob();
}

/** Saves a fetched recording as <session_id>.cast. */
export function saveRecording(sessionId: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${sessionId}.cast`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
