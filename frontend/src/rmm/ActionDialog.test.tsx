import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import ActionDialog from "./ActionDialog";
import type { ActionTarget } from "./ActionDialog";

const RESTART = {
  id: "i1", content_id: "cid-restart", version: 1, title: "Restart service", capability: "service.control", reversible: true, uploaded_at: "2026-01-01T00:00:00Z",
  params: [
    { name: "service", kind: "string", required: true, max_len: 40 },
    { name: "timeout", kind: "int", required: false, min: 1, max: 10 },
    { name: "force", kind: "bool", required: false },
    { name: "mode", kind: "enum", required: true, enum_values: ["soft", "hard"] },
  ],
};
const CLEAN = { id: "i2", content_id: "cid-clean", version: 1, title: "Clear temp", capability: "fs.cleanup", reversible: false, uploaded_at: "2026-01-01T00:00:00Z", params: [] };
const PREVIEW = {
  devices: [{ device_id: "d1", agent_id: "a1", hostname: "host-1" }, { device_id: "d2", agent_id: "a2", hostname: "host-2" }],
  count: 2, cap: 50, confirmation_token: "tok-1", expires_at: "2026-01-02T10:00:00Z",
};

type Call = { path: string; method: string; body: unknown };
function setup(target: ActionTarget, { catalog = [RESTART, CLEAN], preview = PREVIEW, executeStatus = 202, ticketStatus = 201, perms = ["rmm:act"], definition }: { definition?: unknown; perms?: string[]; catalog?: unknown[]; preview?: unknown; executeStatus?: number; ticketStatus?: number } = {}) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn((raw: string, init?: RequestInit) => {
    const path = raw.replace("/api/v1", "");
    const method = init?.method ?? "GET";
    calls.push({ path, method, body: init?.body ? JSON.parse(init.body as string) : null });
    const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status }));
    if (path === "/auth/me") return json({ id: 1, permissions: perms });
    if (path === "/rmm/proxy/catalog") return json(catalog);
    if (path === "/rmm/proxy/catalog/cid-script") return definition ? json({ content_id: "cid-script", definition }) : json({ detail: { code: "rmm_unavailable" } }, 502);
    if (path === "/rmm/proxy/bulk-actions/preview") return json(preview);
    if (path === "/rmm/proxy/bulk-actions") return executeStatus === 202 ? json({ bulk_id: "b1", count: 2, agent_ids: ["a1", "a2"] }, 202) : json({ detail: "token expired" }, executeStatus);
    if (path.endsWith("/actions")) return json({ cmd_id: "cmd-1" }, 202);
    if (path === "/tickets/7/rmm-runs") return ticketStatus === 201 ? json({ id: 1, cmd_id: "cmd-2", status: "queued" }, 201) : json({ detail: "This ticket has no RMM device" }, ticketStatus);
    return json({}, 404);
  }));
  const onDone = vi.fn();
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><ActionDialog {...target} onDone={onDone} onClose={onClose} /></MemoryRouter>
    </QueryClientProvider>,
  );
  return { calls, onDone, onClose };
}
const posts = (calls: Call[]) => calls.filter((c) => c.method === "POST");
const choose = async (title: string) => {
  const sel = await screen.findByRole("combobox", { name: /^Action/ });
  await screen.findByRole("option", { name: title });
  fireEvent.change(sel, { target: { value: title === "Restart service" ? "cid-restart" : "cid-clean" } });
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("ActionDialog", () => {
  it("renders each param by its kind with the badge and groups the picker by capability", async () => {
    setup({ mode: "device", agentId: "a1" });
    await choose("Restart service");
    expect(screen.getByText("Reversible")).toBeTruthy();
    expect(screen.getByLabelText(/^service/)).toHaveAttribute("type", "text");
    expect(screen.getByLabelText(/^service/)).toHaveAttribute("maxlength", "40");
    expect(screen.getByLabelText(/^timeout/)).toHaveAttribute("type", "number");
    expect(screen.getByLabelText(/^force/)).toHaveAttribute("type", "checkbox");
    expect(screen.getByLabelText(/^mode/).tagName).toBe("SELECT");
    expect(screen.getByRole("group", { name: "service.control" })).toBeTruthy();
  });

  it("says what the action does, as plain text", async () => {
    const text = "Stops the service.\n<b>Open files</b> are closed.";
    setup({ mode: "device", agentId: "a1" }, { catalog: [{ ...RESTART, description: text }, { ...CLEAN, description: null }] });
    await choose("Restart service");
    const shown = screen.getByRole("heading", { name: "What this does" }).nextElementSibling!;
    expect(shown.textContent).toBe(text);
    expect(shown.querySelector("b")).toBeNull();
    await choose("Clear temp");
    screen.getByText("No description");
  });

  it("says so when the RMM returns no description at all", async () => {
    setup({ mode: "device", agentId: "a1" });
    await choose("Clear temp");
    screen.getByText("No description");
  });

  it("shows the empty catalog message", async () => {
    setup({ mode: "device", agentId: "a1" }, { catalog: [] });
    expect(await screen.findByText("No actions in the catalog")).toBeTruthy();
  });

  it("blocks a missing required param with an inline error and no request", async () => {
    const { calls } = setup({ mode: "device", agentId: "a1" });
    await choose("Restart service");
    fireEvent.click(screen.getByRole("button", { name: "Run action" }));
    expect(await screen.findByText("service is required.")).toBeTruthy();
    expect(screen.getByText("mode is required.")).toBeTruthy();
    expect(posts(calls)).toHaveLength(0);
  });

  it("device mode posts the typed params to agents/{id}/actions and calls onDone", async () => {
    const { calls, onDone } = setup({ mode: "device", agentId: "a1" });
    await choose("Restart service");
    fireEvent.change(screen.getByLabelText(/^service/), { target: { value: "spooler" } });
    fireEvent.change(screen.getByLabelText(/^timeout/), { target: { value: "5" } });
    fireEvent.click(screen.getByLabelText(/^force/));
    fireEvent.change(screen.getByLabelText(/^mode/), { target: { value: "hard" } });
    fireEvent.click(screen.getByRole("button", { name: "Run action" }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ cmd_id: "cmd-1" }));
    expect(posts(calls)).toEqual([{ path: "/rmm/proxy/agents/a1/actions", method: "POST", body: { definition_content_id: "cid-restart", params: { service: "spooler", timeout: 5, force: true, mode: "hard" } } }]);
  });

  it("offers scripts only to someone who may open a full-access shell", async () => {
    const catalog = [CLEAN, { ...CLEAN, content_id: "cid-script", title: "Fix profile", capability: "script" }];
    setup({ mode: "device", agentId: "a1" }, { catalog });
    await screen.findByRole("option", { name: "Clear temp" });
    expect(screen.queryByRole("option", { name: "Fix profile" })).toBeNull();
    cleanup();
    setup({ mode: "device", agentId: "a1" }, { catalog, perms: ["rmm:act", "rmm:shell_system"] });
    await screen.findByRole("option", { name: "Fix profile" });
  });

  it("shows every script in full before it can be run, with hidden characters spelled out", async () => {
    const step = (script: string) => ({ block: "script.run", args: { script: { lit: script }, timeout_s: { lit: 120 } }, retries: 0, on_fail: "abort" });
    const definition = { id: "a.b", title: "Fix profile", capability: "script", steps: [step("$x = 1\r\n<b>é</b>\u202e")], rollback: [step("undo")] };
    const catalog = [CLEAN, { ...CLEAN, content_id: "cid-script", title: "Fix profile", capability: "script" }];
    const { calls } = setup({ mode: "device", agentId: "a1" }, { catalog, definition, perms: ["rmm:act", "rmm:shell_system"] });
    await screen.findByRole("option", { name: "Fix profile" });
    fireEvent.change(screen.getByRole("combobox", { name: /^Action/ }), { target: { value: "cid-script" } });
    expect(screen.getByRole("button", { name: "Run action" })).toBeDisabled();
    expect((await screen.findByRole("region", { name: "Script: Steps 1" })).textContent).toBe("$x = 1\n<b>é</b>«U+202E»");
    expect(screen.getByRole("region", { name: "Script: Undo steps 1" }).textContent).toBe("undo");
    fireEvent.click(screen.getByRole("button", { name: "Run action" }));
    await waitFor(() => expect(posts(calls)).toHaveLength(1));
  });

  it.each([{ mode: "device", agentId: "a1" }, { mode: "bulk", clientId: "c1", deviceIds: ["d1"] }, { mode: "ticket", ticketId: 7 }] as ActionTarget[])("does not run a script it could not show ($mode)", async (target) => {
    const catalog = [{ ...CLEAN, content_id: "cid-script", title: "Fix profile", capability: "script" }];
    const { calls } = setup(target, { catalog, perms: ["rmm:act", "rmm:shell_system"] });
    await screen.findByRole("option", { name: "Fix profile" });
    fireEvent.change(screen.getByRole("combobox", { name: /^Action/ }), { target: { value: "cid-script" } });
    await screen.findByText(/The script could not be loaded/);
    const button = screen.getByRole("button", { name: target.mode === "bulk" ? "Preview" : "Run action" });
    expect(button).toBeDisabled();
    fireEvent.submit(button.closest("form")!);
    expect(posts(calls)).toHaveLength(0);
  });

  it("leaves out the actions that only the update schedule may run", async () => {
    setup({ mode: "device", agentId: "a1" }, { catalog: [CLEAN, { ...CLEAN, content_id: "cid-patch", title: "Install updates", capability: "patch" }] });
    await screen.findByRole("option", { name: "Clear temp" });
    expect(screen.queryByRole("option", { name: "Install updates" })).toBeNull();
  });

  it("rejects an int outside its range", async () => {
    const { calls } = setup({ mode: "device", agentId: "a1" });
    await choose("Restart service");
    fireEvent.change(screen.getByLabelText(/^service/), { target: { value: "x" } });
    fireEvent.change(screen.getByLabelText(/^mode/), { target: { value: "soft" } });
    fireEvent.change(screen.getByLabelText(/^timeout/), { target: { value: "99" } });
    fireEvent.click(screen.getByRole("button", { name: "Run action" }));
    expect(await screen.findByText("Enter a number from 1 to 10.")).toBeTruthy();
    expect(posts(calls)).toHaveLength(0);
  });

  it("ticket mode posts to the PSA ticket endpoint, not the proxy", async () => {
    const { calls, onDone } = setup({ mode: "ticket", ticketId: 7 });
    await choose("Clear temp");
    fireEvent.click(screen.getByRole("button", { name: "Run action" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(posts(calls)).toEqual([{ path: "/tickets/7/rmm-runs", method: "POST", body: { definition_content_id: "cid-clean", params: {} } }]);
  });

  it("ticket mode shows a 409 as an error, not as an expired preview", async () => {
    const { onDone } = setup({ mode: "ticket", ticketId: 7 }, { ticketStatus: 409 });
    await choose("Clear temp");
    fireEvent.click(screen.getByRole("button", { name: "Run action" }));
    expect(await screen.findByText(/This ticket has no RMM device/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Preview again" })).toBeNull();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("bulk mode cannot execute before preview, then sends the confirmation_token", async () => {
    const { calls, onDone } = setup({ mode: "bulk", clientId: "c1", deviceIds: ["d1", "d2"] });
    await choose("Clear temp");
    expect(screen.queryByRole("button", { name: /^Run on/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(await screen.findByText("host-1")).toBeTruthy();
    expect(screen.getByText("host-2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Run on 2 devices" }));
    expect(await screen.findByText(/Bulk id b1/)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
    expect(onDone).toHaveBeenCalled();
    expect(posts(calls).map((c) => [c.path, c.body])).toEqual([
      ["/rmm/proxy/bulk-actions/preview", { client_id: "c1", device_ids: ["d1", "d2"], definition_content_id: "cid-clean", params: {} }],
      ["/rmm/proxy/bulk-actions", { client_id: "c1", device_ids: ["d1", "d2"], definition_content_id: "cid-clean", params: {}, confirmation_token: "tok-1" }],
    ]);
  });

  it("says where an action runs and which devices the preview leaves out", async () => {
    const skipped = [{ device_id: "d3", hostname: "host-3", reason: "the action does not run on linux" }];
    setup({ mode: "bulk", clientId: "c1", deviceIds: ["d1", "d2", "d3"] }, { catalog: [{ ...CLEAN, platforms: ["windows", "macos"] }], preview: { ...PREVIEW, skipped } });
    await choose("Clear temp");
    screen.getByText("Runs on Windows, macOS");
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect((await screen.findByRole("list", { name: "1 device is left out" })).textContent).toBe("host-3: the action does not run on linux");
    screen.getByRole("button", { name: "Run on 2 devices" });
  });

  it("disables execute and shows the cap when the preview is over it", async () => {
    setup({ mode: "bulk", clientId: "c1", deviceIds: ["d1", "d2"] }, { preview: { ...PREVIEW, count: 60, cap: 50 } });
    await choose("Clear temp");
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(await screen.findByText(/more than the cap of 50/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Run on 60 devices" })).toBeDisabled();
  });

  it("offers Preview again when the token has expired", async () => {
    setup({ mode: "bulk", clientId: "c1", deviceIds: ["d1", "d2"] }, { executeStatus: 409 });
    await choose("Clear temp");
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    fireEvent.click(await screen.findByRole("button", { name: "Run on 2 devices" }));
    fireEvent.click(await screen.findByRole("button", { name: "Preview again" }));
    expect(screen.getByRole("button", { name: "Preview" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Run on/ })).toBeNull();
  });
});
