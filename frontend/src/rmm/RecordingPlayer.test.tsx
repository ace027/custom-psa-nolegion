import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const term = vi.hoisted(() => ({ log: [] as string[], options: {} as Record<string, unknown>, disposed: false, held: null as (() => void)[] | null }));
vi.mock("@xterm/xterm", () => ({
  Terminal: class {
    constructor(options: Record<string, unknown>) { term.options = options; term.disposed = false; }
    open() {}
    attachCustomKeyEventHandler() {}
    dispose() { term.disposed = true; }
    write(d: string, done?: () => void) {
      if (d) term.log.push(d);
      if (done && term.held) term.held.push(done);
      else done?.();
    }
    resize(c: number, r: number) { term.log.push(`resize ${c}x${r}`); }
  },
}));
vi.mock("@xterm/xterm/css/xterm.css", () => ({}));

import RecordingPlayer from "./RecordingPlayer";

const CAST = ['{"version":2,"width":100,"height":30}', '[0,"o","a"]', '[1,"o","b"]', '[2,"r","120x40"]', '[2.5,"o","c"]', '[60,"o","d"]'].join("\n");
const RESET = ["resize 100x30", "\x1bc"];

async function setup(response: () => Response = () => new Response(CAST)) {
  const fetch = vi.fn(async () => response());
  vi.stubGlobal("fetch", fetch);
  const onClose = vi.fn();
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter><RecordingPlayer sessionId="s1" onClose={onClose} /></MemoryRouter>
    </QueryClientProvider>,
  );
  await act(() => vi.advanceTimersByTimeAsync(50));
  return { fetch, onClose, view };
}
const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const slider = () => screen.getByRole("slider", { name: "Position" });

beforeEach(() => { vi.useFakeTimers(); term.log = []; term.held = null; });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("RecordingPlayer", () => {
  it("fetches through the proxy into a read-only terminal sized from the header, then plays and pauses", async () => {
    const { fetch } = await setup();
    expect(fetch).toHaveBeenCalledWith("/api/v1/rmm/proxy/shell-sessions/s1/recording", expect.anything());
    expect(term.options).toMatchObject({ cols: 100, rows: 30, disableStdin: true });
    expect(screen.getByText("0:00 / 0:05")).toBeTruthy(); // the 57.5 s gap plays as 3 s
    expect(term.log).toEqual(["a"]);
    press("Play");
    tick(1000);
    expect(term.log).toEqual(["a", "b"]);
    press("Pause");
    tick(5000);
    expect(term.log).toEqual(["a", "b"]);
  });

  it("plays faster at a higher speed and stops at the end", async () => {
    await setup();
    fireEvent.change(screen.getByLabelText("Speed"), { target: { value: "8" } });
    press("Play");
    tick(1000);
    expect(term.log).toEqual(["a", "b", "resize 120x40", "c", "d"]);
    expect(screen.getByText("0:05 / 0:05")).toBeTruthy();
    expect(vi.getTimerCount()).toBe(0);
    term.log = [];
    press("Play"); // from the start again
    expect(term.log).toEqual([...RESET, "a"]);
  });

  it("seeks forwards and backwards by resetting and writing everything up to that time", async () => {
    await setup();
    fireEvent.change(slider(), { target: { value: "3" } });
    expect(term.log).toEqual(["a", ...RESET, "ab", "resize 120x40", "c"]);
    term.log = [];
    fireEvent.change(slider(), { target: { value: "1" } });
    expect(term.log).toEqual([...RESET, "ab"]);
  });

  it("keeps one replay in flight while the slider is dragged, then replays to the latest position", async () => {
    await setup();
    term.held = [];
    term.log = [];
    for (const value of ["1", "1.5", "3"]) fireEvent.change(slider(), { target: { value } });
    expect(term.log).toEqual(["\x1bc", "ab"]); // only the first target; the resize waits in the queue
    expect(screen.getByText("0:03 / 0:05")).toBeTruthy();
    press("Play");
    tick(1000);
    expect(term.log).toEqual(["\x1bc", "ab"]); // playback waits too
    press("Pause");
    term.log = [];
    await act(async () => { while (term.held!.length) term.held!.shift()!(); });
    expect(term.log).toEqual(["resize 100x30", "\x1bc", "ab", "c", "resize 100x30", "resize 120x40"]);
    term.log = [];
    term.held = null;
    fireEvent.change(slider(), { target: { value: "1" } });
    expect(term.log).toEqual([...RESET, "ab"]);
  });

  it("closes on Escape and leaves no timer or terminal behind", async () => {
    const { onClose, view } = await setup();
    press("Play");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
    view.unmount();
    tick(0); // react-query drops the query on a zero-length timer
    expect(term.disposed).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("downloads the recording already loaded", async () => {
    let saved = "";
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { saved = this.download; });
    const { fetch } = await setup();
    press("Download");
    expect(saved).toBe("s1.cast");
    expect(fetch).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });

  it.each([
    ["", "The recording is empty."],
    ["nonsense", "The recording is damaged (line 1)."],
  ])("explains %j and still offers the download", async (body, message) => {
    await setup(() => new Response(body));
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("button", { name: "Download" })).toBeTruthy();
  });

  it("says when there is no recording", async () => {
    await setup(() => new Response(JSON.stringify({ detail: "not found" }), { status: 404 }));
    expect(screen.getByRole("alert")).toHaveTextContent("No recording was found for this session.");
  });
});
