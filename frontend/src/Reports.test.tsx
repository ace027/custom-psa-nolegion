import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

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
function go(path: string, h: Record<string, () => Response>) {
  vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(h[url]?.() ?? new Response("{}", { status: 404 }))));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[path]}><App /></MemoryRouter></QueryClientProvider>);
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
