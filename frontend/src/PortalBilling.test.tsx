import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
const me = (over = {}) => ({ contact_name: "Pat Payer", email: "pat@acme.com", organization_name: "Acme Corp", company_name: "Acme MSP", can_see_billing: true, can_see_all_tickets: false, can_see_devices: true, phone: null, title: null, timezone: "America/Chicago", support_email: null, support_phone: null, ...over });
const inv = { id: 5, number: "INV-2026-0001", invoice_date: "2026-11-06", due_date: "2026-11-21", total_cents: 265588, paid_cents: 5000, balance_cents: 260588, status: "partial", is_overdue: true, days_past_due: 25 };
const detail = { ...inv, subtotal_cents: 265588, tax_cents: 0, lines: [{ description: "Managed services", quantity: "1.00", unit_price_cents: 265588, amount_cents: 265588, tax_cents: 0 }], payments: [{ received_on: "2026-11-10", amount_cents: 5000 }] };
const counts = { expired: 1, expiring_30: 1, expiring_60: 0, expiring_90: 0, in_warranty: 1, unknown: 0 };
const assets = { total: 3, as_of: "2026-12-17", counts, devices: [{ name: "FRONTDESK-01", kind: "computer", manufacturer: "Dell", model: "OptiPlex 3080", warranty_end: "2027-01-11", warranty_status: "expiring_30" }] };

function go(path: string, handlers: Record<string, () => Response>) {
  vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(handlers[url]?.() ?? new Response("{}", { status: 404 }))));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[path]}><App /></MemoryRouter></QueryClientProvider>);
}
afterEach(() => { vi.unstubAllGlobals(); });

describe("portal invoices", () => {
  it("shows Partly paid with the overdue flag beside it, and the balance due line", async () => {
    go("/portal/invoices", { "/api/v1/portal/me": json(me()), "/api/v1/portal/invoices": json([inv, { ...inv, id: 6, number: "INV-2", status: "paid", balance_cents: 0, is_overdue: false, days_past_due: 0 }]) });
    expect(await screen.findByText("Partly paid")).toBeInTheDocument();
    expect(screen.getByText("Overdue 25 d")).toBeInTheDocument();
    expect(screen.getByText("$2,605.88 due on 1 invoice")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download account statement" })).toBeInTheDocument();
  });

  it("lists credit memos with where they were applied and what is left", async () => {
    const memo = { id: 3, number: "CM-2026-0001", memo_date: "2026-11-08", reason: "Billed in error", total_cents: 4000, remaining_cents: 1000, applied_to: [{ invoice_id: 5, invoice_number: "INV-2026-0001", amount_cents: 3000 }] };
    go("/portal/invoices", { "/api/v1/portal/me": json(me()), "/api/v1/portal/invoices": json([]), "/api/v1/portal/credit-memos": json([memo]) });
    expect(await screen.findByRole("heading", { name: "Credit memos" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "INV-2026-0001" })).toHaveAttribute("href", "/portal/invoices/5");
    expect(screen.getByText("$10.00 credit remaining")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download CM-2026-0001" })).toBeInTheDocument();
  });

  it("hides the balance line when nothing is due and says when there are no invoices", async () => {
    go("/portal/invoices", { "/api/v1/portal/me": json(me()), "/api/v1/portal/invoices": json([]), "/api/v1/portal/credit-memos": json([]) });
    expect(await screen.findByText("No invoices yet. Your invoices appear here when we bill you.")).toBeInTheDocument();
    expect(screen.queryByText("Credit memos")).toBeNull();
    expect(screen.queryByText(/due on/)).toBeNull();
  });

  it("shows a skeleton first, then the payments received, lines and the contact line", async () => {
    go("/portal/invoices/5", { "/api/v1/portal/me": json(me({ support_email: "help@msp.test" })), "/api/v1/portal/invoices/5": json(detail) });
    expect(await screen.findByRole("status")).toHaveTextContent("Loading…");
    expect(await screen.findByRole("heading", { name: "Invoice INV-2026-0001" })).toBeInTheDocument();
    expect(screen.getByText("Payments received")).toBeInTheDocument();
    expect(screen.getByText("Overdue 25 d")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Unit price" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "help@msp.test" }).at(-1)).toHaveAttribute("href", "mailto:help@msp.test");
  });

  it("omits payments when there are none and the contact line has no links without a support contact", async () => {
    go("/portal/invoices/5", { "/api/v1/portal/me": json(me()), "/api/v1/portal/invoices/5": json({ ...detail, payments: [] }) });
    expect(await screen.findByText("Questions about this invoice? Contact us.")).toBeInTheDocument();
    expect(screen.queryByText("Payments received")).toBeNull();
  });
});

describe("portal devices", () => {
  it("shows the legend, one-word states and type labels, without the device(s) sentence", async () => {
    go("/portal/devices", { "/api/v1/portal/me": json(me()), "/api/v1/portal/assets": json(assets) });
    expect(await screen.findByText("Computer")).toBeInTheDocument();
    expect(screen.getByText("Expiring soon")).toBeInTheDocument();
    expect(screen.getByText("Expiring within 90 days", { selector: "li" })).toBeInTheDocument();
    expect(screen.queryByText(/device\(s\)/)).toBeNull();
    expect(screen.getByText(/Warranty ended or ending soon\? Contact us and we will help you renew\./)).toBeInTheDocument();
  });
});
