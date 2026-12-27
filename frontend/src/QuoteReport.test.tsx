import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import QuoteReport from "./pages/reports/QuoteReport";

const row = { month: "2026-03", sent: 4, open: 0, accepted: 1, declined: 1, expired: 1, withdrawn: 1, open_cents: 0, accepted_cents: 50000, win_bp: 3333, median_days: 4 };
const load = (rows: unknown[]) => {
  const fetch = vi.fn((_url: string) => Promise.resolve(new Response(JSON.stringify({ range: { start: "2026-03-01", end: "2026-03-31" }, rows, totals: { ...row, month: "Total" } }))));
  vi.stubGlobal("fetch", fetch);
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/reports/quotes?range=custom&from=2026-03-01&to=2026-03-31"]}><QuoteReport /></MemoryRouter></QueryClientProvider>);
  return fetch;
};
afterEach(() => vi.unstubAllGlobals());

it("shows each month with its win rate and value, a total, and a matching CSV link", async () => {
  const fetch = load([row]);
  const march = within(await screen.findByRole("row", { name: /Mar 2026/ }));
  expect(march.getByText("33.3 %")).toBeInTheDocument();
  expect(march.getByText("of 3")).toBeInTheDocument();
  expect(march.getByText("$500.00")).toBeInTheDocument();
  expect(screen.getByRole("row", { name: /^Total/ })).toBeInTheDocument();
  expect(fetch.mock.calls[0][0]).toBe("/api/v1/reports/quotes?from=2026-03-01&to=2026-03-31");
  expect(screen.getByRole("link", { name: "Download CSV" })).toHaveAttribute("href", "/api/v1/reports/quotes.csv?from=2026-03-01&to=2026-03-31");
});

it("says when nothing was sent instead of a zero total", async () => {
  load([]);
  expect(await screen.findByText("No quotes were sent in this period.")).toBeInTheDocument();
});
