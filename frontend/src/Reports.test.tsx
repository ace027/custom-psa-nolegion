import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { nextRun } from "./pages/reports/ReportSchedules";

const json = (body: unknown) => () => new Response(JSON.stringify(body), { status: 200 });
const me = (role: string, permissions: string[]) => ({ id: 1, email: "u@example.com", display_name: "Una User", role, permissions });
const READ = ["org:read", "user:read", "ticket:read", "billing:read"];
const row = { invoices: 2, time_cents: 0, product_cents: 0, agreement_cents: 30000, project_cents: 250000, manual_cents: 0, subtotal_cents: 280000, tax_cents: 0, total_cents: 280000 };
const handlers = (perms: string[]): Record<string, () => Response> => ({
  "/api/v1/auth/me": json(me("billing", perms)),
  "/api/v1/receivables": json({ as_of: "2026-09-30", rows: [], totals: {} }),
  "/api/v1/billing-notices?status=pending&limit=200": json({ items: [], total: 0, limit: 200, offset: 0 }),
  "/api/v1/reports/revenue?from=2026-01-01&to=2026-03-31": json({ start: "2025-10-01", end: "2026-09-30", clients: [{ organization_id: 1, organization_name: "Acme Corp", ...row }], months: [{ month: "2026-09-01", ...row }], totals: row }),
  "/api/v1/reports/unbilled": json({ through: "2026-09-30", rows: [{ organization_id: 1, organization_name: "Acme Corp", time_entries: 2, billable_minutes: 90, time_value_cents: 22500, unpriced_minutes: 30, oldest_work_date: "2026-09-01", charges: 0, charges_cents: 0, total_cents: 22500 }], totals: { time_entries: 2, billable_minutes: 90, time_value_cents: 22500, unpriced_minutes: 30, charges: 0, charges_cents: 0, total_cents: 22500 } }),
  "/api/v1/reports/recurring?months=12": json({ months: [{ month: "2026-09-01", contracted_cents: 30000, agreements: 1, clients: 1, invoiced_cents: 30000 }] }),
});
const Probe = () => <output data-testid="search">{useLocation().search}</output>;
function go(path: string, h: Record<string, () => Response>) {
  vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve((h[url] ?? h[url.split("?")[0]])?.() ?? new Response("{}", { status: 404 }))));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[path]}><App /><Probe /></MemoryRouter></QueryClientProvider>);
}
afterEach(() => vi.unstubAllGlobals());

const REV = "/billing/reports?range=custom&from=2026-01-01&to=2026-03-31";
const ALL = [...READ, "invoice:read", "report:read"];

describe("reports", () => {
  it("shows revenue with CSV links carrying the range", async () => {
    go(REV, handlers(ALL));
    expect(await screen.findByRole("heading", { name: "Revenue" })).toBeInTheDocument();
    expect(await screen.findByText("Acme Corp")).toBeInTheDocument();
    expect(screen.getByText("Sep 2026")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Projects" })).toBeInTheDocument();
    expect(screen.getAllByText("$2,500.00").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Download CSV" })).toHaveAttribute("href", "/api/v1/reports/revenue.csv?from=2026-01-01&to=2026-03-31");
  });

  it("switches report by the tab in the URL and flags unpriced hours", async () => {
    go("/billing/reports?tab=unbilled", handlers(ALL));
    expect(await screen.findByRole("heading", { name: "Unbilled work" })).toBeInTheDocument();
    expect((await screen.findAllByText(/0\.50 unpriced/)).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Download CSV" })).toHaveAttribute("href", "/api/v1/reports/unbilled.csv");
    expect(screen.queryByRole("heading", { name: "Revenue" })).toBeNull();
  });

  it("a preset range changes the request dates and the CSV href", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 8, 15) });
    const h = handlers(ALL);
    h["/api/v1/reports/revenue?from=2026-09-01&to=2026-09-30"] = h["/api/v1/reports/revenue?from=2026-01-01&to=2026-03-31"];
    go("/billing/reports?range=month", h);
    expect(await screen.findByText("Acme Corp")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Download CSV" })).toHaveAttribute("href", "/api/v1/reports/revenue.csv?from=2026-09-01&to=2026-09-30");
    vi.useRealTimers();
  });

  it("hides all-zero columns until Show all columns", async () => {
    go(REV, handlers(ALL));
    await screen.findByText("Acme Corp");
    expect(screen.queryByRole("columnheader", { name: "Tax" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show all columns" }));
    expect(screen.getByRole("columnheader", { name: "Tax" })).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Revenue by client" })).getByRole("cell", { name: "Total" })).toBeInTheDocument();
  });

  it("is hidden from people without report access", async () => {
    go("/billing/reports", handlers(READ));
    await screen.findByRole("link", { name: "Rates" });
    expect(screen.queryByRole("link", { name: "Reports" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Revenue" })).toBeNull();
  });
});

describe("report pages (A2)", () => {
  const NOW = new Date(2026, 11, 16);
  const PERMS = [...ALL, "user:manage", "config:manage"];
  const tot = { capacity_minutes: 480, logged_minutes: 240, billable_minutes: 120, utilisation_bp: 5250, billable_bp: 2500 };
  const profit = (noRate: number) => {
    const t = { revenue_cents: 100000, labour_cost_cents: 20000, goods_cost_cents: 0, expense_cost_cents: 0, cost_cents: 20000, margin_cents: 80000, margin_bp: 8000, minutes_without_cost_rate: noRate, charges_without_cost: 0 };
    return json({ range: { start: "2026-12-01", end: "2026-12-16" }, rows: [{ ...t, organization_id: 1, organization_name: "Acme Corp" }], totals: t });
  };
  const fake = () => vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  afterEach(() => vi.useRealTimers());

  it("writes from and to into the URL when a period preset is chosen", async () => {
    fake();
    const h = { ...handlers(PERMS), "/api/v1/reports/utilisation": json({ range: { from: "", to: "" }, rows: [{ ...tot, user_id: 1, name: "SAM LEE", automation_minutes: 0 }], totals: tot }) };
    go("/reports/utilisation", h);
    expect(await screen.findByText("SAM LEE")).toBeInTheDocument();
    expect(screen.getByText("1–16 Dec 2026")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Period"), { target: { value: "last_month" } });
    await waitFor(() => expect(screen.getByTestId("search").textContent).toBe("?range=last_month&from=2026-11-01&to=2026-11-30"));
    expect(screen.getByText("1–30 Nov 2026")).toBeInTheDocument();
  });

  it("utilisation has no (n=) text and shows one decimal", async () => {
    fake();
    const h = { ...handlers(PERMS), "/api/v1/reports/utilisation": json({ range: { from: "", to: "" }, rows: [{ ...tot, user_id: 1, name: "Sam Lee", automation_minutes: 0 }], totals: tot }) };
    go("/reports/utilisation", h);
    expect(await screen.findByText("Sam Lee")).toBeInTheDocument();
    expect(screen.getAllByText("52.5 %").length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/\(n=/);
  });

  it("shows the amber cost-rate line only when time has no cost rate, and the goods note", async () => {
    fake();
    const { unmount } = go("/reports/profitability", { ...handlers(PERMS), "/api/v1/reports/profitability": profit(340) });
    expect(await screen.findByText(/5h 40m of time has no cost rate, so labour and margin are understated\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Users" })).toHaveAttribute("href", "/admin/users");
    expect(screen.getByText("Goods delivered but not yet invoiced lower the margin until billed.")).toBeInTheDocument();
    unmount();
    go("/reports/profitability", { ...handlers(PERMS), "/api/v1/reports/profitability": profit(0) });
    expect(await screen.findByText("Acme Corp")).toBeInTheDocument();
    expect(screen.queryByText(/has no cost rate/)).toBeNull();
  });

  it("keeps the last table and shows an error when From is after To", async () => {
    fake();
    const h = { ...handlers(PERMS), "/api/v1/reports/profitability": profit(0) };
    go("/reports/profitability?range=custom&from=2026-12-01&to=2026-12-10", h);
    expect(await screen.findByText("Acme Corp")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-12-20" } });
    expect(await screen.findByText("From must be on or before To.")).toBeInTheDocument();
    expect(screen.getByText("Acme Corp")).toBeInTheDocument();
  });

  it("shows the next run for a weekly Monday schedule and omits it when inactive", async () => {
    fake();
    const sched = (id: number, active: boolean) => ({ id, name: `S${id}`, report: "sla", frequency: "weekly", weekday: 0, day_of_month: null, recipient_user_ids: [1], active });
    const users = [{ id: 1, display_name: "Una", role: "admin", is_active: true }, { id: 2, display_name: "Mo", role: "manager", is_active: true }, { id: 3, display_name: "Tim", role: "tech", is_active: true }];
    go("/reports/schedules", { ...handlers(PERMS), "/api/v1/reports/schedules": json([sched(1, true), sched(2, false)]), "/api/v1/users": json(users) });
    expect(await screen.findByText("Next: Mon 21 Dec")).toBeInTheDocument();
    expect(screen.getAllByText(/^Next:/)).toHaveLength(1);
    expect(screen.getByText(/admins, managers and billing: 2 people/)).toBeInTheDocument();
  });

  it("drops the count when users cannot be read", async () => {
    go("/reports/schedules", { ...handlers(PERMS), "/api/v1/reports/schedules": json([]), "/api/v1/users": () => new Response("{}", { status: 403 }) });
    expect(await screen.findByText("No scheduled reports yet.")).toBeInTheDocument();
    expect(await screen.findByText(/admins, managers and billing\)/)).toBeInTheDocument();
  });

  it("computes monthly next runs after today, including February day 28", () => {
    expect(nextRun({ frequency: "monthly", weekday: null, day_of_month: 28 }, new Date(2027, 1, 10))).toEqual(new Date(2027, 1, 28));
    expect(nextRun({ frequency: "monthly", weekday: null, day_of_month: 28 }, new Date(2027, 1, 28))).toEqual(new Date(2027, 2, 28));
    expect(nextRun({ frequency: "weekly", weekday: 2, day_of_month: null }, new Date(2026, 11, 16))).toEqual(new Date(2026, 11, 23));
  });
});
