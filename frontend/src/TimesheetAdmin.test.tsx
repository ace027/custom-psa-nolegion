import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Timesheet from "./pages/Timesheet";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const admin = { id: 1, email: "a@example.com", display_name: "Ada Admin", role: "admin", permissions: ["time:write", "timesheet:approve"] };
const users = [admin, { id: 2, display_name: "Tess Tech", role: "tech", is_active: true }, { id: 3, display_name: "Bill Books", role: "billing", is_active: true }].map((u) => ({ is_active: true, ...u }));
const entry = (over = {}) => ({ kind: "ticket", id: 7, work_date: "2026-12-08", label: "#10001 Printer", detail: "Remote", type_id: 1, entry_type: "labour", ticket_id: 1, minutes_actual: 20, minutes_billable: 30, billable: true, note: "Triage", invoiced: false, ...over });
const sheet = (over = {}) => ({
  status: "open", return_reason: null, user_id: 2, user_name: "Tess Tech", week_start: "2026-12-07", week_end: "2026-12-13",
  total_minutes: 20, billable_minutes: 30, internal_minutes: 0,
  days: Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-${String(7 + i).padStart(2, "0")}`, minutes: 0, billable_minutes: 0 })),
  entries: [entry()], ...over,
});

function setup(body: unknown, me: object = admin, path = "/timesheet?week=2026-12-07&user=2") {
  const calls: { call: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (raw: string, init: RequestInit = {}) => {
    const url = new URL(raw, "http://test");
    calls.push({ call: `${init.method ?? "GET"} ${url.pathname.replace("/api/v1", "")}${url.search}`, body: init.body ? JSON.parse(String(init.body)) : null });
    if (url.pathname === "/api/v1/auth/me") return json(me);
    if (url.pathname === "/api/v1/timesheet") return json(body);
    if (url.pathname === "/api/v1/users") return json(users);
    if (url.pathname === "/api/v1/work-types") return json([{ id: 1, name: "Remote" }, { id: 2, name: "Onsite" }]);
    if (url.pathname === "/api/v1/time-categories") return json([{ id: 4, name: "Training" }]);
    if (url.pathname === "/api/v1/timesheets") return json([]);
    return json({});
  }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}><Timesheet /></MemoryRouter>
    </QueryClientProvider>,
  );
  return calls;
}
const sent = (calls: { call: string; body: unknown }[], call: string) => calls.find((c) => c.call === call)?.body;

afterEach(() => vi.unstubAllGlobals());

describe("an admin on someone else's week", () => {
  it("opens the week from the link and lists only people who log time", async () => {
    const calls = setup(sheet());
    expect(await screen.findByRole("heading", { name: "Tess Tech's timesheet" })).toBeInTheDocument();
    expect(calls.map((c) => c.call)).toContain("GET /timesheet?week_start=2026-12-07&user_id=2");
    await screen.findByRole("option", { name: "Tess Tech" });
    expect(screen.queryByRole("option", { name: "Bill Books" })).toBeNull();
    expect(screen.queryByText("Timesheet approvals")).toBeNull();
    expect(screen.queryByRole("button", { name: "Start timer instead" })).toBeNull();
  });

  it("sends only the changed fields of an entry", async () => {
    const calls = setup(sheet());
    fireEvent.click(await screen.findByRole("button", { name: "Edit #10001 Printer" }));
    const form = screen.getByRole("form", { name: "Edit #10001 Printer" });
    expect(within(form).getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(within(form).getByLabelText("Minutes"), { target: { value: "45" } });
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent(calls, "PATCH /time-entries/7")).toEqual({ minutes: 45 }));
  });

  it("logs internal time for that person, dated in the week shown", async () => {
    const calls = setup(sheet());
    await screen.findByRole("option", { name: "Training" });
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Minutes"), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(sent(calls, "POST /internal-time")).toMatchObject({ user_id: 2, work_date: "2026-12-07", minutes: 15 }));
  });

  it("reopens an approved week only with a reason, and warns about payroll", async () => {
    const calls = setup(sheet({ status: "approved" }));
    fireEvent.click(await screen.findByRole("button", { name: "Return to correct" }));
    const ask = screen.getByRole("group", { name: "Confirm" });
    expect(ask).toHaveTextContent(/already exported for payroll/);
    expect(within(ask).getByRole("button", { name: /Return week/ })).toBeDisabled();
    fireEvent.change(within(ask).getByLabelText("Reason"), { target: { value: "Wrong day" } });
    fireEvent.click(within(ask).getByRole("button", { name: "Return week" }));
    await waitFor(() => expect(sent(calls, "POST /timesheet/return")).toEqual({ user_id: 2, week_start: "2026-12-07", reason: "Wrong day" }));
  });

  it("submits the week for that person after confirming", async () => {
    const calls = setup(sheet({ status: "returned", return_reason: "Wrong day" }));
    fireEvent.click(await screen.findByRole("button", { name: "Submit week" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Confirm" })).getByRole("button", { name: "Submit week" }));
    await waitFor(() => expect(sent(calls, "POST /timesheet/submit")).toEqual({ week_start: "2026-12-07", user_id: 2 }));
  });

  it("offers no changes to invoiced time", async () => {
    setup(sheet({ entries: [entry({ invoiced: true })] }));
    await screen.findByText(/invoiced/);
    expect(screen.queryByRole("button", { name: /Edit|Void/ })).toBeNull();
  });
});

it("ignores the person in the link for anyone who is not an admin", async () => {
  const calls = setup(sheet(), { ...admin, id: 5, role: "manager" });
  expect(await screen.findByRole("heading", { name: "My timesheet" })).toBeInTheDocument();
  await waitFor(() => expect(calls.map((c) => c.call)).toContain("GET /timesheet?week_start=2026-12-07"));
  expect(screen.queryByLabelText("Whose timesheet")).toBeNull();
});

it("lists what an admin changed for the person whose week it is", async () => {
  const change = { at: "2026-12-14T10:00:00Z", by: "Ada Admin", action: "changed", label: "#10001 Printer", work_date: "2026-12-08", minutes_before: 90, minutes_after: 30 };
  setup(sheet({ changes: [change, { ...change, action: "added", label: "Training", minutes_before: null, minutes_after: 15 }] }), { ...admin, id: 2, role: "tech", permissions: ["time:write"] }, "/timesheet?week=2026-12-07");
  const card = (await screen.findByText("Changes an admin made to your time")).closest("section, div")!.parentElement!;
  expect(card).toHaveTextContent("Ada Admin changed #10001 Printer on Tue 8 Dec 2026: 1h 30m to 0h 30m");
  expect(card).toHaveTextContent("Ada Admin added Training on Tue 8 Dec 2026 (0h 15m)");
});
