import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { ToastProvider } from "./components/Toast";

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
const me = { id: 1, email: "b@example.com", display_name: "Bea Biller", role: "billing", permissions: ["org:read", "user:read", "ticket:read", "billing:read", "invoice:read", "billing:write", "billing:finalize", "payment:write"] };
const memo = {
  id: 3, number: "CM-2026-0001", organization_id: 1, organization_name: "Acme", memo_date: "2026-10-08", reason: "Billed in error", invoice_id: null,
  subtotal_cents: 14197, tax_cents: 1171, total_cents: 15368, status: "active", applied_cents: 0, unapplied_cents: 15368, void_reason: null, created_at: "2026-10-08T12:00:00Z",
};
const base: Record<string, (init?: RequestInit) => Response> = {
  "/api/v1/auth/me": json(me),
  "/api/v1/organizations": json({ items: [{ id: 1, name: "Acme" }], total: 1 }),
  "/api/v1/organizations/1/billing": json({ payment_terms_days: 30, tax_rate_bp: 825, do_not_remind: false, late_fees_enabled: false, rates: [] }),
  "/api/v1/receivables": json({ as_of: "2026-10-08", rows: [], totals: { overdue_invoice_count: 0 } }),
  "/api/v1/billing-notices": json({ items: [], total: 0 }),
  "/api/v1/invoices": json({ items: [{ id: 9, number: "INV-2026-0042", organization_id: 1, due_date: "2026-11-01", balance_cents: 15368, is_overdue: false, days_past_due: 0 }], total: 1 }),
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

describe("credit memos", () => {
  it("lists memos and applies unapplied credit to an open invoice", async () => {
    const posts: string[] = [];
    mount("/billing/credit-memos", {
      "/api/v1/credit-memos": () => new Response(JSON.stringify({ items: [memo], total: 1, limit: 100, offset: 0 })),
      "/api/v1/credit-memos/3": json({ ...memo, lines: [{ position: 1, description: "Correction", quantity: "1.0000", unit_price_cents: 14197, amount_cents: 14197, tax_cents: 1171 }], applications: [] }),
      "/api/v1/credit-memos/3/apply": (init) => { posts.push(String(init?.body)); return new Response(JSON.stringify(memo)); },
    });
    expect(await screen.findByText("CM-2026-0001")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Details of CM-2026-0001/ }));
    expect(await screen.findByText(/Correction: 1.0000/)).toBeInTheDocument();
    const select = await screen.findByLabelText(/Apply credit/);
    await screen.findByRole("option", { name: /INV-2026-0042/ });
    fireEvent.change(select, { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(JSON.parse(posts[0])).toEqual({ invoice_id: 9, amount_cents: 15368 });
  });

  it("issues a memo from positive line amounts", async () => {
    const posts: string[] = [];
    mount("/billing/credit-memos", {
      "/api/v1/credit-memos": (init) => {
        if (init?.method === "POST") { posts.push(String(init.body)); return new Response(JSON.stringify(memo), { status: 201 }); }
        return new Response(JSON.stringify({ items: [], total: 0, limit: 100, offset: 0 }));
      },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Issue credit memo" }));
    const client = await screen.findByLabelText("Client");
    await screen.findByRole("option", { name: "Acme" });
    fireEvent.change(client, { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText(/^Reason/), { target: { value: "Billed in error" } });
    fireEvent.change(screen.getByLabelText("Line 1 description"), { target: { value: "Correction" } });
    fireEvent.change(screen.getByLabelText("Line 1 unit price ($)"), { target: { value: "141.97" } });
    fireEvent.click(screen.getByLabelText("Line 1 taxable"));
    await screen.findByText(/\(8\.25%\) where lines are taxable/); // the client's rate has loaded
    fireEvent.click(screen.getByRole("button", { name: "Issue credit memo" }));
    // confirms in the page; the browser quotes the rate but does no tax math
    expect(await screen.findByRole("group", { name: "Confirm" })).toHaveTextContent("Credit $141.97 plus tax at the client's rate (8.25%) where lines are taxable");
    expect(posts).toHaveLength(0);
    fireEvent.click(within(screen.getByRole("group", { name: "Confirm" })).getByRole("button", { name: "Issue credit memo" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(JSON.parse(posts[0])).toEqual({
      organization_id: 1, reason: "Billed in error", invoice_id: null,
      lines: [{ description: "Correction", quantity: "1", unit_price_cents: 14197, taxable: true, tax_as: "services" }],
    });
    expect(await screen.findByText(/Issued CM-2026-0001 for Acme: \$153.68 including tax/)).toBeInTheDocument(); // total from the server
  });

  it("uses the rates of the invoice it corrects", async () => {
    const posts: string[] = [];
    const line = (id: number, bp: number) => ({ id, kind: "manual", description: "x", quantity: "1", unit_price_cents: 100, amount_cents: 100, tax_rate_bp: bp, tax_cents: 0 });
    mount("/billing/credit-memos", {
      "/api/v1/credit-memos": (init) => {
        if (init?.method === "POST") { posts.push(String(init.body)); return new Response(JSON.stringify(memo), { status: 201 }); }
        return new Response(JSON.stringify({ items: [], total: 0, limit: 100, offset: 0 }));
      },
      "/api/v1/invoices/9": json({ id: 9, lines: [line(1, 700), line(2, 0), line(3, 550), line(4, 700)] }),
    });
    fireEvent.click(await screen.findByRole("button", { name: "Issue credit memo" }));
    await screen.findByRole("option", { name: "Acme" });
    fireEvent.change(screen.getByLabelText("Client"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText(/^Reason/), { target: { value: "Billed in error" } });
    fireEvent.change(screen.getByLabelText("Line 1 description"), { target: { value: "Correction" } });
    fireEvent.change(screen.getByLabelText("Line 1 unit price ($)"), { target: { value: "10" } });
    fireEvent.click(screen.getByLabelText("Line 1 taxable")); // ticked before the invoice is chosen
    await screen.findByRole("option", { name: "INV-2026-0042" });
    fireEvent.change(screen.getByLabelText(/^Corrects invoice/), { target: { value: "9" } });
    expect(await screen.findByRole("option", { name: "5.5%" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Issue credit memo" }));
    expect(await screen.findByText("Choose a tax rate for every taxable line")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Line 1 taxable"), { target: { value: "700" } });
    fireEvent.click(screen.getByRole("button", { name: "Issue credit memo" }));
    fireEvent.click(within(await screen.findByRole("group", { name: "Confirm" })).getByRole("button", { name: "Issue credit memo" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(JSON.parse(posts[0])).toMatchObject({ invoice_id: 9, lines: [{ taxable: true, tax_rate_bp: 700 }] });
  });

  it("says no tax applies for a 0% client", async () => {
    mount("/billing/credit-memos", {
      "/api/v1/credit-memos": json({ items: [], total: 0, limit: 100, offset: 0 }),
      "/api/v1/organizations/1/billing": json({ payment_terms_days: 30, tax_rate_bp: 0, do_not_remind: false, late_fees_enabled: false, rates: [] }),
    });
    fireEvent.click(await screen.findByRole("button", { name: "Issue credit memo" }));
    await screen.findByRole("option", { name: "Acme" });
    fireEvent.change(screen.getByLabelText("Client"), { target: { value: "1" } });
    expect(await screen.findByText(/no tax applies/)).toBeInTheDocument();
  });
});

describe("refunding money that paid an invoice", () => {
  it("prefills the applied amount, warns that the invoice reopens, and names the application", async () => {
    const posts: string[] = [];
    const payment = { id: 4, organization_id: 1, organization_name: "Acme", amount_cents: 5000, received_on: "2026-10-08", method: "check", reference: "77", notes: null, status: "active", applied_cents: 5000, refunded_cents: 0, unapplied_cents: 0, void_reason: null, created_at: "2026-10-08T12:00:00Z" };
    mount("/billing/payments", {
      "/api/v1/payments": json({ items: [payment], total: 1, limit: 100, offset: 0 }),
      "/api/v1/payments/4": json({ ...payment, applications: [{ id: 12, invoice_id: 9, amount_cents: 5000, voided_at: null, void_reason: null }], refunds: [] }),
      "/api/v1/payments/4/refunds": (init) => { posts.push(String(init?.body)); return new Response("{}", { status: 201 }); },
    });
    fireEvent.click(await screen.findByRole("button", { name: /^Details of/ }));
    expect(screen.queryByRole("button", { name: "Record refund" })).toBeNull(); // nothing unapplied
    fireEvent.click(await screen.findByRole("button", { name: "Refund the $50.00 applied to invoice #9" }));
    expect(screen.getByText(/Invoice #9 will owe the refunded amount again/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Paid twice" } });
    fireEvent.click(screen.getByRole("button", { name: "Record refund" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(JSON.parse(posts[0])).toMatchObject({ amount_cents: 5000, application_id: 12, reason: "Paid twice" });
  });
});
