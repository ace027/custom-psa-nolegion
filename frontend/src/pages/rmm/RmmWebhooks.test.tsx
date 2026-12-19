import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import RmmWebhooks from "./RmmWebhooks";

const HOOK = { id: "w1", url: "https://a.example/hook", event_types: ["device.created", "device.offline"], client_ids: null, status: "active", created_at: "2026-01-01T00:00:00Z", created_by: "ann", updated_at: "2026-01-01T00:00:00Z", has_prev_secret: true, prev_expires_at: "2026-02-01T00:00:00Z" };
const dead = (n: number) => ({ delivery_id: `d${n}`, event_id: `e${n}`, event_type: "device.created", resource_type: "device", resource_id: `dev${n}`, attempts: 5, last_status: 500, last_error: `boom ${n}`, created_at: "2026-01-01T00:00:00Z" });

function setup(opts: { hooks?: unknown[]; listStatus?: number; replayStatus?: number } = {}) {
  const calls: { path: string; query: string; method: string; body: string | null }[] = [];
  let hooks = opts.hooks ?? [HOOK];
  vi.stubGlobal("fetch", vi.fn((raw: string, init?: RequestInit) => {
    const [p, query = ""] = raw.split("?");
    const path = p.replace("/api/v1", "");
    const method = init?.method ?? "GET";
    calls.push({ path, query, method, body: (init?.body as string) ?? null });
    const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status }));
    if (path === "/auth/me") return json({ id: 1, permissions: ["rmm:admin"] });
    if (path === "/rmm/proxy/webhooks" && method === "GET")
      return opts.listStatus ? json({ detail: { code: "rmm_forbidden", rmm: "admin only" } }, opts.listStatus) : json(hooks);
    if (path === "/rmm/proxy/webhooks" && method === "POST") { hooks = [HOOK]; return json({ id: "w2", url: "https://b.example", event_types: ["device.created"], client_ids: null, secret: "SECRET-CREATE" }, 201); }
    if (path === "/rmm/proxy/webhooks/w1/rotate") return json({ secret: "SECRET-ROTATE" });
    if (path === "/rmm/proxy/webhooks/w1" && method === "DELETE") return Promise.resolve(new Response(null, { status: 204 }));
    if (path === "/rmm/proxy/webhooks/w1/dead-letters")
      return json(query.includes("before=cur1") ? { items: [dead(2)], next_before: null } : { items: [dead(1)], next_before: "cur1" });
    if (path === "/rmm/proxy/webhooks/deliveries/d1/replay")
      return opts.replayStatus ? json({ detail: "already replayed" }, opts.replayStatus) : Promise.resolve(new Response(null, { status: 204 }));
    return json({}, 404);
  }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><RmmWebhooks /></MemoryRouter>
    </QueryClientProvider>,
  );
  return calls;
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const fillCreate = (url: string) => {
  fireEvent.change(screen.getByLabelText(/^URL/), { target: { value: url } });
};

describe("RmmWebhooks", () => {
  it("lists webhooks with all-clients, status and old-secret note", async () => {
    setup();
    expect(await screen.findByText("https://a.example/hook")).toBeTruthy();
    expect(screen.getByText("device.created, device.offline")).toBeTruthy();
    expect(screen.getByText(/All linked clients/)).toBeTruthy();
    expect(screen.getByText(/Old secret valid until/)).toBeTruthy();
    expect(screen.getByText("active")).toBeTruthy();
  });

  it("shows the empty state with the create form", async () => {
    setup({ hooks: [] });
    expect(await screen.findByText(/No webhooks yet/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Create webhook" })).toBeTruthy();
  });

  it("validates, posts, shows the secret once and clears it on dismiss", async () => {
    const calls = setup();
    await screen.findByText("https://a.example/hook");
    fireEvent.click(screen.getByRole("button", { name: "Create webhook" }));
    expect(await screen.findByText(/must start with https/)).toBeTruthy();
    expect(screen.getByText(/at least one event type/)).toBeTruthy();
    fillCreate("http://insecure.example");
    fireEvent.click(screen.getByLabelText("device.created"));
    fireEvent.click(screen.getByRole("button", { name: "Create webhook" }));
    expect(await screen.findByText(/must start with https/)).toBeTruthy();
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    fillCreate("https://b.example");
    fireEvent.click(screen.getByRole("button", { name: "Create webhook" }));
    expect(await screen.findByDisplayValue("SECRET-CREATE")).toBeTruthy();
    expect(screen.getByText("Shown once. Store it now.")).toBeTruthy();
    expect(JSON.parse(calls.find((c) => c.method === "POST")!.body!)).toEqual({ url: "https://b.example", event_types: ["device.created"] });
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(screen.queryByDisplayValue("SECRET-CREATE")).toBeNull());
  });

  it("rotates and shows the new secret", async () => {
    const calls = setup();
    fireEvent.click(await screen.findByRole("button", { name: /Rotate secret/ }));
    expect(await screen.findByDisplayValue("SECRET-ROTATE")).toBeTruthy();
    expect(calls.some((c) => c.path === "/rmm/proxy/webhooks/w1/rotate" && c.method === "POST")).toBe(true);
  });

  it("deletes only after confirming", async () => {
    const calls = setup();
    fireEvent.click(await screen.findByRole("button", { name: /^Delete https/ }));
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Delete webhook" }));
    await waitFor(() => expect(calls.some((c) => c.method === "DELETE" && c.path === "/rmm/proxy/webhooks/w1")).toBe(true));
  });

  it("lists dead letters, loads more with before and replays", async () => {
    const calls = setup();
    fireEvent.click(await screen.findByRole("button", { name: "Dead letters" }));
    expect(await screen.findByText("boom 1")).toBeTruthy();
    expect(calls.find((c) => c.path.endsWith("dead-letters"))!.query).toContain("limit=50");
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText("boom 2")).toBeTruthy();
    expect(calls.some((c) => c.query.includes("before=cur1"))).toBe(true);
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Replay device.created dev1/ }));
    await waitFor(() => expect(calls.some((c) => c.path === "/rmm/proxy/webhooks/deliveries/d1/replay" && c.method === "POST")).toBe(true));
  });

  it("shows the RMM error when a replay is refused", async () => {
    setup({ replayStatus: 409 });
    fireEvent.click(await screen.findByRole("button", { name: "Dead letters" }));
    await screen.findByText("boom 1");
    fireEvent.click(screen.getByRole("button", { name: /Replay/ }));
    expect(await screen.findByText(/already replayed/)).toBeTruthy();
  });

  it("shows the rmm_forbidden banner", async () => {
    setup({ listStatus: 403 });
    expect(await screen.findByText(/The RMM refused this request/)).toBeTruthy();
  });
});
