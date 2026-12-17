import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Timesheet from "./pages/Timesheet";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const me = { id: 1, email: "u@example.com", display_name: "Una User", role: "tech", permissions: ["time:write"] };
const entry = (over = {}) => ({ kind: "ticket", id: 1, work_date: "2026-12-12", label: "#10001 Front desk printer offline", detail: "Remote", ticket_id: 1, minutes_actual: 20, minutes_billable: 30, billable: true, note: "Initial triage", invoiced: false, ...over });
const sheet = (over = {}) => ({
  status: "open", return_reason: null, user_id: 1, user_name: "Una User", week_start: "2026-12-07", week_end: "2026-12-13",
  total_minutes: 340, billable_minutes: 360, internal_minutes: 0,
  days: Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-${String(7 + i).padStart(2, "0")}`, minutes: i === 5 ? 340 : 0, billable_minutes: 0 })),
  entries: [entry()], ...over,
});

function setup(body: unknown) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (raw: string, init: RequestInit = {}) => {
    const url = new URL(raw, "http://test");
    calls.push(`${init.method ?? "GET"} ${url.pathname}`);
    if (url.pathname === "/api/v1/auth/me") return json(me);
    if (url.pathname === "/api/v1/timesheet") return json(body);
    if (url.pathname === "/api/v1/time-categories") return json([{ id: 4, name: "Training", archived_at: null, is_default: false }]);
    return json({});
  }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><Timesheet /></MemoryRouter>
    </QueryClientProvider>,
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("timesheet", () => {
  it("words the summary and explains the rounding when billable differs", async () => {
    setup(sheet());
    expect(await screen.findByText(/Logged/)).toHaveTextContent("Logged 5h 40m · Billable 6h 00m (rounded up to 15 min per entry) · Internal 0h 00m");
    expect(screen.getByRole("columnheader", { name: "Time" })).toBeInTheDocument();
    expect(screen.getByText("0h 20m")).toBeInTheDocument();
  });

  it("omits the rounding note when billable equals logged", async () => {
    setup(sheet({ billable_minutes: 340 }));
    expect(await screen.findByText(/Logged/)).toHaveTextContent("Logged 5h 40m · Billable 5h 40m · Internal 0h 00m");
    expect(screen.queryByText(/rounded up/)).not.toBeInTheDocument();
  });

  it("confirms Void inline, naming the duration and ticket, and posts only on confirm", async () => {
    const calls = setup(sheet());
    fireEvent.click(await screen.findByRole("button", { name: "Void" }));
    const ask = screen.getByRole("group", { name: "Confirm" });
    expect(ask).toHaveTextContent("Void 0h 20m on #10001 Front desk printer offline? It is removed from the ticket too.");
    expect(calls.some((c) => c.startsWith("POST"))).toBe(false);
    fireEvent.click(within(ask).getByRole("button", { name: "Void" }));
    await waitFor(() => expect(calls).toContain("POST /api/v1/time-entries/1/void"));
  });

  it("hides Void on a submitted week and shows a sentence-case status badge", async () => {
    setup(sheet({ status: "submitted" }));
    expect(await screen.findByText("Submitted")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Void" })).not.toBeInTheDocument();
  });

  it("has one Internal time card; Start timer instead waits for a category", async () => {
    const calls = setup(sheet());
    const start = await screen.findByRole("button", { name: "Start timer instead" });
    expect(start).toBeDisabled();
    expect(screen.getByText("Choose a category first")).toBeInTheDocument();
    expect(screen.getAllByLabelText("Category")).toHaveLength(1);
    await screen.findByRole("option", { name: "Training" });
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "4" } });
    expect(start).toBeEnabled();
    expect(screen.queryByText("Choose a category first")).not.toBeInTheDocument();
    fireEvent.click(start);
    await waitFor(() => expect(calls).toContain("POST /api/v1/timer/start"));
  });
});
