import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { ToastProvider } from "./components/Toast";

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
const me = { id: 1, email: "b@example.com", display_name: "Bea Biller", role: "billing", permissions: ["org:read", "user:read", "ticket:read", "billing:read", "invoice:read", "billing:write", "billing:finalize", "payment:write"] };
const row = {
  invoice_id: 9, invoice_number: "INV-2026-0042", organization_id: 1, organization_name: "Acme", due_date: "2026-08-29", days_overdue: 40,
  balance_cents: 100000, base_cents: 100000, percent_bp: 150, percent_fee_cents: 1500, flat_fee_cents: 1000, fee_cents: 2500, fees_so_far: 0,
};
const base: Record<string, (init?: RequestInit) => Response> = {
  "/api/v1/auth/me": json(me),
  "/api/v1/organizations": json({ items: [], total: 0 }),
  "/api/v1/receivables": json({ as_of: "2026-10-08", rows: [], totals: { overdue_invoice_count: 0 } }),
  "/api/v1/billing-notices": json({ items: [], total: 0 }),
};

function mount(path: string, extra: Record<string, (init?: RequestInit) => Response>) {
  const handlers = { ...base, ...extra };
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => Promise.resolve(handlers[url.split("?")[0]]?.(init) ?? new Response("[]", { status: 200 }))),
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ToastProvider><MemoryRouter initialEntries={[path]}><App /></MemoryRouter></ToastProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("late fees", () => {
  it("previews qualifying invoices and applies only the ticked ones", async () => {
    const posts: string[] = [];
    mount("/billing/late-fees", {
      "/api/v1/late-fees/preview": json({ configured: true, percent_bp: 150, flat_cents: 1000, grace_days: 15, max_per_invoice: 1, rows: [row] }),
      "/api/v1/late-fees/apply": (init) => { posts.push(String(init?.body)); return new Response("[]", { status: 201 }); },
    });
    expect(await screen.findByText("INV-2026-0042")).toBeTruthy();
    expect(screen.getByText("$25.00")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Charge INV-2026-0042"));
    expect(await screen.findByText("1 selected · $25.00 in fees")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Charge late fees" }));
    expect(screen.getByRole("group", { name: "Confirm" })).toHaveTextContent("Charge 1 late fee totalling $25.00?");
    expect(posts).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Charge 1 late fee" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(JSON.parse(posts[0])).toEqual({ invoice_ids: [9] });
  });

  it("tells the user when no rule is set", async () => {
    mount("/billing/late-fees", {
      "/api/v1/late-fees/preview": json({ configured: false, percent_bp: 0, flat_cents: 0, grace_days: 15, max_per_invoice: 1, rows: [] }),
    });
    expect(await screen.findByText(/Late fees are off/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Set up late fees" })).toHaveAttribute("href", "/admin/settings/billing");
    expect(screen.queryByRole("table")).toBeNull();
  });
});
