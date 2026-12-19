import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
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
];

function setup(deviceResponse: () => Response = () => new Response(JSON.stringify(DEVICE)), perms: string[] = ["rmm:view"], actionStatus = 204) {
  const calls: { path: string; method: string; body: string | null }[] = [];
  vi.stubGlobal("fetch", vi.fn((raw: string, init?: RequestInit) => {
    const path = raw.split("?")[0].replace("/api/v1", "");
    const json = (b: unknown) => Promise.resolve(new Response(JSON.stringify(b)));
    calls.push({ path, method: init?.method ?? "GET", body: (init?.body as string) ?? null });
    if (path === "/auth/me") return json({ id: 1, permissions: perms });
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
    if (path === "/rmm/proxy/audit") return json({ items: AUDIT, next_cursor: null });
    return Promise.resolve(new Response("{}", { status: 404 }));
  }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/rmm/devices/d1"]}>
        <Routes><Route path="/rmm/devices/:id" element={<RmmDevice />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return calls;
}
const PENDING = () => new Response(JSON.stringify({ ...DEVICE, status: "pending_review", agent: null }));
const posts = <T extends { method: string }>(calls: T[]) => calls.filter((c) => c.method === "POST");

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("RmmDevice", () => {
  it("renders summary, inventory, a sparkline, events, filtered audit rows and the PSA links", async () => {
    setup();
    expect(await screen.findByRole("heading", { name: "host-1" })).toBeTruthy();
    expect(await screen.findByText("Version 1.2.3, online")).toBeTruthy();
    expect(await screen.findByText("Acme", { selector: "dd" })).toBeTruthy();
    expect(screen.getByText("EPYC")).toBeTruthy();
    expect(screen.getByText("16.0 GB")).toBeTruthy();
    expect(await screen.findByRole("img", { name: "CPU usage, last 24 hours" })).toBeTruthy();
    expect(screen.getByText("No data in the last 24 hours")).toBeTruthy();
    expect(await screen.findByText("status_changed")).toBeTruthy();
    expect(await screen.findByText("device.approve")).toBeTruthy();
    expect(screen.getByText("agent.revoke")).toBeTruthy();
    expect(screen.queryByText("device.reject")).toBeNull();
    expect(await screen.findByRole("link", { name: "host-1 asset" })).toHaveAttribute("href", "/organizations/1?tab=devices");
    expect(screen.getByRole("link", { name: /Disk full/ })).toHaveAttribute("href", "/tickets/42");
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
});
