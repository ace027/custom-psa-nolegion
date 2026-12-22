import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRmmLive } from "./live";

class FakeSource {
  static CLOSED = 2;
  static all: FakeSource[] = [];
  readyState = 0;
  closed = false;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  constructor(public url: string) { FakeSource.all.push(this); }
  close() { this.closed = true; this.readyState = 2; }
  open() { this.readyState = 1; this.onopen!(); }
  fail(readyState: number) { this.readyState = readyState; this.onerror!(); }
  send(msg: unknown) { this.onmessage!({ data: typeof msg === "string" ? msg : JSON.stringify(msg) }); }
}

const last = () => FakeSource.all[FakeSource.all.length - 1];
const RESYNC = [["rmm", "devices"], ["rmm", "device"], ["rmm", "events"], ["rmm", "runs"], ["rmm", "run"]];

function setup() {
  const qc = new QueryClient();
  const spy = vi.spyOn(qc, "invalidateQueries");
  const hook = renderHook(() => useRmmLive(), { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider> });
  const keys = () => spy.mock.calls.map((c) => c[0]!.queryKey);
  return { qc, spy, keys, ...hook };
}

beforeEach(() => { vi.useFakeTimers(); FakeSource.all = []; vi.stubGlobal("EventSource", FakeSource); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("useRmmLive", () => {
  it("opens the stream and maps device, action_run and resync messages to query keys", () => {
    const { keys, spy } = setup();
    expect(last().url).toBe("/api/v1/rmm/events");
    last().send({ type: "device.offline", kind: "device", id: "d1" });
    vi.advanceTimersByTime(999);
    expect(spy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(keys()).toEqual([["rmm", "devices"], ["rmm", "device", "d1"], ["rmm", "events", "d1"]]);
    spy.mockClear();
    last().send({ type: "action_run.updated", kind: "action_run", id: "r1" });
    vi.advanceTimersByTime(1000);
    expect(keys()).toEqual([["rmm", "runs"], ["rmm", "run", "r1"]]);
    spy.mockClear();
    last().send({ type: "resync" });
    vi.advanceTimersByTime(1000);
    expect(keys()).toEqual(RESYNC);
  });

  it("flushes a burst once, without duplicate keys", () => {
    const { keys } = setup();
    for (let i = 0; i < 20; i++) last().send({ type: "device.offline", kind: "device", id: i % 2 ? "d1" : "d2" });
    vi.advanceTimersByTime(5000);
    expect(keys().filter((k) => k![1] === "devices")).toHaveLength(1);
    expect(keys()).toHaveLength(5);
  });

  it("ignores malformed messages", () => {
    const { spy } = setup();
    for (const bad of ["not json", "null", "5", { kind: "device" }, { kind: "other", id: "x" }]) last().send(bad);
    vi.advanceTimersByTime(5000);
    expect(spy).not.toHaveBeenCalled();
  });

  it("waits for a running fetch instead of cancelling it", () => {
    const { qc, spy } = setup();
    const busy = vi.spyOn(qc, "isFetching").mockReturnValue(1);
    last().send({ type: "device.updated", kind: "device", id: "d1" });
    vi.advanceTimersByTime(3000);
    expect(spy).not.toHaveBeenCalled();
    busy.mockReturnValue(0);
    vi.advanceTimersByTime(1000);
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it("resyncs exactly once after a dropped stream the browser reconnects itself", () => {
    const { keys, spy } = setup();
    last().open();
    vi.advanceTimersByTime(1000);
    expect(spy).not.toHaveBeenCalled();
    last().fail(0);
    last().fail(0);
    last().open();
    vi.advanceTimersByTime(1000);
    expect(keys()).toEqual(RESYNC);
    expect(FakeSource.all).toHaveLength(1);
    spy.mockClear();
    last().open();
    vi.advanceTimersByTime(1000);
    expect(spy).not.toHaveBeenCalled();
  });

  it("reopens a closed stream with backoff up to 60 s, reset by a successful open", () => {
    setup();
    const failThenReopen = (ms: number) => {
      const count = FakeSource.all.length;
      last().fail(2);
      vi.advanceTimersByTime(ms - 1);
      expect(FakeSource.all).toHaveLength(count);
      vi.advanceTimersByTime(1);
      expect(FakeSource.all).toHaveLength(count + 1);
    };
    for (const ms of [5000, 10000, 20000, 40000, 60000, 60000]) failThenReopen(ms);
    last().open();
    failThenReopen(5000);
  });

  it("closes the stream and clears timers on unmount", () => {
    const { spy, unmount } = setup();
    last().send({ type: "resync" });
    last().fail(2);
    unmount();
    expect(last().closed).toBe(true);
    vi.advanceTimersByTime(120_000);
    expect(spy).not.toHaveBeenCalled();
    expect(FakeSource.all).toHaveLength(1);
  });

  it("does nothing without EventSource", () => {
    vi.stubGlobal("EventSource", undefined);
    setup();
    expect(FakeSource.all).toHaveLength(0);
  });
});
