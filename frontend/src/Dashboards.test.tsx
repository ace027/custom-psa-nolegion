import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
const me = (role: string, permissions: string[], id = 1) => ({ id, email: "u@example.com", display_name: "Una", role, permissions });
const TECH = ["ticket:read"];
const BILLING = ["ticket:read", "report:read"];
const ADMIN = ["ticket:read", "report:read", "user:manage", "config:manage"];

const board = { my_open: [], unassigned: [], sla_at_risk: [], counts: { open: 3, mine: 1, unassigned: 2, sla_at_risk: 0, needs_triage: 0 } };
const mine = {
  open_tickets: 4, sla_at_risk: 1, sla_breached: 2, appointments_today: 3,
  week: { logged_minutes: 1500, billable_minutes: 1200, capacity_minutes: 2400, utilisation_bp: 6250 },
};
const manager = {
  revenue_mtd_cents: 1234500, margin_mtd_cents: 400000, margin_mtd_bp: 3240, ar_total_cents: 880000,
  ar_buckets: { current_cents: 500000, d1_30_cents: 200000, d31_60_cents: 100000, d61_90_cents: 50000, d90_plus_cents: 30000 },
  unbilled_cents: 77700, sla_30d: { first_response_met_bp: 9250, resolution_met_bp: null, n: 40 }, team_utilisation_last_week_bp: 7500,
};

let calls: string[] = [];
function go(path: string, role: string, perms: string[], h: Record<string, () => Response> = {}) {
  const handlers: Record<string, () => Response> = {
    "/api/v1/auth/me": json(me(role, perms)), "/api/v1/dashboard": json(board), "/api/v1/dashboard/me": json(mine),
    "/api/v1/csat/summary?days=90": json({ days: 90, requested: 0, responses: 0, average: null, distribution: {} }), ...h,
  };
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    const key = init?.method && init.method !== "GET" ? `${init.method} ${url}` : url;
    calls.push(`${key} ${init?.body ?? ""}`);
    return Promise.resolve((handlers[key] ?? handlers[key.split("?")[0]])?.() ?? new Response("{}", { status: 404 }));
  }));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[path]}><App /></MemoryRouter></QueryClientProvider>);
}
beforeEach(() => { calls = []; });
afterEach(() => vi.unstubAllGlobals());

// Sections start collapsed, so open them all before looking for a page's star.
function openAllPages() {
  fireEvent.click(screen.getByRole("button", { name: "All pages" }));
  const panel = screen.getByRole("region", { name: "All pages" });
  within(panel).queryAllByRole("button", { expanded: false }).forEach((b) => fireEvent.click(b));
  return panel;
}

describe("role dashboards", () => {
  it("tells an admin about emails that were set aside", async () => {
    go("/dashboard", "admin", ADMIN, { "/api/v1/dashboard": json({ ...board, counts: { ...board.counts, mail_set_aside: 2 } }) });
    const alert = await screen.findByText(/2 incoming emails could not be turned into a ticket/);
    expect(within(alert).getByRole("link", { name: "Review" })).toHaveAttribute("href", "/admin/settings/mail");
  });

  it("shows a technician My week but not Business", async () => {
    go("/dashboard", "tech", TECH);
    expect(await screen.findByRole("heading", { name: "My week" })).toBeInTheDocument();
    expect(await screen.findByText("63%")).toBeInTheDocument();
    expect(screen.getByText("25h 00m")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Business" })).not.toBeInTheDocument();
    expect(calls.some((c) => c.startsWith("/api/v1/reports/dashboard"))).toBe(false);
  });

  it("shows a billing user the Business section with percentages and n", async () => {
    go("/dashboard", "billing", BILLING, { "/api/v1/reports/dashboard": json(manager) });
    expect(await screen.findByRole("heading", { name: "Business" })).toBeInTheDocument();
    expect(await screen.findByText("93% of 40")).toBeInTheDocument();
    expect(screen.getByText("$12,345")).toBeInTheDocument();
    expect(screen.getByText("32%")).toBeInTheDocument();
    expect(screen.getByText("75%")).toBeInTheDocument();
    // a null percentage reads "No data yet", never 0%
    expect(screen.getByText("No data yet")).toBeInTheDocument();
    expect(screen.getByText("SLA first response met, 30 days").closest("a")).toHaveAttribute("href", "/reports/sla");
    expect(screen.getByRole("heading", { name: "My week" })).toBeInTheDocument();
  });

  it("puts work first, hides an empty SLA card, and links tiles with filters", async () => {
    go("/dashboard", "tech", TECH);
    expect(await screen.findByRole("heading", { name: "My open tickets" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "SLA at risk or breached" })).not.toBeInTheDocument();
    expect(screen.getByText("Nothing at risk.")).toBeInTheDocument();
    const mineH = screen.getByRole("heading", { name: "My open tickets" });
    const weekH = screen.getByRole("heading", { name: "My week" });
    expect(mineH.compareDocumentPosition(weekH) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Unassigned", { selector: "div" }).closest("a")).toHaveAttribute("href", "/tickets?assignee=none");
    expect(screen.getByText("Needs triage").closest("a")).toHaveAttribute("href", "/tickets?triage=true");
    expect(screen.getByText("Billable this week").closest("a")).toBeNull();
    expect(within(screen.getByRole("main")).getByRole("button", { name: "More" })).toBeInTheDocument();
  });

  it("shows the Reports nav group only with report:read", async () => {
    const { unmount } = go("/dashboard", "billing", BILLING, { "/api/v1/reports/dashboard": json(manager) });
    await screen.findByRole("button", { name: "All pages" });
    expect(within(openAllPages()).getByRole("button", { name: "Bookmark SLA report" })).toBeInTheDocument();
    unmount();
    go("/dashboard", "tech", TECH);
    await screen.findByRole("heading", { name: "My week" });
    await screen.findByRole("button", { name: "All pages" });
    expect(within(openAllPages()).queryByRole("button", { name: "Bookmark SLA report" })).not.toBeInTheDocument();
  });
});

describe("report pages", () => {
  it("renders an SLA row with n and a dash for a null percentage, and a matching CSV link", async () => {
    const clock = (over = {}) => ({ met: 9, breached: 1, pending: 0, no_sla: 0, met_bp: 9000, p50_minutes: 125, p90_minutes: 300, ...over });
    go("/reports/sla", "billing", BILLING, {
      "/api/v1/reports/dashboard": json(manager),
      "/api/v1/reports/sla": json({ range: { start: "2026-10-01", end: "2026-10-29" }, group: "priority", rows: [{ key: 1, label: "High", n: 10, first_response: clock(), resolution: clock({ met: 0, breached: 0, met_bp: null, p50_minutes: null, p90_minutes: null }) }], totals: { n: 10, first_response: clock(), resolution: clock({ met_bp: null }) } }),
    });
    expect(await screen.findByText("High")).toBeInTheDocument();
    expect(screen.getAllByText("90.0 %").length).toBeGreaterThan(0);
    expect(screen.getAllByText("of 10").length).toBeGreaterThan(0);
    expect(screen.getAllByText("2h 05m").length).toBeGreaterThan(0);
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    const href = screen.getByRole("link", { name: "Download CSV" }).getAttribute("href") ?? "";
    expect(href).toMatch(/^\/api\/v1\/reports\/sla\.csv\?from=\d{4}-\d{2}-01&to=\d{4}-\d{2}-\d{2}&group=priority$/);
  });

  it("shows satisfaction by technician, switches to clients, and lists the low ratings", async () => {
    const t = (over = {}) => ({ requested: 4, responses: 2, response_bp: 5000, average: 3.5, low: 1, distribution: { 1: 0, 2: 1, 3: 0, 4: 0, 5: 1 }, ...over });
    go("/reports/satisfaction", "billing", BILLING, {
      "/api/v1/reports/dashboard": json(manager),
      "/api/v1/reports/satisfaction": json({
        range: { start: "2026-12-01", end: "2026-12-26" }, group: "technician",
        rows: [{ key: 5, label: "Alice", ...t() }, { key: null, label: "Unassigned", ...t({ responses: 0, response_bp: 0, average: null, low: 0 }) }], totals: t(),
        low_ratings: [{ ticket_id: 7, ticket_number: 10007, ticket_subject: "VPN down", organization_id: 3, organization_name: "Acme", technician_name: "Alice", rating: 2, comment: "Too slow", responded_at: "2026-12-20T10:00:00Z" }],
      }),
    });
    const table = await screen.findByRole("table", { name: "Satisfaction by group" });
    expect(within(table).getByRole("row", { name: /^Alice 3\.50 1 2 4 50\.0 %/ })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /^Unassigned —/ })).toBeInTheDocument();
    const low = screen.getByRole("table", { name: "Low ratings" });
    expect(within(low).getByRole("link", { name: "#10007 VPN down" })).toHaveAttribute("href", "/tickets/7");
    expect(within(low).getByText("Too slow")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Group by"), { target: { value: "organization" } });
    await waitFor(() => expect(calls.some((c) => /reports\/satisfaction\?.*group=organization/.test(c))).toBe(true));
    expect(screen.getByRole("link", { name: "Download CSV" }).getAttribute("href")).toMatch(/satisfaction\.csv\?.*group=organization$/);
  });

  it("shows an empty message and the schedule form only with config:manage", async () => {
    go("/reports/schedules", "billing", BILLING, { "/api/v1/reports/schedules": json([]), "/api/v1/users": json([]) });
    expect(await screen.findByText("No scheduled reports yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New schedule" })).not.toBeInTheDocument();
  });
});

describe("cost rate", () => {
  const users = [
    { id: 1, email: "a@example.com", display_name: "Una", role: "admin", is_active: true, last_login_at: null },
    { id: 2, email: "t@example.com", display_name: "Tom", role: "tech", is_active: true, last_login_at: null },
  ];

  it("is absent without user:manage (the Users page is admin-only)", async () => {
    go("/users", "billing", BILLING, { "/api/v1/users": json(users) });
    expect((await screen.findAllByRole("link")).length).toBeGreaterThan(0); // the app has loaded
    await waitFor(() => expect(screen.queryByText("Tom")).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Cost rate for Tom" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Cost rate (per hour)")).not.toBeInTheDocument();
    expect(calls.some((c) => c.includes("cost-rate"))).toBe(false);
  });

  it("loads and saves cents for an admin", async () => {
    go("/users", "admin", ADMIN, {
      "/api/v1/users": json(users),
      "/api/v1/users/cost-rates": json([{ user_id: 2, cost_rate_cents: 4500 }]),
      "/api/v1/users/2/cost-rate": json({ user_id: 2, cost_rate_cents: 4500 }),
      "PUT /api/v1/users/2/cost-rate": json({ user_id: 2, cost_rate_cents: 9000 }),
    });
    fireEvent.click(await screen.findByRole("button", { name: "Actions for Tom" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Set cost rate" }));
    const input = await screen.findByDisplayValue("45.00");
    fireEvent.change(input, { target: { value: "90.00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save cost rate" }));
    await waitFor(() => expect(calls.some((c) => c.startsWith("PUT /api/v1/users/2/cost-rate") && c.includes('"cost_rate_cents":9000'))).toBe(true));
  });
});

describe("report schedule form", () => {
  const staff = [{ id: 1, email: "a@example.com", display_name: "Una", role: "admin", is_active: true, last_login_at: null }];
  const sched = (id: number, name: string) => ({ id, name, report: "sla", frequency: "weekly", weekday: 0, day_of_month: null, recipient_user_ids: [1], active: true });
  const open = () => go("/reports/schedules", "admin", ADMIN, {
    "/api/v1/reports/schedules": json([sched(1, "Alpha"), sched(2, "Beta")]), "/api/v1/users": json(staff),
    "PATCH /api/v1/reports/schedules/2": json(sched(2, "Beta")),
  });

  it("disables other openers, keeps typed text, and keeps toggles working", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Edit Alpha" }));
    const name = await screen.findByDisplayValue("Alpha");
    expect(name).toHaveFocus();
    fireEvent.change(name, { target: { value: "Alpha typed" } });
    const editB = screen.getByRole("button", { name: "Edit Beta" });
    const add = screen.getByRole("button", { name: "New schedule" });
    for (const b of [editB, add]) {
      expect(b).toBeDisabled();
      expect(b).toHaveAttribute("aria-disabled", "true");
      expect(b).toHaveAttribute("title", "Save or cancel the open form first");
      fireEvent.click(b);
    }
    expect(screen.getByDisplayValue("Alpha typed")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Deactivate Beta" }));
    await waitFor(() => expect(calls.some((c) => c.startsWith("PATCH /api/v1/reports/schedules/2"))).toBe(true));
    expect(screen.getByDisplayValue("Alpha typed")).toBeInTheDocument();
  });

  it("returns focus on cancel and re-enables openers", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Edit Beta" }));
    await screen.findByDisplayValue("Beta");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    const editB = await screen.findByRole("button", { name: "Edit Beta" });
    await waitFor(() => expect(editB).toHaveFocus());
    expect(editB).toBeEnabled();
    expect(screen.getByRole("button", { name: "Edit Alpha" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "New schedule" })).toBeEnabled();
  });

  it("focuses the name input for a new schedule and returns focus to New schedule on cancel", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "New schedule" }));
    expect(await screen.findByLabelText("Name")).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "New schedule" })).toHaveFocus());
  });
});
