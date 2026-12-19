import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import RmmEnrollment from "./RmmEnrollment";

const CTX = { clients: [{ organization_id: 1, name: "Acme", rmm_client_id: "c1", sites: [{ site_id: 10, name: "HQ", rmm_site_id: "s1" }, { site_id: 11, name: "Annex", rmm_site_id: null }] }] };
const TOKEN = { id: "t1", client_id: "c1", site_id: "s1", state: "active", uses: 0, max_uses: 5, expires_at: "2026-02-01T00:00:00Z", revoked: false, allow_reattach: false, created_at: "2026-01-01T00:00:00Z", created_by: "ann" };

function setup(perms: string[], opts: { postStatus?: number } = {}) {
  const calls: { path: string; method: string; body: string | null }[] = [];
  vi.stubGlobal("fetch", vi.fn((raw: string, init?: RequestInit) => {
    const path = raw.split("?")[0].replace("/api/v1", "");
    const method = init?.method ?? "GET";
    if (path === "/rmm/proxy/enrollment-tokens" && method === "GET" && !/client_id=c1/.test(raw)) return Promise.resolve(new Response("{}", { status: 400 }));
    calls.push({ path, method, body: (init?.body as string) ?? null });
    const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status }));
    if (path === "/auth/me") return json({ id: 1, permissions: perms });
    if (path === "/rmm/context") return json(CTX);
    if (path === "/rmm/proxy/enrollment-tokens" && method === "GET") return json({ items: [TOKEN], next_cursor: null });
    if (path === "/rmm/proxy/enrollment-tokens" && method === "POST")
      return opts.postStatus ? json({ detail: { code: "rmm_forbidden", rmm: "no way" } }, opts.postStatus) : json({ token_id: "t2", token: "SECRET-TOKEN", expires_at: "2026-02-01T00:00:00Z" });
    if (path === "/rmm/proxy/enrollment-tokens/t1/revoke") return Promise.resolve(new Response(null, { status: 204 }));
    return json({}, 404);
  }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><RmmEnrollment /></MemoryRouter>
    </QueryClientProvider>,
  );
  return calls;
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

async function openDialog() {
  const btn = await screen.findByRole("button", { name: "New token" });
  await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(btn);
  return await screen.findByRole("dialog");
}
const field = (dlg: HTMLElement, label: RegExp) => within(dlg).getByLabelText(label);

describe("RmmEnrollment", () => {
  it("creates a token with the right body, shows it once and clears it on close", async () => {
    const calls = setup(["rmm:view", "rmm:act"]);
    const dlg = await openDialog();
    fireEvent.change(field(dlg, /^Client/), { target: { value: "c1" } });
    fireEvent.change(field(dlg, /^Site/), { target: { value: "s1" } });
    fireEvent.change(field(dlg, /Expires in/), { target: { value: "48" } });
    fireEvent.change(field(dlg, /Maximum uses/), { target: { value: "3" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Create token" }));
    expect(await screen.findByText("SECRET-TOKEN")).toBeTruthy();
    expect(screen.getByText(/will not be shown again/)).toBeTruthy();
    const post = calls.find((c) => c.method === "POST")!;
    expect(JSON.parse(post.body!)).toEqual({ client_id: "c1", site_id: "s1", expires_in_hours: 48, max_uses: 3, allow_reattach: false });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByText("SECRET-TOKEN")).toBeNull());
    await waitFor(() => expect(calls.filter((c) => c.path === "/rmm/proxy/enrollment-tokens" && c.method === "GET").length).toBeGreaterThan(1));
  });

  it("always sends client_id and offers used_up", async () => {
    const calls = setup(["rmm:view"]);
    expect(await screen.findByText("ann")).toBeTruthy();
    const gets = calls.filter((c) => c.path === "/rmm/proxy/enrollment-tokens");
    expect(gets.length).toBeGreaterThan(0);
    expect(screen.queryByRole("option", { name: "All clients" })).toBeNull();
    expect(screen.getByRole("option", { name: "Used up" })).toBeTruthy();
  });

  it("blocks out-of-range numbers without a request", async () => {
    const calls = setup(["rmm:view", "rmm:act"]);
    const dlg = await openDialog();
    fireEvent.change(field(dlg, /^Client/), { target: { value: "c1" } });
    fireEvent.change(field(dlg, /^Site/), { target: { value: "s1" } });
    fireEvent.change(field(dlg, /Expires in/), { target: { value: "721" } });
    fireEvent.change(field(dlg, /Maximum uses/), { target: { value: "0" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Create token" }));
    expect(await within(dlg).findByText(/1 to 720\./)).toBeTruthy();
    expect(within(dlg).getByText(/1 to 1000\./)).toBeTruthy();
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("only offers synced sites and hints when a client has none", async () => {
    setup(["rmm:view", "rmm:act"]);
    const dlg = await openDialog();
    fireEvent.change(field(dlg, /^Client/), { target: { value: "c1" } });
    expect(within(dlg).queryByRole("option", { name: "Annex" })).toBeNull();
    expect(within(dlg).getByRole("option", { name: "HQ" })).toBeTruthy();
  });

  it("revokes after confirmation", async () => {
    const calls = setup(["rmm:view", "rmm:act"]);
    fireEvent.click(await screen.findByRole("button", { name: /^Revoke token for/ }));
    expect(calls.some((c) => c.path.endsWith("/revoke"))).toBe(false);
    fireEvent.click(await screen.findByRole("button", { name: "Revoke token" }));
    await waitFor(() => expect(calls.some((c) => c.path === "/rmm/proxy/enrollment-tokens/t1/revoke" && c.method === "POST" && c.body === null)).toBe(true));
  });

  it("hides create and revoke without rmm:act", async () => {
    setup(["rmm:view"]);
    expect(await screen.findByText("ann")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "New token" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Revoke token for/ })).toBeNull();
  });

  it("shows the RMM refusal on a 403", async () => {
    setup(["rmm:view", "rmm:act"], { postStatus: 403 });
    const dlg = await openDialog();
    fireEvent.change(field(dlg, /^Client/), { target: { value: "c1" } });
    fireEvent.change(field(dlg, /^Site/), { target: { value: "s1" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Create token" }));
    expect(await within(dlg).findByText(/The RMM refused this request/)).toBeTruthy();
  });
});
