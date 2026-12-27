import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../rmm/webauthn", () => ({ signGrant: vi.fn(async () => ({ credential_id_b64url: "c", authenticator_data_b64url: "a", client_data_json_b64url: "j", signature_b64url: "s" })) }));
vi.mock("../../rmm/RmmShell", () => ({
  default: (p: { wsBase: string; wsUrl: string; sessionId: string }) => <p data-testid="shell">{p.sessionId} {p.wsBase}{p.wsUrl}</p>,
}));

vi.mock("../../rmm/RecordingPlayer", () => ({
  default: (p: { sessionId: string; onClose: () => void }) => <button type="button" onClick={p.onClose}>player {p.sessionId}</button>,
}));

import { fmt } from "../../ui";
import RmmDevice from "./RmmDevice";

const DEVICE = {
  id: "d1", client_id: "c1", site_id: "s1", hostname: "host-1", os_family: "windows", os_version: "11", status: "active",
  offline_since: null, agent: { id: "ag1", version: "1.2.3", status: "online" }, updated_at: "2026-01-02T10:00:00Z", change_seq: 1,
  cpu_model: "EPYC", cpu_cores: 8, ram_bytes: 17179869184, disk_total_bytes: 1000, disk_free_bytes: 400, volumes: [{ mount: "C:", total_bytes: 1000, free_bytes: 400 }],
  created_at: "2026-01-01T00:00:00Z",
};
const CTX = { clients: [{ organization_id: 1, name: "Acme", rmm_client_id: "c1", sites: [{ site_id: 10, name: "HQ", rmm_site_id: "s1" }] }] };
const AUDIT = [
  { id: 1, at: "2026-01-02T10:00:00Z", actor: "ann", action: "device.approve", target: "device:d1", detail: null, client_id: "c1" },
  { id: 2, at: "2026-01-02T11:00:00Z", actor: "bob", action: "agent.revoke", target: "agent:ag1", detail: null, client_id: "c1" },
  { id: 3, at: "2026-01-02T12:00:00Z", actor: "cy", action: "device.reject", target: "other", detail: null, client_id: "c1" },
  { id: 4, at: "2026-01-02T13:00:00Z", actor: "dee", action: "shell.open", target: "agent:ag1", detail: { session_id: "sess1" }, client_id: "c1" },
  { id: 5, at: "2026-01-02T14:00:00Z", actor: "eve", action: "shell.open", target: "agent:other", detail: { session_id: "sess2" }, client_id: "c1" },
  { id: 7, at: "2026-01-02T15:00:00Z", actor: "gil", action: "tools.result", target: "agent:ag1", detail: { op: "registry.set", before: null, after: { name: "Token", type: "sz", size: 12, hidden: true } }, client_id: "c1" },
];

const run = (cmd_id: string, status: string, over: object = {}) => ({
  cmd_id, client_id: "c1", agent_id: "ag1", device_id: "d1", definition_content_id: "cid-1", requested_by: "ann", status, reason: null,
  created_at: "2026-01-02T10:00:00Z", finished_at: null, ...over,
});
const CATALOG = [{ id: "i1", content_id: "cid-1", version: 1, title: "Clear temp", capability: "fs.cleanup", reversible: false, uploaded_at: "2026-01-01T00:00:00Z", params: [] }];
let RUNS: unknown[] = [];
let NEXT: string | null = null;
let SCAN_STATUS = 202;
let AUDIT_PAGED = false;
let ORIGINAL_GONE = false;

class FakeSource {
  static CLOSED = 2;
  static last: FakeSource;
  readyState = 1;
  onmessage: ((e: { data: string }) => void) | null = null;
  constructor() { FakeSource.last = this; }
  close() {}
}

function setup(deviceResponse: () => Response = () => new Response(JSON.stringify(DEVICE)), perms: string[] = ["rmm:view"], actionStatus = 204) {
  const calls: { path: string; method: string; body: string | null; query: string }[] = [];
  vi.stubGlobal("fetch", vi.fn((raw: string, init?: RequestInit) => {
    const path = raw.split("?")[0].replace("/api/v1", "");
    const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status }));
    calls.push({ path, method: init?.method ?? "GET", body: (init?.body as string) ?? null, query: raw.split("?")[1] ?? "" });
    if (path === "/auth/me") return json({ id: 1, permissions: perms });
    if (path === "/rmm/proxy/action-runs") return json({ items: RUNS, next_cursor: NEXT });
    if (path === "/rmm/proxy/action-runs/cmd-1") return json({ cmd_id: "cmd-1", status: "failed", reason: "agent_version", stages: [{ stage: "verify", ok: true, detail: "signature ok" }, { stage: "run", ok: false, detail: "exit 1" }], created_at: "2026-01-02T10:00:00Z", finished_at: "2026-01-02T10:01:00Z" });
    if (path === "/rmm/proxy/catalog") return json(CATALOG);
    if (path === "/rmm/proxy/devices/d1/inventory-scan")
      return Promise.resolve(SCAN_STATUS === 202 ? new Response(JSON.stringify({ cmd_id: "cmd-s" }), { status: 202 }) : new Response(JSON.stringify({ detail: "slow down" }), { status: SCAN_STATUS }));
    if (path === "/rmm/proxy/shell-sessions/sess1/recording") return Promise.resolve(new Response("cast-bytes", { headers: { "content-type": "application/x-asciicast" } }));
    if (path === "/auth/rmm/status") return json({ connected: true, configured: true, connect_url: "/x", ws_base: "wss://rmm.example" });
    if (path === "/rmm/proxy/agents/ag1/shell")
      return json({ grant_id_b64url: "g1", grant_cbor_b64url: "x", challenge_b64url: "ch", rp_id: "psa", allow_credentials: ["c"], open_by: Date.now() / 1000 + 60 }, 201);
    if (path === "/rmm/proxy/shell-sessions/g1/open") return json({ session_id: "s9", ws_ticket: "t", ws_url: "/api/v1/shell-sessions/s9/ws?ticket=t" });
    if (path === "/rmm/proxy/agents/ag1/actions") return json({ cmd_id: "cmd-new" }, 202);
    if (path === "/rmm/proxy/devices/d1/merge" && actionStatus === 204) return json({ device_id: "d0" });
    if (path === "/rmm/proxy/devices/d1/merge" || path === "/rmm/proxy/devices/d1/archive") {
      if (actionStatus === 409) return json({ detail: "the original is not offline" }, 409);
      if (actionStatus === 502) return json({ detail: { code: "rmm_unavailable" } }, 502);
    }
    if (path === "/rmm/proxy/devices/d0") return ORIGINAL_GONE ? json({ detail: "Not found" }, 404) : json({ ...DEVICE, id: "d0", hostname: "host-0" });
    if ((init?.method ?? "GET") === "POST")
      return Promise.resolve(actionStatus === 204 ? new Response(null, { status: 204 }) : new Response(JSON.stringify({ detail: { code: "rmm_forbidden", rmm: "not allowed" } }), { status: actionStatus }));
    if (path === "/rmm/context") return json(CTX);
    if (path === "/rmm/devices/d1/psa") return json({ organization: { id: 1, name: "Acme" }, asset: { id: 5, name: "host-1 asset" }, open_tickets: [{ id: 42, subject: "Disk full", status: "open" }] });
    if (path === "/rmm/proxy/devices/d1") return Promise.resolve(deviceResponse());
    if (path === "/rmm/proxy/devices/d1/events") return json({ items: [{ id: 1, at: "2026-01-02T10:00:00Z", type: "status_changed", before: "pending_review", after: "active", client_id: "c1", device_id: "d1" }], next_cursor: null });
    if (path === "/rmm/proxy/devices/d1/metrics") {
      const metric = new URLSearchParams(raw.split("?")[1]).get("metric");
      const points = metric === "cpu.usage_pct" ? [{ t: "a", min: 1, avg: 5, max: 9, count: 3 }, { t: "b", min: 2, avg: 15, max: 30, count: 3 }] : [];
      return json({ metric, from: "", to: "", bucket_secs: 300, points });
    }
    if (path === "/rmm/proxy/audit") {
      if (AUDIT_PAGED && new URLSearchParams(raw.split("?")[1]).get("cursor") === "p2")
        return json({ items: [{ id: 6, at: "2026-01-01T09:00:00Z", actor: "fay", action: "shell.open", target: "agent:ag1", detail: { session_id: "sess3" }, client_id: "c1" }], next_cursor: null });
      return json({ items: AUDIT, next_cursor: AUDIT_PAGED ? "p2" : null });
    }
    return Promise.resolve(new Response("{}", { status: 404 }));
  }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/rmm/devices/d1"]}>
        <Routes>
          <Route path="/rmm/devices" element={<h1>Device list</h1>} />
          <Route path="/rmm/devices/:id" element={<RmmDevice />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return calls;
}
const PENDING = () => new Response(JSON.stringify({ ...DEVICE, status: "pending_review", agent: null }));
const posts = <T extends { method: string }>(calls: T[]) => calls.filter((c) => c.method === "POST");

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); RUNS = []; NEXT = null; SCAN_STATUS = 202; AUDIT_PAGED = false; ORIGINAL_GONE = false; });

describe("RmmDevice", () => {
  it("renders summary, inventory, a sparkline, events, filtered audit rows and the PSA links", async () => {
    setup();
    expect(await screen.findByRole("heading", { name: "host-1" })).toBeTruthy();
    expect(await screen.findByText("Version 1.2.3, online")).toBeTruthy();
    expect(await screen.findByText("Acme", { selector: "dd" })).toBeTruthy();
    expect(screen.getByText("EPYC")).toBeTruthy();
    expect(screen.getByText("16 GB")).toBeTruthy();
    expect(await screen.findByRole("img", { name: "CPU usage, last 24 hours" })).toBeTruthy();
    expect(screen.getByText("No data in the last 24 hours")).toBeTruthy();
    expect(await screen.findByText("status_changed")).toBeTruthy();
    expect(await screen.findByText("device.approve")).toBeTruthy();
    expect(screen.getByText("agent.revoke")).toBeTruthy();
    expect(screen.queryByText("device.reject")).toBeNull();
    screen.getByText(/"name":"Token","type":"sz","size":12,"data":"hidden, admins only"/);
    expect(await screen.findByRole("link", { name: "host-1 asset" })).toHaveAttribute("href", "/organizations/1?tab=devices");
    expect(screen.getByRole("link", { name: /Disk full/ })).toHaveAttribute("href", "/tickets/42");
  });

  it("shows Revoked and hides the shell, action and revoke buttons when the agent is revoked", async () => {
    setup(() => new Response(JSON.stringify({ ...DEVICE, agent: { ...DEVICE.agent, status: "revoked" } })), ["rmm:view", "rmm:act", "rmm:admin"]);
    expect(await screen.findByText("Revoked", { selector: "span" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Scan inventory" })).toBeTruthy();
    for (const name of ["Open shell", "Run action", "Revoke agent"]) expect(screen.queryByRole("button", { name })).toBeNull();
  });

  it("shows No agent when the device has none", async () => {
    setup(() => new Response(JSON.stringify({ ...DEVICE, agent: null })));
    expect(await screen.findByText("No agent")).toBeTruthy();
  });

  it("shows the not-found state on a 404", async () => {
    setup(() => new Response(JSON.stringify({ detail: "Not found" }), { status: 404 }));
    expect(await screen.findByRole("heading", { name: "Device not found" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("heading", { name: "host-1" })).toBeNull());
  });

  it("does not poll a device whose first load failed", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const calls = setup(() => new Response(JSON.stringify({ detail: "Not found" }), { status: 404 }));
    expect(await screen.findByRole("heading", { name: "Device not found" })).toBeTruthy();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls.filter((c) => c.path === "/rmm/proxy/devices/d1")).toHaveLength(1);
  });

  it("approves a pending device with no body and refetches it", async () => {
    const calls = setup(PENDING, ["rmm:view", "rmm:act"]);
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    await waitFor(() => expect(calls.some((c) => c.path === "/rmm/proxy/devices/d1/approve" && c.body === null)).toBe(true));
    await waitFor(() => expect(calls.filter((c) => c.path === "/rmm/proxy/devices/d1" && c.method === "GET").length).toBe(2));
  });

  it("asks before rejecting", async () => {
    const calls = setup(PENDING, ["rmm:view", "rmm:act"]);
    fireEvent.click(await screen.findByRole("button", { name: "Reject" }));
    expect(posts(calls)).toHaveLength(0);
    fireEvent.click(await screen.findByRole("button", { name: "Reject device" }));
    await waitFor(() => expect(posts(calls).map((c) => c.path)).toEqual(["/rmm/proxy/devices/d1/reject"]));
  });

  it("offers Reject but not Approve for a flagged device", async () => {
    const calls = setup(() => new Response(JSON.stringify({ ...DEVICE, status: "flagged" })), ["rmm:view", "rmm:act"]);
    fireEvent.click(await screen.findByRole("button", { name: "Reject" }));
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Reject device" }));
    await waitFor(() => expect(posts(calls).map((c) => c.path)).toEqual(["/rmm/proxy/devices/d1/reject"]));
  });

  it("shows no approve or reject for an active device or without rmm:act", async () => {
    setup(undefined, ["rmm:view", "rmm:act"]);
    await screen.findByText("Version 1.2.3, online");
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    cleanup();
    setup(PENDING, ["rmm:view"]);
    await screen.findByRole("heading", { name: "host-1" });
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  });

  it("shows Revoke agent only for rmm:admin and a device with an agent, after confirming", async () => {
    const calls = setup(undefined, ["rmm:view", "rmm:act", "rmm:admin"]);
    fireEvent.click(await screen.findByRole("button", { name: "Revoke agent" }));
    expect(screen.getByText(/Revoke the agent on host-1/)).toBeTruthy();
    expect(posts(calls)).toHaveLength(0);
    fireEvent.click(screen.getAllByRole("button", { name: "Revoke agent" })[1]);
    await waitFor(() => expect(posts(calls).map((c) => c.path)).toEqual(["/rmm/proxy/agents/ag1/revoke"]));
    cleanup();
    setup(undefined, ["rmm:view", "rmm:act"]);
    await screen.findByRole("heading", { name: "host-1" });
    expect(screen.queryByRole("button", { name: "Revoke agent" })).toBeNull();
    cleanup();
    setup(() => new Response(JSON.stringify({ ...DEVICE, agent: null })), ["rmm:view", "rmm:admin"]);
    await screen.findByText("No agent");
    expect(screen.queryByRole("button", { name: "Revoke agent" })).toBeNull();
  });

  it("shows the refusal banner on a 403", async () => {
    setup(PENDING, ["rmm:view", "rmm:act"], 403);
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    expect(await screen.findByText(/The RMM refused this request/)).toBeTruthy();
  });

  it("lists runs with catalog titles and status chips, expands one for stages and reason, and loads more", async () => {
    RUNS = [run("cmd-1", "failed", { finished_at: "2026-01-02T10:01:00Z" })];
    NEXT = "n1";
    const calls = setup(undefined, ["rmm:view", "rmm:act"]);
    fireEvent.click(await screen.findByRole("button", { name: "Clear temp" }));
    expect(screen.getByText("Failed")).toBeTruthy();
    expect(await screen.findByText("Reason: agent_version")).toBeTruthy();
    expect(screen.getByText("run: failed (exit 1)")).toBeTruthy();
    expect(screen.getByText("verify: ok (signature ok)")).toBeTruthy();
    RUNS = [run("cmd-1", "failed"), run("cmd-2", "succeeded")];
    NEXT = null;
    fireEvent.click(screen.getByRole("button", { name: "Load more runs" }));
    await waitFor(() => expect(calls.some((c) => c.path === "/rmm/proxy/action-runs" && c.method === "GET")).toBe(true));
    // The RMM rejects action-runs without client_id.
    const q = new URLSearchParams(calls.find((c) => c.path === "/rmm/proxy/action-runs")!.query);
    expect(q.get("client_id")).toBe(DEVICE.client_id);
    expect(q.get("device_id")).toBe("d1");
  });

  it("polls every 5 s while a run is queued and stops once it finishes", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    RUNS = [run("cmd-1", "queued")];
    const calls = setup(undefined, ["rmm:view", "rmm:act"]);
    const count = () => calls.filter((c) => c.path === "/rmm/proxy/action-runs").length;
    expect(await screen.findByText("Queued")).toBeTruthy();
    expect(count()).toBe(1);
    RUNS = [run("cmd-1", "succeeded", { finished_at: "2026-01-02T10:00:20Z" })];
    await vi.advanceTimersByTimeAsync(5000);
    expect(await screen.findByText("Succeeded")).toBeTruthy();
    const after = count();
    expect(after).toBe(2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(count()).toBe(after);
  });

  it("stops polling after 10 minutes even if a run is still queued", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    RUNS = [run("cmd-1", "queued")];
    const calls = setup(undefined, ["rmm:view", "rmm:act"]);
    const count = () => calls.filter((c) => c.path === "/rmm/proxy/action-runs").length;
    await screen.findByText("Queued");
    await vi.advanceTimersByTimeAsync(10 * 60_000 + 10_000);
    const after = count();
    expect(after).toBeGreaterThan(50);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(count()).toBe(after);
  });

  it("runs a catalog action from the device page and refreshes the runs", async () => {
    const calls = setup(undefined, ["rmm:view", "rmm:act"]);
    fireEvent.click(await screen.findByRole("button", { name: "Run action" }));
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByRole("option", { name: "Clear temp" });
    fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: "cid-1" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Run action" }));
    await waitFor(() => expect(posts(calls).map((c) => [c.path, c.body])).toEqual([["/rmm/proxy/agents/ag1/actions", JSON.stringify({ definition_content_id: "cid-1", params: {} })]]));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(calls.filter((c) => c.path === "/rmm/proxy/action-runs").length).toBe(2));
  });

  it("requests an inventory scan and shows the recent-scan message on a 429", async () => {
    const calls = setup(undefined, ["rmm:view", "rmm:act"]);
    fireEvent.click(await screen.findByRole("button", { name: "Scan inventory" }));
    expect(await screen.findByText("Inventory scan requested.")).toBeTruthy();
    expect(posts(calls).map((c) => c.path)).toEqual(["/rmm/proxy/devices/d1/inventory-scan"]);
    cleanup();
    SCAN_STATUS = 429;
    setup(undefined, ["rmm:view", "rmm:act"]);
    fireEvent.click(await screen.findByRole("button", { name: "Scan inventory" }));
    expect(await screen.findByText("A scan was requested recently; try again later")).toBeTruthy();
  });

  it("opens a shell from the device page and shows the terminal panel", async () => {
    const calls = setup(undefined, ["rmm:view", "rmm:act"]);
    fireEvent.click(await screen.findByRole("button", { name: "Open shell" }));
    const dialog = await screen.findByRole("dialog");
    const open = within(dialog).getByRole("button", { name: "Open shell" });
    await waitFor(() => expect(open).not.toBeDisabled());
    fireEvent.click(open);
    expect(await screen.findByTestId("shell")).toHaveTextContent("s9 wss://rmm.example/api/v1/shell-sessions/s9/ws?ticket=t");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(posts(calls).map((c) => c.path)).toEqual(["/rmm/proxy/agents/ag1/shell", "/rmm/proxy/shell-sessions/g1/open"]);
  });

  it("lists the agent's shell sessions and downloads a recording through the proxy", async () => {
    const created: Blob[] = [];
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn((b: Blob) => { created.push(b); return "blob:x"; }), revokeObjectURL: vi.fn() }));
    let saved = "";
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { saved = this.download; });
    const calls = setup(undefined, ["rmm:view", "rmm:act"]);
    const card = (await screen.findByRole("heading", { name: "Shell sessions" })).closest("section")!;
    await within(card).findByText("sess1");
    expect(within(card).queryByText("sess2")).toBeNull();
    await waitFor(() => expect(calls.some((c) => c.path === "/rmm/proxy/audit" && c.method === "GET")).toBe(true));
    fireEvent.click(within(card).getByRole("button", { name: "Download recording sess1" }));
    await waitFor(() => expect(saved).toBe("sess1.cast"));
    expect(calls.some((c) => c.path === "/rmm/proxy/shell-sessions/sess1/recording")).toBe(true);
    expect(await created[0].text()).toBe("cast-bytes");
    click.mockRestore();
  });

  it("plays a recording and closes the player", async () => {
    setup(undefined, ["rmm:view", "rmm:act"]);
    fireEvent.click(await screen.findByRole("button", { name: "Play recording sess1" }));
    fireEvent.click(screen.getByRole("button", { name: "player sess1" }));
    expect(screen.queryByRole("button", { name: "player sess1" })).toBeNull();
  });

  it("loads further shell-session pages on request", async () => {
    AUDIT_PAGED = true;
    setup(undefined, ["rmm:view", "rmm:act"]);
    const card = (await screen.findByRole("heading", { name: "Shell sessions" })).closest("section")!;
    await within(card).findByText("sess1");
    expect(within(card).queryByText("sess3")).toBeNull();
    fireEvent.click(await within(card).findByRole("button", { name: "Load more sessions" }));
    expect(await within(card).findByText("sess3")).toBeTruthy();
  });

  it("asks the audit for the shell-open action on the device's client", async () => {
    const urls: string[] = [];
    setup(undefined, ["rmm:view", "rmm:act"]);
    const f = vi.mocked(fetch);
    await screen.findByRole("heading", { name: "Shell sessions" });
    await waitFor(() => {
      for (const c of f.mock.calls) urls.push(String(c[0]));
      expect(urls.some((u) => u.includes("/rmm/proxy/audit?") && u.includes("action=shell.open") && u.includes("client_id=c1"))).toBe(true);
    });
  });

  it("needs rmm:shell_system for a shell off Windows", async () => {
    const linux = () => new Response(JSON.stringify({ ...DEVICE, os_family: "linux" }));
    setup(linux, ["rmm:view", "rmm:act"]);
    await screen.findByText("Version 1.2.3, online");
    expect(screen.queryByRole("button", { name: "Open shell" })).toBeNull();
    cleanup();
    setup(linux, ["rmm:view", "rmm:act", "rmm:shell_system"]);
    expect(await screen.findByRole("button", { name: "Open shell" })).toBeTruthy();
    cleanup();
    setup(undefined, ["rmm:view", "rmm:act"]);
    expect(await screen.findByRole("button", { name: "Open shell" })).toBeTruthy();
  });

  it("offers live tools only on Windows and only with full shell access", async () => {
    setup(undefined, ["rmm:view", "rmm:act", "rmm:shell_system"]);
    expect(await screen.findByRole("button", { name: "Live tools" })).toBeTruthy();
    cleanup();
    setup(undefined, ["rmm:view", "rmm:act"]);
    await screen.findByRole("button", { name: "Open shell" });
    expect(screen.queryByRole("button", { name: "Live tools" })).toBeNull();
    cleanup();
    setup(() => new Response(JSON.stringify({ ...DEVICE, os_family: "linux" })), ["rmm:view", "rmm:act", "rmm:shell_system"]);
    await screen.findByRole("button", { name: "Open shell" });
    expect(screen.queryByRole("button", { name: "Live tools" })).toBeNull();
  });

  it("hides Open shell without rmm:act or an agent", async () => {
    setup(undefined, ["rmm:view"]);
    await screen.findByText("Version 1.2.3, online");
    expect(screen.queryByRole("button", { name: "Open shell" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Download recording|Play recording/ })).toBeNull();
    cleanup();
    setup(() => new Response(JSON.stringify({ ...DEVICE, agent: null })), ["rmm:view", "rmm:act"]);
    await screen.findByText("No agent");
    expect(screen.queryByRole("button", { name: "Open shell" })).toBeNull();
  });

  it("hides Run action and Scan inventory without rmm:act, and Run action without an agent", async () => {
    setup(undefined, ["rmm:view"]);
    await screen.findByText("Version 1.2.3, online");
    expect(screen.queryByRole("button", { name: "Run action" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Scan inventory" })).toBeNull();
    cleanup();
    setup(() => new Response(JSON.stringify({ ...DEVICE, agent: null })), ["rmm:view", "rmm:act"]);
    await screen.findByText("No agent");
    expect(screen.queryByRole("button", { name: "Run action" })).toBeNull();
    expect(screen.getByRole("button", { name: "Scan inventory" })).toBeTruthy();
  });

  it("shows a newer last seen within 10 s without a stream message", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    let seen = "2026-01-02T10:00:00Z";
    setup(() => new Response(JSON.stringify({ ...DEVICE, agent: { ...DEVICE.agent, last_seen: seen } })));
    expect(await screen.findByText(`Version 1.2.3, online, last seen ${fmt(seen)}`)).toBeTruthy();
    seen = "2026-01-02T10:05:00Z";
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await screen.findByText(`Version 1.2.3, online, last seen ${fmt(seen)}`)).toBeTruthy();
  });

  it("updates the status from a stream event and keeps an open dialog through a failed refetch", async () => {
    vi.stubGlobal("EventSource", FakeSource);
    let response = () => new Response(JSON.stringify(DEVICE));
    setup(() => response(), ["rmm:view", "rmm:act"]);
    const event = () => FakeSource.last.onmessage!({ data: JSON.stringify({ type: "device.offline", kind: "device", id: "d1" }) });
    fireEvent.click(await screen.findByRole("button", { name: "Run action" }));
    response = () => new Response(JSON.stringify({ ...DEVICE, offline_since: "2026-01-03T00:00:00Z" }));
    event();
    expect(await screen.findByText("Offline", { selector: "span" }, { timeout: 3000 })).toBeTruthy();
    response = () => new Response(JSON.stringify({ detail: "server restarting" }), { status: 503 });
    event();
    expect(await screen.findByText("server restarting", {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "host-1" })).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  const ADMIN = ["rmm:view", "rmm:act", "rmm:admin"];
  const device = (over: object) => () => new Response(JSON.stringify({ ...DEVICE, ...over }));
  const HELD = device({ status: "pending_review", possible_clone_of: "d0" });

  it("merges a held duplicate into the original after confirming and opens the original", async () => {
    const calls = setup(HELD, ADMIN);
    expect(await screen.findByRole("link", { name: "host-0" })).toHaveAttribute("href", "/rmm/devices/d0");
    fireEvent.click(await screen.findByRole("button", { name: "Merge into the original" }));
    expect(screen.getByText(/The original keeps its history/)).toBeTruthy();
    expect(posts(calls)).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Merge devices" }));
    expect(await screen.findByRole("heading", { name: "host-0" })).toBeTruthy();
    expect(posts(calls).map((c) => c.path)).toEqual(["/rmm/proxy/devices/d1/merge"]);
  });

  it("offers Merge only to rmm:admin with a known original, named or not", async () => {
    setup(HELD, ["rmm:view", "rmm:act"]);
    await screen.findByRole("link", { name: "host-0" });
    expect(screen.queryByRole("button", { name: "Merge into the original" })).toBeNull();
    cleanup();
    setup(device({ status: "flagged", possible_clone_of: null }), ADMIN);
    await screen.findByRole("button", { name: "Revoke agent" });
    expect(screen.queryByRole("button", { name: "Merge into the original" })).toBeNull();
    cleanup();
    ORIGINAL_GONE = true;
    setup(HELD, ADMIN);
    expect(await screen.findByRole("button", { name: "Merge into the original" })).toBeTruthy();
    expect(screen.getByText("Possible duplicate of another device")).toBeTruthy();
  });

  it("shows a 409 from a merge and stays on the duplicate", async () => {
    setup(HELD, ADMIN, 409);
    fireEvent.click(await screen.findByRole("button", { name: "Merge into the original" }));
    fireEvent.click(screen.getByRole("button", { name: "Merge devices" }));
    expect(await screen.findByText("the original is not offline")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "host-1" })).toBeTruthy();
  });

  it("says the change was made when a merge fails but the device is now merged", async () => {
    let over: object = { status: "pending_review", possible_clone_of: "d0" };
    setup(() => device(over)(), ADMIN, 502);
    fireEvent.click(await screen.findByRole("button", { name: "Merge into the original" }));
    over = { status: "merged", merged_into: "d0" };
    fireEvent.click(screen.getByRole("button", { name: "Merge devices" }));
    expect(await screen.findByText("The change was made, but the RMM may not have disconnected the old agent.")).toBeTruthy();
    expect(screen.queryByText(/not reachable/)).toBeNull();
  });

  it("removes a stale device after confirming and returns to the list", async () => {
    const calls = setup(device({ offline_since: "2026-01-03T00:00:00Z" }), ADMIN);
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    expect(screen.getByText(/must be enrolled again/)).toBeTruthy();
    expect(posts(calls)).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Remove device" }));
    expect(await screen.findByRole("heading", { name: "Device list" })).toBeTruthy();
    expect(posts(calls).map((c) => c.path)).toEqual(["/rmm/proxy/devices/d1/archive"]);
  });

  it("offers Remove only to rmm:admin on an active device that is offline or has no live agent", async () => {
    setup(device({ agent: null }), ADMIN);
    expect(await screen.findByRole("button", { name: "Remove" })).toBeTruthy();
    cleanup();
    setup(undefined, ADMIN);
    await screen.findByRole("button", { name: "Revoke agent" });
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    cleanup();
    setup(device({ agent: null }), ["rmm:view", "rmm:act"]);
    await screen.findByText("No agent");
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
  });

  it("says where a merged device went, or that it was removed, and offers no action", async () => {
    const actions = ["Approve", "Run action", "Open shell", "Scan inventory", "Revoke agent", "Remove", "Merge into the original"];
    setup(device({ status: "merged", merged_into: "d0", offline_since: "2026-01-03T00:00:00Z" }), ADMIN);
    expect(await screen.findByRole("link", { name: "host-0" })).toHaveAttribute("href", "/rmm/devices/d0");
    expect(screen.getByText(/Merged into/)).toBeTruthy();
    for (const name of actions) expect(screen.queryByRole("button", { name })).toBeNull();
    cleanup();
    setup(device({ status: "archived" }), ADMIN);
    expect(await screen.findByText("Removed", { selector: "p" })).toBeTruthy();
    await screen.findByText("status_changed");
    for (const name of actions) expect(screen.queryByRole("button", { name })).toBeNull();
  });
});
