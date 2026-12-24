import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const term = vi.hoisted(() => ({
  instance: null as null | {
    cols: number;
    rows: number;
    write: ReturnType<typeof vi.fn>;
    data?: (d: string) => void;
    resize?: (s: { cols: number; rows: number }) => void;
  },
  fit: vi.fn(),
}));

vi.mock("@xterm/xterm", () => ({
  Terminal: class {
    cols = 80;
    rows = 24;
    write = vi.fn();
    constructor() { term.instance = this; }
    loadAddon() {}
    open() {}
    focus() {}
    dispose() {}
    onData(cb: (d: string) => void) { term.instance!.data = cb; return { dispose() {} }; }
    onBinary() { return { dispose() {} }; }
    onResize(cb: (s: { cols: number; rows: number }) => void) { term.instance!.resize = cb; return { dispose() {} }; }
  },
}));
vi.mock("@xterm/addon-fit", () => ({ FitAddon: class { fit = term.fit; } }));
vi.mock("@xterm/xterm/css/xterm.css", () => ({}));

import RmmShell from "./RmmShell";

class FakeSocket {
  static OPEN = 1;
  static last: FakeSocket;
  static args: unknown[];
  readyState = 0;
  binaryType = "blob";
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  close = vi.fn();
  constructor(...args: unknown[]) { FakeSocket.args = args; FakeSocket.last = this; }
  send(d: unknown) { this.sent.push(d); }
}

class RO {
  static cb: (() => void) | null = null;
  constructor(cb: () => void) { RO.cb = cb; }
  observe() {}
  disconnect() {}
}

beforeEach(() => { vi.stubGlobal("WebSocket", FakeSocket); vi.stubGlobal("ResizeObserver", RO); term.fit.mockClear(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const mount = (onClose = vi.fn()) => {
  render(<RmmShell wsBase="wss://rmm.example:8443" wsUrl="/api/v1/shell-sessions/abc/ws?ticket=t1" sessionId="abc" onClose={onClose} />);
  const ws = FakeSocket.last;
  act(() => { ws.readyState = 1; ws.onopen!(); });
  return ws;
};

describe("RmmShell", () => {
  it("connects to wsBase + wsUrl with no protocols or auth, and sends an initial resize", () => {
    const ws = mount();
    expect(FakeSocket.args).toEqual(["wss://rmm.example:8443/api/v1/shell-sessions/abc/ws?ticket=t1"]);
    expect(ws.binaryType).toBe("arraybuffer");
    expect(screen.getByText("Session abc")).toBeTruthy();
    expect(ws.sent).toEqual([JSON.stringify({ type: "resize", cols: 80, rows: 24 })]);
  });

  it("waits for the device after open, shows Connected only after the first output, and resends the size once", () => {
    const ws = mount();
    const resize = JSON.stringify({ type: "resize", cols: 80, rows: 24 });
    expect(screen.getByRole("status")).toHaveTextContent("Waiting for the device…");
    act(() => ws.onmessage!({ data: new Uint8Array([104]).buffer }));
    act(() => ws.onmessage!({ data: new Uint8Array([105]).buffer }));
    expect(screen.getByRole("status")).toHaveTextContent("Connected");
    expect(ws.sent).toEqual([resize, resize]);
  });

  it("hints after 20 s without output, and not once output arrives", () => {
    vi.useFakeTimers();
    try {
      const ws = mount();
      act(() => { vi.advanceTimersByTime(19_000); });
      expect(screen.queryByText(/No response from the device/)).toBeNull();
      act(() => { vi.advanceTimersByTime(1_000); });
      expect(screen.getByText(/No response from the device/)).toBeTruthy();
      act(() => ws.onmessage!({ data: new Uint8Array([104]).buffer }));
      expect(screen.queryByText(/No response from the device/)).toBeNull();
    } finally { vi.useRealTimers(); }
  });

  it("shows the RMM's message when a session is refused before any output, and never Connected", () => {
    const ws = mount();
    act(() => ws.onmessage!({ data: JSON.stringify({ type: "closed", reason: "no_user_session", message: "No user session is available on the device" }) }));
    expect(screen.getByRole("status")).not.toHaveTextContent("Connected");
    act(() => ws.onclose!({ code: 1000, reason: "" }));
    expect(screen.getByRole("status")).toHaveTextContent("Disconnected: No user session is available on the device");
    expect(screen.queryByText("Connected")).toBeNull();
  });

  it.each(["@evil.com/x", "//evil.com/x", ".evil.com/x"])("refuses %s: no socket, Invalid shell address", (wsUrl) => {
    FakeSocket.last = undefined as unknown as FakeSocket;
    render(<RmmShell wsBase="wss://rmm.example.test:8443" wsUrl={wsUrl} sessionId="abc" onClose={vi.fn()} />);
    expect(FakeSocket.last).toBeUndefined();
    expect(screen.getByRole("status")).toHaveTextContent("Invalid shell address");
  });

  it("opens a plain absolute path on the wsBase origin", () => {
    render(<RmmShell wsBase="wss://rmm.example.test:8443" wsUrl="/ws/shell?ticket=t" sessionId="abc" onClose={vi.fn()} />);
    expect(FakeSocket.args).toEqual(["wss://rmm.example.test:8443/ws/shell?ticket=t"]);
  });

  it("writes binary output to the terminal and sends typed input as binary", () => {
    const ws = mount();
    const bytes = new Uint8Array([104, 105]);
    act(() => ws.onmessage!({ data: bytes.buffer }));
    expect(term.instance!.write).toHaveBeenCalledWith(bytes);
    act(() => term.instance!.data!("ls\r"));
    expect(ws.sent.at(-1)).toEqual(new TextEncoder().encode("ls\r"));
  });

  it("names the terminal for assistive technology", () => {
    mount();
    expect(screen.getByRole("group", { name: "Terminal" })).toBeTruthy();
  });

  it("fits when the host resizes and sends a resize frame", () => {
    const ws = mount();
    term.fit.mockClear();
    act(() => { RO.cb!(); });
    expect(term.fit).toHaveBeenCalled();
    act(() => term.instance!.resize!({ cols: 120, rows: 40 }));
    expect(ws.sent.at(-1)).toBe(JSON.stringify({ type: "resize", cols: 120, rows: 40 }));
  });

  it("shows Disconnected with the RMM's reason when the socket closes, and Close closes it", () => {
    const onClose = vi.fn();
    const ws = mount(onClose);
    act(() => ws.onmessage!({ data: JSON.stringify({ type: "closed", reason: "max_duration" }) }));
    act(() => ws.onclose!({ code: 1000, reason: "" }));
    expect(screen.getByRole("status")).toHaveTextContent("Disconnected: max_duration");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(ws.close).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("shows Disconnected on a socket error", () => {
    const ws = mount();
    act(() => { ws.onerror!(); ws.onclose!({ code: 1006, reason: "" }); });
    expect(screen.getByRole("status")).toHaveTextContent("Disconnected: connection error");
  });
});
