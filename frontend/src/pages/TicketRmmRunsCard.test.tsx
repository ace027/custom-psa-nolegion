import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Ticket } from "../api";
import TicketRmmRunsCard from "./TicketRmmRunsCard";

const TICKET = { id: 7, number: 7 } as Ticket;
const run = (id: number, status: string, over: object = {}) => ({
  id, ticket_id: 7, cmd_id: `c${id}`, device_id: "d1", agent_id: "a1", definition_content_id: "cid-1", title: `Clear temp ${id}`, status,
  reason: null, started_by: "ann", created_at: "2026-01-02T10:00:00Z", finished_at: status === "queued" ? null : "2026-01-02T10:01:00Z", time_entry_id: null, ...over,
});
const CATALOG = [{ id: "i1", content_id: "cid-1", version: 1, title: "Clear temp", capability: "fs.cleanup", reversible: false, uploaded_at: "2026-01-01T00:00:00Z", params: [] }];

function setup(runs: () => unknown[], perms = ["rmm:view", "rmm:act", "ticket:write"], listStatus = 200) {
  const calls: { path: string; method: string; body: string | null }[] = [];
  vi.stubGlobal("fetch", vi.fn((raw: string, init?: RequestInit) => {
    const path = raw.split("?")[0].replace("/api/v1", "");
    const method = init?.method ?? "GET";
    const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status }));
    calls.push({ path, method, body: (init?.body as string) ?? null });
    if (path === "/auth/me") return json({ id: 1, permissions: perms });
    if (path === "/tickets/7/rmm-runs" && method === "POST") return json(run(9, "queued"), 201);
    if (path === "/tickets/7/rmm-runs") return listStatus === 200 ? json(runs()) : json({ detail: "This ticket has no RMM device" }, listStatus);
    if (path === "/rmm/proxy/catalog") return json(CATALOG);
    return Promise.resolve(new Response("{}", { status: 404 }));
  }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><TicketRmmRunsCard ticket={TICKET} /></MemoryRouter>
    </QueryClientProvider>,
  );
  return calls;
}
const listCalls = (calls: { path: string; method: string }[]) => calls.filter((c) => c.path === "/tickets/7/rmm-runs" && c.method === "GET").length;

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("TicketRmmRunsCard", () => {
  it("renders runs and the empty state", async () => {
    setup(() => [run(2, "failed", { reason: "agent_version" }), run(1, "succeeded")]);
    expect(await screen.findByText("Clear temp 2")).toBeTruthy();
    expect(screen.getByText("Failed")).toBeTruthy();
    expect(screen.getByText("Reason: agent_version")).toBeTruthy();
    expect(screen.getByText("Succeeded")).toBeTruthy();
    cleanup();
    setup(() => []);
    expect(await screen.findByText(/No RMM actions have been run/)).toBeTruthy();
  });

  it("starts a run through the ticket endpoint", async () => {
    const calls = setup(() => []);
    fireEvent.click(await screen.findByRole("button", { name: "Run action" }));
    const select = await screen.findByLabelText(/Action/);
    await screen.findByRole("option", { name: "Clear temp" });
    fireEvent.change(select, { target: { value: "cid-1" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Run action" }).pop()!);
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.path === "/tickets/7/rmm-runs")).toBe(true));
    expect(JSON.parse(calls.find((c) => c.method === "POST")!.body!)).toEqual({ definition_content_id: "cid-1", params: {} });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("polls while a run is unfinished and stops once all finish", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let status = "queued";
    const calls = setup(() => [run(1, status)]);
    await screen.findByText("Queued");
    const n = listCalls(calls);
    await act(async () => { await vi.advanceTimersByTimeAsync(10_100); });
    expect(listCalls(calls)).toBe(n + 1);
    status = "succeeded";
    await act(async () => { await vi.advanceTimersByTimeAsync(10_100); });
    await screen.findByText("Succeeded");
    const done = listCalls(calls);
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(listCalls(calls)).toBe(done);
  });

  it("hides the run button without rmm:act", async () => {
    setup(() => [run(1, "succeeded")], ["rmm:view"]);
    await screen.findByText("Clear temp 1");
    expect(screen.queryByRole("button", { name: "Run action" })).toBeNull();
  });

  it("shows the no-device message on 409", async () => {
    setup(() => [], undefined, 409);
    expect(await screen.findByText("This ticket has no RMM device.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Run action" })).toBeNull();
  });
});
