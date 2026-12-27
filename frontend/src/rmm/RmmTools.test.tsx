import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RmmTools from "./RmmTools";

type Request = { id: number; op: string; params?: Record<string, unknown> };
class FakeSocket {
  static OPEN = 1;
  static last: FakeSocket;
  readyState = 1;
  sent: Request[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  close = vi.fn();
  constructor(public url: string) { FakeSocket.last = this; }
  send(d: string) { this.sent.push(JSON.parse(d)); }
}
const sock = () => FakeSocket.last;
const say = (m: object) => act(async () => { sock().onmessage!({ data: JSON.stringify(m) }); });
const asked = (op: string) => sock().sent.filter((r) => r.op === op);
/** Answers the newest request of this kind. */
const answer = async (op: string, m: object) => {
  await waitFor(() => expect(asked(op).length).toBeGreaterThan(0));
  await say({ id: asked(op).at(-1)!.id, ok: true, ...m });
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

const SPOOLER = { name: "Spooler", display_name: "Print Spooler", description: "Prints", status: "running", start_type: "automatic", account: "LocalSystem", pid: 4 };
const proc = (over: object) => ({ pid: 10, parent_pid: 1, name: "a.exe", path: null, user: null, memory_bytes: 1024, started_at_ms: 1000, cpu_time_ms: 1, cpu_percent: null, ...over });

const onClose = vi.fn();
async function open(ready = true) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RmmTools wsBase="wss://rmm.example" wsUrl="/ws?ticket=t" sessionId="s1" onClose={onClose} />
    </QueryClientProvider>,
  );
  if (ready) await say({ type: "ready" });
}

beforeEach(() => vi.stubGlobal("WebSocket", FakeSocket));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); onClose.mockReset(); });

describe("RmmTools", () => {
  it("sends nothing before the device is ready", async () => {
    await open(false);
    expect(sock().url).toBe("wss://rmm.example/ws?ticket=t");
    screen.getByText("Waiting for the device…");
    expect(sock().sent).toEqual([]);
    await say({ type: "ready" });
    await waitFor(() => expect(asked("services.list")).toHaveLength(1));
    expect(asked("services.list")[0].id).toBeGreaterThan(0);
  });

  it("shows why the session ended", async () => {
    await open(false);
    await say({ type: "closed", reason: "shell_not_allowed", message: "The live tools need Windows and a current agent" });
    act(() => sock().onclose!({ code: 1000, reason: "" }));
    screen.getByText("Session ended: The live tools need Windows and a current agent");
    expect(screen.queryByText(/It may have been made/)).toBeNull();
    press("Close");
    expect(onClose).toHaveBeenCalled();
  });

  it("keeps the tool in view until the device has answered a change", async () => {
    await open();
    await answer("services.list", { result: [{ ...SPOOLER, status: "stopped" }] });
    fireEvent.click(await screen.findByRole("button", { name: "Print Spooler" }));
    expect(screen.getByRole("button", { name: "Registry" })).toBeEnabled();
    press("Start");
    await waitFor(() => expect(screen.getByRole("button", { name: "Registry" })).toBeDisabled());
    await answer("services.start", { ok: false, error: { code: "refused", message: "Not that one" } });
    await answer("services.list", { result: [SPOOLER] });
    await screen.findByText("Not that one");
    expect(screen.getByRole("button", { name: "Registry" })).toBeEnabled();
  });

  it("stops a service only after a confirmation, then asks for the list again", async () => {
    await open();
    await answer("services.list", { result: [SPOOLER] });
    fireEvent.click(await screen.findByRole("button", { name: "Print Spooler" }));
    press("Stop");
    expect(asked("services.stop")).toEqual([]);
    screen.getByText("Stop Print Spooler?");
    press("Stop");
    await waitFor(() => expect(asked("services.stop")[0].params).toEqual({ name: "Spooler" }));
    await answer("services.stop", { before: SPOOLER, after: { ...SPOOLER, status: "stopped" } });
    await waitFor(() => expect(asked("services.list")).toHaveLength(2));
    await answer("services.list", { result: [{ ...SPOOLER, status: "stopped", pid: null }] });
    expect(await screen.findByRole("button", { name: "Start" })).toBeTruthy();
  });

  it("changes how a service starts and shows the device's refusal as it came", async () => {
    await open();
    await answer("services.list", { result: [SPOOLER] });
    fireEvent.click(await screen.findByRole("button", { name: "Print Spooler" }));
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "disabled" } });
    press("Save");
    await waitFor(() => expect(asked("services.set_start_type")[0].params).toEqual({ name: "Spooler", start_type: "disabled" }));
    await answer("services.set_start_type", { ok: false, error: { code: "refused", message: "This is the agent's own service" } });
    await answer("services.list", { result: [SPOOLER] });
    expect(await screen.findByText("This is the agent's own service")).toBeTruthy();
  });

  it("says a change may have been made when the session is lost", async () => {
    await open();
    await answer("services.list", { result: [SPOOLER] });
    fireEvent.click(await screen.findByRole("button", { name: "Print Spooler" }));
    press("Restart");
    press("Restart");
    await waitFor(() => expect(asked("services.restart")).toHaveLength(1));
    act(() => sock().onclose!({ code: 1006, reason: "" }));
    screen.getByText("Session ended: code 1006");
    screen.getByText(/It may have been made/);
    expect(screen.queryByRole("button", { name: "Services" })).toBeNull();
  });

  it("keeps the process list live and ends exactly the process that was picked", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open();
    press("Processes");
    await answer("processes.list", { result: [proc({}), proc({ pid: 11, name: "b.exe", started_at_ms: 2000 })] });
    await act(() => vi.advanceTimersByTimeAsync(2100));
    await waitFor(() => expect(asked("processes.list")).toHaveLength(2));
    await answer("processes.list", { result: [proc({ cpu_percent: 1 }), proc({ pid: 11, name: "b.exe", started_at_ms: 2000, cpu_percent: 40.25 })] });
    await waitFor(() => expect(within(screen.getAllByRole("row")[1]).getByRole("button").textContent).toBe("b.exe")); // busiest first
    fireEvent.click(screen.getByRole("button", { name: "b.exe" }));
    press("End with everything it started");
    press("End all");
    await waitFor(() => expect(asked("processes.end")[0].params).toEqual({ pid: 11, started_at_ms: 2000, tree: true }));
    await answer("processes.end", { after: { ended: [], failed: [] } });
    // Same id, other start time: another process, so the picked one has ended.
    await answer("processes.list", { result: [proc({ pid: 11, name: "b.exe", started_at_ms: 9000 })] });
    expect(await screen.findByText("This process has ended.")).toBeTruthy();
  });

  it("reads a cut value in full before it can be edited, and saves it", async () => {
    await open();
    press("Registry");
    await answer("registry.list", { result: { subkeys: ["HKLM", "HKU"], values: [], incomplete: false } });
    fireEvent.click(await screen.findByRole("button", { name: "HKLM" }));
    await waitFor(() => expect(asked("registry.list").at(-1)!.params).toEqual({ path: "HKLM" }));
    await answer("registry.list", { result: { subkeys: [], values: [{ name: "Big", size: 9000, truncated: true, type: "REG_SZ", data: "start" }], incomplete: false } });
    fireEvent.click(await screen.findByRole("button", { name: "Big" }));
    expect(screen.queryByLabelText(/^Data/)).toBeNull();
    await answer("registry.get_value", { result: { name: "Big", size: 9000, truncated: false, type: "REG_SZ", data: "start to end" } });
    const box = await screen.findByLabelText(/^Data/);
    expect((box as HTMLTextAreaElement).value).toBe("start to end");
    fireEvent.change(box, { target: { value: "new" } });
    press("Save value");
    await waitFor(() => expect(asked("registry.set_value")[0].params).toEqual({ path: "HKLM", name: "Big", value: { type: "REG_SZ", data: "new" } }));
    await answer("registry.set_value", {});
    await waitFor(() => expect(screen.queryByLabelText(/^Data/)).toBeNull());
  });

  it("deletes a key with its subkeys only after naming them, and goes up", async () => {
    await open();
    press("Registry");
    fireEvent.change(await screen.findByLabelText("Registry key"), { target: { value: "HKLM\\SOFTWARE\\Old\\" } });
    press("Go");
    await waitFor(() => expect(asked("registry.list").at(-1)!.params).toEqual({ path: "HKLM\\SOFTWARE\\Old" }));
    await answer("registry.list", { result: { subkeys: ["A", "B"], values: [], incomplete: false } });
    fireEvent.click(await screen.findByRole("button", { name: "Delete this key" }));
    screen.getByText("Delete HKLM\\SOFTWARE\\Old and all its 2 subkeys?");
    press("Delete key");
    await waitFor(() => expect(asked("registry.delete_key")[0].params).toEqual({ path: "HKLM\\SOFTWARE\\Old", recursive: true }));
    await answer("registry.delete_key", {});
    await waitFor(() => expect(asked("registry.list").at(-1)!.params).toEqual({ path: "HKLM\\SOFTWARE" }));
  });

  it("adds a value of a chosen type and refuses a name that exists", async () => {
    await open();
    press("Registry");
    fireEvent.change(await screen.findByLabelText("Registry key"), { target: { value: "HKCC\\X" } });
    press("Go");
    await waitFor(() => expect(asked("registry.list").at(-1)!.params).toEqual({ path: "HKCC\\X" }));
    await answer("registry.list", { result: { subkeys: [], values: [{ name: "Port", size: 4, truncated: false, type: "REG_DWORD", data: 80 }], incomplete: false } });
    fireEvent.click(await screen.findByRole("button", { name: "New value" }));
    const form = within(screen.getByRole("region", { name: "New value" }));
    fireEvent.change(form.getByLabelText("Name"), { target: { value: "port" } });
    fireEvent.change(form.getByLabelText("Type"), { target: { value: "REG_DWORD" } });
    fireEvent.change(form.getByLabelText("Data"), { target: { value: "0x1F" } });
    press("Save value");
    form.getByText("This key already has a value of that name.");
    expect(asked("registry.set_value")).toEqual([]);
    fireEvent.change(form.getByLabelText("Name"), { target: { value: "Port2" } });
    press("Save value");
    await waitFor(() => expect(asked("registry.set_value")[0].params).toEqual({ path: "HKCC\\X", name: "Port2", value: { type: "REG_DWORD", data: 31 } }));
  });
});
