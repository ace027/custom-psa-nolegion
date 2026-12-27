import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const sign = vi.hoisted(() => vi.fn());
vi.mock("./webauthn", () => ({ signGrant: sign }));

import ShellDialog from "./ShellDialog";

const SIGNED = { credential_id_b64url: "cred", authenticator_data_b64url: "ad", client_data_json_b64url: "cd", signature_b64url: "sig" };
const grant = (over: object = {}) => ({
  grant_id_b64url: "g1", grant_cbor_b64url: "cbor", challenge_b64url: "chal", rp_id: "psa.example", allow_credentials: ["cred"],
  open_by: Math.floor(Date.now() / 1000) + 60, ...over,
});

function setup({ wsBase = "wss://rmm.example" as string | null, grantRes = () => new Response(JSON.stringify(grant()), { status: 201 }), openStatus = 200, os = "windows", canSystem = true, tools = false, keys = null as object[] | Promise<object[]> | null } = {}) {
  const calls: { path: string; method: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn((raw: string, init?: RequestInit) => {
    const path = raw.replace("/api/v1", "");
    const method = init?.method ?? "GET";
    calls.push({ path, method, body: init?.body ? JSON.parse(init.body as string) : null });
    if (path === "/auth/rmm/status") return Promise.resolve(new Response(JSON.stringify({ connected: true, configured: true, connect_url: "/x", ws_base: wsBase })));
    if (path === "/rmm/proxy/agents/ag1/shell") return Promise.resolve(grantRes());
    if (path === "/rmm/proxy/shell-sessions/g1/open")
      return Promise.resolve(openStatus === 200
        ? new Response(JSON.stringify({ session_id: "s1", ws_ticket: "t", ws_url: "/api/v1/shell-sessions/s1/ws?ticket=t" }))
        : new Response(JSON.stringify({ error: "expired" }), { status: openStatus }));
    if (path === "/rmm/proxy/technicians/me/credentials" && keys) return Promise.resolve(keys).then((items) => new Response(JSON.stringify({ items })));
    return Promise.resolve(new Response("{}", { status: 404 }));
  }));
  const onOpened = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><ShellDialog agentId="ag1" osFamily={os} canSystem={canSystem} tools={tools} onOpened={onOpened} onClose={vi.fn()} /></MemoryRouter>
    </QueryClientProvider>,
  );
  return { calls, onOpened };
}
const posts = <T extends { method: string }>(calls: T[]) => calls.filter((c) => c.method === "POST");
const submit = async () => {
  const b = await screen.findByRole("button", { name: "Open shell" });
  await waitFor(() => expect(b).not.toBeDisabled());
  fireEvent.click(b);
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); sign.mockReset(); });

describe("ShellDialog", () => {
  it("grants, signs with the challenge and allowed keys, opens with the four fields and passes the session on", async () => {
    sign.mockResolvedValue(SIGNED);
    const { calls, onOpened } = setup();
    expect(screen.getByLabelText("Shell")).toHaveValue("powershell");
    fireEvent.change(screen.getByLabelText("Longest session"), { target: { value: "4" } });
    await submit();
    await waitFor(() => expect(onOpened).toHaveBeenCalledWith({ session_id: "s1", ws_url: "/api/v1/shell-sessions/s1/ws?ticket=t" }));
    expect(posts(calls).map((c) => [c.path, c.body])).toEqual([
      ["/rmm/proxy/agents/ag1/shell", { shell: "powershell", max_duration_secs: 14400, run_as: "system" }],
      ["/rmm/proxy/shell-sessions/g1/open", SIGNED],
    ]);
    expect(sign).toHaveBeenCalledWith(expect.objectContaining({ challenge_b64url: "chal", allow_credentials: ["cred"], rp_id: "psa.example" }));
  });

  it("defaults to sh off Windows", () => {
    setup({ os: "linux" });
    expect(screen.getByLabelText("Shell")).toHaveValue("sh");
  });

  it("links to the profile keys section when the RMM refuses for want of a key (403) or allows no credentials", async () => {
    setup({ grantRes: () => new Response(JSON.stringify({ detail: { code: "rmm_forbidden", rmm: null } }), { status: 403 }) });
    await submit();
    expect(await screen.findByRole("link", { name: "Register a hardware key" })).toHaveAttribute("href", "/profile#hardware-keys");
    cleanup();
    const { calls } = setup({ grantRes: () => new Response(JSON.stringify(grant({ allow_credentials: [] })), { status: 201 }) });
    await submit();
    expect(await screen.findByRole("link", { name: "Register a hardware key" })).toBeTruthy();
    expect(sign).not.toHaveBeenCalled();
    expect(posts(calls)).toHaveLength(1);
  });

  it("explains a 409 at grant as an inactive agent", async () => {
    setup({ grantRes: () => new Response(JSON.stringify({ error: "agent is not active" }), { status: 409 }) });
    await submit();
    expect(await screen.findByText(/The agent is not active/)).toBeTruthy();
  });

  it("stays in the dialog and opens nothing when the key prompt is cancelled", async () => {
    sign.mockRejectedValue(new DOMException("cancelled", "NotAllowedError"));
    const { calls, onOpened } = setup();
    await submit();
    expect(await screen.findByText("The key prompt was cancelled. Nothing was opened.")).toBeTruthy();
    expect(posts(calls).map((c) => c.path)).toEqual(["/rmm/proxy/agents/ag1/shell"]);
    expect(onOpened).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("does not open a shell that resolves after Cancel", async () => {
    let release!: (s: typeof SIGNED) => void;
    sign.mockReturnValue(new Promise((r) => { release = r; }));
    const { calls, onOpened } = setup();
    await submit();
    await waitFor(() => expect(sign).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    release(SIGNED);
    await waitFor(() => expect(posts(calls).map((c) => c.path)).toContain("/rmm/proxy/shell-sessions/g1/open"));
    await new Promise((r) => setTimeout(r, 20));
    expect(onOpened).not.toHaveBeenCalled();
  });

  it("shows the expired message on a 410 and when open_by has passed", async () => {
    sign.mockResolvedValue(SIGNED);
    setup({ openStatus: 410 });
    await submit();
    expect(await screen.findByText("The grant expired; try again.")).toBeTruthy();
    cleanup();
    const { calls } = setup({ grantRes: () => new Response(JSON.stringify(grant({ open_by: 1 })), { status: 201 }) });
    await submit();
    expect(await screen.findByText("The grant expired; try again.")).toBeTruthy();
    expect(posts(calls)).toHaveLength(1);
  });

  it("blocks the grant when the RMM has no WebSocket base", async () => {
    const { calls } = setup({ wsBase: null });
    expect(await screen.findByText("The RMM is not configured for shells.")).toBeTruthy();
    const b = screen.getByRole("button", { name: "Open shell" });
    expect(b).toBeDisabled();
    fireEvent.submit(b.closest("form")!);
    expect(posts(calls)).toHaveLength(0);
  });

  const key = (cred_id: string, last_used_at: string | null, revoked_at: string | null = null) => ({ cred_id, aaguid: null, created_at: "2026-01-01T00:00:00Z", revoked_at, last_used_at });
  const grantBody = async (calls: { method: string; path: string; body: unknown }[]) => {
    await waitFor(() => expect(posts(calls).length).toBeGreaterThan(0));
    return posts(calls)[0].body;
  };

  it("sends the chosen account on Windows", async () => {
    sign.mockResolvedValue(SIGNED);
    const { calls } = setup();
    fireEvent.change(screen.getByLabelText("Run as"), { target: { value: "user" } });
    await submit();
    expect(await grantBody(calls)).toEqual({ shell: "powershell", max_duration_secs: 3600, run_as: "user" });
  });

  it("offers only the signed-in user without the SYSTEM permission", async () => {
    sign.mockResolvedValue(SIGNED);
    const { calls } = setup({ canSystem: false });
    expect(screen.getByLabelText("Run as")).toHaveValue("user");
    expect(screen.queryByRole("option", { name: /SYSTEM/ })).toBeNull();
    await submit();
    expect(await grantBody(calls)).toEqual({ shell: "powershell", max_duration_secs: 3600, run_as: "user" });
  });

  it("offers no account and sends no run_as off Windows", async () => {
    sign.mockResolvedValue(SIGNED);
    const { calls } = setup({ os: "linux" });
    expect(screen.queryByLabelText("Run as")).toBeNull();
    await submit();
    expect(await grantBody(calls)).toEqual({ shell: "sh", max_duration_secs: 3600 });
  });

  it("asks which key when there are several, defaulting to the most recently used", async () => {
    sign.mockResolvedValue(SIGNED);
    const { calls } = setup({ keys: [key("id-aaaa", null), key("id-bbbb", "2026-02-01T00:00:00Z"), key("id-cccc", "2026-03-01T00:00:00Z")] });
    const select = await screen.findByLabelText("Hardware key");
    expect(select).toHaveValue("id-cccc");
    expect(select).toHaveTextContent("Key ending aaaa, never used");
    fireEvent.change(select, { target: { value: "id-bbbb" } });
    await submit();
    expect(await grantBody(calls)).toMatchObject({ credential_id_b64url: "id-bbbb" });
  });

  it("waits for the key list before a shell can be opened", async () => {
    let loaded!: (keys: object[]) => void;
    const { calls } = setup({ keys: new Promise<object[]>((r) => { loaded = r; }) });
    await waitFor(() => expect(calls.some((c) => c.path === "/auth/rmm/status")).toBe(true));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByRole("button", { name: "Open shell" })).toBeDisabled();
    loaded([]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Open shell" })).not.toBeDisabled());
  });

  it("shows no key choice with one active key", async () => {
    sign.mockResolvedValue(SIGNED);
    const { calls } = setup({ keys: [key("id-aaaa", null), key("id-bbbb", null, "2026-02-01T00:00:00Z")] });
    await waitFor(() => expect(calls.some((c) => c.path === "/rmm/proxy/technicians/me/credentials")).toBe(true));
    await submit();
    expect(await grantBody(calls)).not.toHaveProperty("credential_id_b64url");
    expect(screen.queryByLabelText("Hardware key")).toBeNull();
  });
});

describe("ShellDialog for live tools", () => {
  it("asks for the tools with no account and offers no shell choice", async () => {
    sign.mockResolvedValue(SIGNED);
    const { calls, onOpened } = setup({ tools: true });
    expect(screen.queryByLabelText("Shell")).toBeNull();
    expect(screen.queryByLabelText("Run as")).toBeNull();
    const b = await screen.findByRole("button", { name: "Open live tools" });
    await waitFor(() => expect(b).not.toBeDisabled());
    fireEvent.click(b);
    await waitFor(() => expect(onOpened).toHaveBeenCalled());
    expect(posts(calls)[0].body).toEqual({ shell: "tools", max_duration_secs: 3600 });
  });
});
