import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

const FLUSH_MS = 1_000;
const RETRY_MS = 5_000;
const RETRY_MAX_MS = 60_000;
const RESYNC_KEYS = [["rmm", "devices"], ["rmm", "device"], ["rmm", "events"], ["rmm", "runs"], ["rmm", "run"]];

/** The query keys a stream message makes stale; none for anything unrecognised. The stream carries ids only. */
function staleKeys(data: string): string[][] {
  let msg: { type?: unknown; kind?: unknown; id?: unknown } | null;
  try {
    msg = JSON.parse(data);
  } catch {
    return [];
  }
  if (msg?.type === "resync") return RESYNC_KEYS;
  if (typeof msg?.id !== "string") return [];
  if (msg.kind === "device") return [["rmm", "devices"], ["rmm", "device", msg.id], ["rmm", "events", msg.id]];
  if (msg.kind === "action_run") return [["rmm", "runs"], ["rmm", "run", msg.id]];
  return [];
}

/** Listens to the RMM event stream while mounted and refetches what it names, at most once a second. */
export function useRmmLive(): void {
  const qc = useQueryClient();
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const pending = new Map<string, string[]>();
    let source: EventSource;
    let flushTimer: ReturnType<typeof setTimeout> | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let delay = RETRY_MS;
    let dropped = false;

    const flush = () => {
      flushTimer = undefined;
      for (const [hash, queryKey] of pending) {
        // A key still being fetched waits for the next flush: invalidating now would cancel a "Load more",
        // and letting the running fetch answer for it could miss this change.
        if (qc.isFetching({ queryKey })) continue;
        pending.delete(hash);
        qc.invalidateQueries({ queryKey });
      }
      if (pending.size) flushTimer = setTimeout(flush, FLUSH_MS);
    };
    const queue = (keys: string[][]) => {
      for (const key of keys) pending.set(JSON.stringify(key), key);
      if (pending.size) flushTimer ??= setTimeout(flush, FLUSH_MS);
    };
    const open = () => {
      source = new EventSource("/api/v1/rmm/events");
      source.onmessage = (e) => queue(staleKeys(e.data));
      source.onopen = () => {
        delay = RETRY_MS;
        if (dropped) queue(RESYNC_KEYS); // events sent while disconnected are lost
        dropped = false;
      };
      source.onerror = () => {
        dropped = true;
        // While CONNECTING the browser retries by itself; CLOSED is for good.
        if (source.readyState !== EventSource.CLOSED) return;
        source.close();
        retryTimer = setTimeout(open, delay);
        delay = Math.min(delay * 2, RETRY_MAX_MS);
      };
    };
    open();
    return () => {
      source.close();
      clearTimeout(flushTimer);
      clearTimeout(retryTimer);
    };
  }, [qc]);
}
