import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import RmmCatalog from "./RmmCatalog";

const ITEM = (id: string, capability: string) => ({ id, content_id: `cid-${id}`, version: 2, title: `Title ${id}`, capability, reversible: false, params: [], uploaded_at: "2026-01-01T00:00:00Z" });

function setup(opts: { put?: { status: number; body: unknown }; listStatus?: number } = {}) {
  const calls: { path: string; method: string; body: unknown; type: string | null }[] = [];
  vi.stubGlobal("fetch", vi.fn((raw: string, init?: RequestInit) => {
    const path = raw.split("?")[0].replace("/api/v1", "");
    const method = init?.method ?? "GET";
    calls.push({ path, method, body: init?.body, type: (init?.headers as Record<string, string> | undefined)?.["Content-Type"] ?? null });
    const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status }));
    if (path === "/auth/me") return json({ id: 1, permissions: ["rmm:admin"] });
    if (path === "/rmm/proxy/catalog" && method === "GET")
      return opts.listStatus ? json({ detail: { code: "rmm_forbidden", rmm: "admin only" } }, opts.listStatus) : json([ITEM("a", "fs.cleanup"), ITEM("b", "service.control"), ITEM("c", "fs.cleanup")]);
    if (path === "/rmm/proxy/catalog" && method === "PUT") return json(opts.put?.body, opts.put?.status ?? 201);
    return json({}, 404);
  }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><RmmCatalog /></MemoryRouter>
    </QueryClientProvider>,
  );
  return calls;
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const pick = () => {
  const file = new File(["signed-bytes"], "def.bin");
  fireEvent.change(screen.getByLabelText(/Signed definition file/), { target: { files: [file] } });
  return file;
};

describe("RmmCatalog", () => {
  it("lists entries grouped by capability", async () => {
    setup();
    expect(await screen.findByText("Title a")).toBeTruthy();
    expect(screen.getByRole("region", { name: "fs.cleanup" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "service.control" })).toBeTruthy();
    expect(screen.getAllByText(/v2/).length).toBe(3);
  });

  it("disables Upload until a file is picked, then sends the bytes as octet-stream", async () => {
    const calls = setup({ put: { status: 201, body: { content_id: "cid-n", id: "new.def", version: 3, capability: "x", new: true } } });
    await screen.findByText("Title a");
    const btn = screen.getByRole("button", { name: "Upload" }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    const file = pick();
    expect(btn.disabled).toBe(false);
    fireEvent.click(btn);
    expect(await screen.findByText("Stored new.def v3")).toBeTruthy();
    const put = calls.find((c) => c.method === "PUT")!;
    expect(put.body).toBe(file);
    expect(put.type).toBe("application/octet-stream");
    await waitFor(() => expect(calls.filter((c) => c.method === "GET" && c.path === "/rmm/proxy/catalog").length).toBeGreaterThan(1));
  });

  it("says when the definition was already stored", async () => {
    setup({ put: { status: 200, body: { content_id: "cid-n", id: "old.def", version: 1, capability: "x", new: false } } });
    await screen.findByText("Title a");
    pick();
    fireEvent.click(screen.getByRole("button", { name: "Upload" }));
    expect(await screen.findByText("old.def v1 was already stored")).toBeTruthy();
  });

  it("shows the RMM message on a 422", async () => {
    setup({ put: { status: 422, body: { detail: "bad signature" } } });
    await screen.findByText("Title a");
    pick();
    fireEvent.click(screen.getByRole("button", { name: "Upload" }));
    expect(await screen.findByText("bad signature")).toBeTruthy();
  });

  it("shows the rmm_forbidden banner", async () => {
    setup({ listStatus: 403 });
    expect(await screen.findByText(/The RMM refused this request/)).toBeTruthy();
  });
});
