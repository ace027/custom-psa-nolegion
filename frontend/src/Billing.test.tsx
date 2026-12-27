import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
const me = (role: string, permissions: string[]) => ({ id: 1, email: "u@example.com", display_name: "Una User", role, permissions });
const READ = ["org:read", "user:read", "ticket:read", "billing:read", "invoice:read"];
const BILL = [...READ, "billing:write", "billing:finalize", "charge:write", "payment:write"];

const invoice = (over = {}) => ({
  id: 5, number: null, organization_id: 1, organization_name: "Acme Corp", status: "draft", billing_run_id: null,
  period_start: null, period_end: null, invoice_date: null, due_date: null, terms_days: null,
  subtotal_cents: 30000, tax_cents: 2475, total_cents: 32475, memo: null, warnings: [], void_reason: null,
  created_at: "2026-09-30T12:00:00Z", paid_cents: null, written_off_cents: null, balance_cents: null,
  payment_status: null, is_overdue: false, days_past_due: 0, payments: [], write_offs: [], lines: [
    { id: 11, kind: "agreement", description: "Managed Services: 25 users x $12.00 (Sep 2026)", quantity: "25.0000", unit_price_cents: 1200, amount_cents: 30000, tax_rate_bp: 825, tax_cents: 2475 },
  ], ...over,
});
const run = (over = {}) => ({
  id: 9, period_start: "2026-10-01", period_end: "2026-10-31", status: "draft", created_at: "2026-09-30T12:00:00Z",
  reviewed_at: null, finalized_at: null, invoice_count: 1, total_cents: 32475,
  warnings: ["Acme Corp: No hourly rate for work type 'Onsite': 2 time entries (90 min) left unbilled"],
  invoices: [invoice({ billing_run_id: 9 })], ...over,
});

function go(path: string, handlers: Record<string, () => Response>) {
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    const key = init?.method && init.method !== "GET" ? `${init.method} ${url}` : url;
    return Promise.resolve((handlers[key] ?? handlers[url])?.() ?? new Response("{}", { status: 404 }));
  }));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}><App /></MemoryRouter>
    </QueryClientProvider>,
  );
}
afterEach(() => vi.unstubAllGlobals());

const openMore = () => fireEvent.click(screen.getByRole("button", { name: "More actions" }));
const calls = () => (fetch as unknown as { mock: { calls: [string, RequestInit?][] } }).mock.calls;

describe("invoice page", () => {
  it("lets billing edit a draft: read-only lines with Edit, add line, unbilled, finalize, PDF", async () => {
    go("/billing/invoices/5", { "/api/v1/auth/me": json(me("billing", BILL)), "/api/v1/invoices/5": json(invoice()) });
    expect(await screen.findByText("Draft invoice #5")).toBeInTheDocument();
    expect(screen.queryByLabelText("Line description")).not.toBeInTheDocument(); // read-only until Edit
    fireEvent.click(screen.getByRole("button", { name: "Edit Managed Services: 25 users x $12.00 (Sep 2026)" }));
    expect(screen.getByLabelText("Line description")).toHaveValue("Managed Services: 25 users x $12.00 (Sep 2026)");
    expect(screen.getByLabelText("Line quantity")).toHaveValue("25");
    expect(screen.getByLabelText("Price")).toHaveValue("12.00");
    expect(screen.getByLabelText("Managed Services: 25 users x $12.00 (Sep 2026) taxable")).toBeChecked();
    fireEvent.change(screen.getByLabelText("Line quantity"), { target: { value: "30" } });
    expect(screen.getByText("$360.00")).toBeInTheDocument(); // live amount
    expect(screen.getByText("$324.75")).toBeInTheDocument(); // total
    expect(screen.getByRole("button", { name: "Finalize invoice" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add line" })).toBeInTheDocument();
    openMore();
    expect(screen.getByRole("button", { name: /Add unbilled/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Download PDF" })).toHaveAttribute("href", "/api/v1/invoices/5/pdf");
    expect(screen.getByRole("button", { name: "Discard draft" })).toBeInTheDocument();
  });

  it("offers the client's two tax rates and leaves an unchanged line's tax alone", async () => {
    go("/billing/invoices/5", {
      "/api/v1/auth/me": json(me("billing", BILL)), "/api/v1/invoices/5": json(invoice()), "PATCH /api/v1/invoice-lines/11": json({}),
      "/api/v1/organizations/1/billing": json({ payment_terms_days: 30, tax_rate_bp: 825, product_tax_rate_bp: 600, do_not_remind: false, late_fees_enabled: false, rates: [] }),
    });
    const edit = async () => fireEvent.click(await screen.findByRole("button", { name: /^Edit Managed/ }));
    const sent = () => calls().filter(([, i]) => i?.method === "PATCH").map(([, i]) => JSON.parse(String(i?.body)));
    await edit();
    const pick = await screen.findByRole("combobox", { name: /^Managed.* taxable$/ });
    expect(pick).toHaveValue("services");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).not.toHaveProperty("taxable");
    await edit();
    fireEvent.change(await screen.findByRole("combobox", { name: /^Managed.* taxable$/ }), { target: { value: "products" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1]).toMatchObject({ taxable: true, tax_as: "products" });
  });

  it("finalizes a draft only after an in-page confirmation naming invoice, client and amount", async () => {
    go("/billing/invoices/5", {
      "/api/v1/auth/me": json(me("billing", BILL)), "/api/v1/invoices/5": json(invoice()),
      "POST /api/v1/invoices/5/finalize": json(invoice({ status: "final", number: "INV-2026-0001" })),
    });
    fireEvent.click(await screen.findByRole("button", { name: "Finalize invoice" }));
    const panel = screen.getByRole("group", { name: "Confirm" });
    expect(panel).toHaveTextContent("Finalize Draft invoice #5 for Acme Corp, total $324.75?");
    expect(calls().some(([u]) => u.endsWith("/finalize"))).toBe(false);
    fireEvent.click(within(panel).getByRole("button", { name: "Finalize invoice" }));
    await vi.waitFor(() => expect(calls().some(([u, i]) => u === "/api/v1/invoices/5/finalize" && i?.method === "POST")).toBe(true));
  });

  it("asks for a line removal in the page before deleting", async () => {
    go("/billing/invoices/5", { "/api/v1/auth/me": json(me("billing", BILL)), "/api/v1/invoices/5": json(invoice()) });
    fireEvent.click(await screen.findByRole("button", { name: "Remove Managed Services: 25 users x $12.00 (Sep 2026)" }));
    expect(calls().some(([, i]) => i?.method === "DELETE")).toBe(false);
    fireEvent.click(within(screen.getByRole("group", { name: "Confirm" })).getByRole("button", { name: "Remove line" }));
    await vi.waitFor(() => expect(calls().some(([u, i]) => u === "/api/v1/invoice-lines/11" && i?.method === "DELETE")).toBe(true));
  });

  it("shows a finalized invoice as frozen: no edit controls, even for billing; void needs a reason", async () => {
    go("/billing/invoices/5", {
      "/api/v1/auth/me": json(me("billing", BILL)),
      "/api/v1/invoices/5": json(invoice({ status: "final", number: "INV-2026-0001", invoice_date: "2026-09-30", due_date: "2026-10-30", terms_days: 30, paid_cents: 0, written_off_cents: 0, balance_cents: 32475, payment_status: "unpaid" })),
    });
    expect(await screen.findByText("INV-2026-0001")).toBeInTheDocument();
    expect(screen.getByText(/This invoice is frozen/)).toBeInTheDocument();
    expect(screen.getByText(/Net 30/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Acme Corp" })).toHaveAttribute("href", "/organizations/1");
    expect(screen.queryByRole("button", { name: /^Edit / })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add line" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Finalize invoice" })).not.toBeInTheDocument();
    openMore();
    fireEvent.click(screen.getByRole("button", { name: "Void invoice" }));
    const panel = screen.getByRole("group", { name: "Confirm" });
    expect(panel).toHaveTextContent("Void INV-2026-0001 for Acme Corp, total $324.75?");
    expect(within(panel).getByRole("button", { name: "Void invoice" })).toBeDisabled();
    fireEvent.change(within(panel).getByLabelText("Reason"), { target: { value: "Billed twice" } });
    expect(within(panel).getByRole("button", { name: "Void invoice" })).toBeEnabled();
  });

  it("gives read-only users nothing to click but the PDF", async () => {
    go("/billing/invoices/5", { "/api/v1/auth/me": json(me("read_only", READ)), "/api/v1/invoices/5": json(invoice()) });
    expect(await screen.findByText("Draft invoice #5")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Edit / })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Finalize invoice" })).not.toBeInTheDocument();
    openMore();
    expect(screen.getByRole("link", { name: "Download PDF" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Discard|Void|unbilled/ })).not.toBeInTheDocument();
  });

  it("sends draft invoices that belong to a run to the run for finalizing", async () => {
    go("/billing/invoices/5", { "/api/v1/auth/me": json(me("billing", BILL)), "/api/v1/invoices/5": json(invoice({ billing_run_id: 9 })) });
    expect(await screen.findByText(/finalize it from the run/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open billing run" })).toHaveAttribute("href", "/billing/runs/9");
    expect(screen.queryByRole("button", { name: "Finalize invoice" })).not.toBeInTheDocument();
  });
});

describe("invoice list", () => {
  const list = (items: unknown[], total = items.length) => json({ items, total, limit: 100, offset: 0 });
  const final = invoice({ id: 6, number: "INV-2026-0007", status: "final", organization_name: "Beta LLC", invoice_date: "2026-09-30", due_date: "2026-10-30", balance_cents: 1000, payment_status: "partial", is_overdue: true, days_past_due: 12 });

  it("shows one status badge with an overdue flag, a dash for draft numbers, and Show more past 100", async () => {
    go("/billing/invoices", {
      "/api/v1/auth/me": json(me("billing", BILL)),
      "/api/v1/invoices?limit=100": list([invoice(), final], 150),
      "/api/v1/invoices?limit=100&offset=2": list([invoice({ id: 7, organization_name: "Gamma Inc" })], 150),
    });
    expect(await screen.findByRole("link", { name: "INV-2026-0007" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Draft invoice #5" })).toHaveTextContent("—");
    expect(screen.getByText("Partly paid")).toBeInTheDocument();
    expect(screen.getByText("Overdue 12 d")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(await screen.findByText("Gamma Inc")).toBeInTheDocument();
  });

  it("searches loaded rows by number or client and keeps filters in the URL", async () => {
    go("/billing/invoices?pay=open", {
      "/api/v1/auth/me": json(me("billing", BILL)),
      "/api/v1/invoices?limit=100&payment_status=open": list([invoice(), final]),
    });
    expect(await screen.findByText("Beta LLC")).toBeInTheDocument();
    expect(screen.getByLabelText("Payment")).toHaveValue("open");
    fireEvent.change(screen.getByLabelText("Search invoices"), { target: { value: "0007" } });
    expect(screen.queryByText("Acme Corp")).not.toBeInTheDocument();
    expect(screen.getByText("Beta LLC")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(screen.getByLabelText("Payment")).toHaveValue("");
  });

  it("opens the New invoice panel from ?new=1 with the client preselected, only for billing:write", async () => {
    const orgs = json({ items: [{ id: 1, name: "Acme Corp", status: "active", archived_at: null }], total: 1, limit: 200, offset: 0 });
    const first = go("/billing/invoices?new=1&org=1", {
      "/api/v1/auth/me": json(me("billing", BILL)),
      "/api/v1/invoices?limit=100&organization_id=1": list([invoice()]),
      "/api/v1/organizations?limit=200&include_archived=false&q=": orgs,
    });
    const panel = await screen.findByRole("region", { name: "New invoice" });
    await vi.waitFor(() => expect(within(panel).getByLabelText(/Client/)).toHaveValue("1"));
    first.unmount();
    vi.unstubAllGlobals();
    go("/billing/invoices", { "/api/v1/auth/me": json(me("read_only", READ)), "/api/v1/invoices?limit=100": list([invoice()]) });
    expect(await screen.findByText("Acme Corp")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New invoice" })).not.toBeInTheDocument();
  });
});

describe("billing run page", () => {
  it("shows warnings and guides the draft -> reviewed step", async () => {
    go("/billing/runs/9", { "/api/v1/auth/me": json(me("billing", BILL)), "/api/v1/billing-runs/9": json(run()) });
    expect(await screen.findByText("October 2026 run")).toBeInTheDocument();
    expect(screen.getByText(/Warnings \(1\)/)).toBeInTheDocument();
    expect(screen.getByText(/left unbilled/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark reviewed" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Finalize all invoices" })).not.toBeInTheDocument(); // must review first
    openMore();
    expect(screen.getByRole("button", { name: "Cancel run" })).toBeInTheDocument();
  });

  it("offers finalize only after review, confirming count, month, total and invoice date", async () => {
    go("/billing/runs/9", {
      "/api/v1/auth/me": json(me("billing", BILL)), "/api/v1/billing-runs/9": json(run({ status: "reviewed", reviewed_at: "2026-09-30T13:00:00Z" })),
      "POST /api/v1/billing-runs/9/finalize": json(run({ status: "finalized" })),
    });
    fireEvent.click(await screen.findByRole("button", { name: "Finalize all invoices" }));
    expect(screen.queryByRole("button", { name: "Mark reviewed" })).not.toBeInTheDocument();
    const panel = screen.getByRole("group", { name: "Confirm" });
    expect(panel).toHaveTextContent("Finalize 1 invoice for October 2026, total $324.75?");
    fireEvent.change(within(panel).getByLabelText("Invoice date"), { target: { value: "2026-10-31" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Finalize 1 invoice" }));
    await vi.waitFor(() => {
      const call = calls().find(([u]) => u === "/api/v1/billing-runs/9/finalize");
      expect(JSON.parse(String(call?.[1]?.body))).toEqual({ invoice_date: "2026-10-31" });
    });
  });

  it("shows a Total row and per-invoice warnings that expand in place", async () => {
    const inv = invoice({ billing_run_id: 9, warnings: ["Quantity changed mid-month"] });
    go("/billing/runs/9", { "/api/v1/auth/me": json(me("billing", BILL)), "/api/v1/billing-runs/9": json(run({ warnings: [], invoices: [inv] })) });
    const table = await screen.findByRole("table", { name: "Invoices in the October 2026 run" });
    expect(within(table).getByText("Total", { selector: "b" })).toBeInTheDocument();
    expect(within(table).getByRole("link", { name: "Draft #5" })).toBeInTheDocument();
    expect(screen.queryByText(/Warnings \(/)).not.toBeInTheDocument();
    expect(screen.queryByText("Quantity changed mid-month")).not.toBeInTheDocument();
    fireEvent.click(within(table).getByRole("button", { name: "1 warning ▾" }));
    expect(screen.getByText("Quantity changed mid-month")).toBeInTheDocument();
  });

  it("has no action buttons once finalized", async () => {
    go("/billing/runs/9", { "/api/v1/auth/me": json(me("billing", BILL)), "/api/v1/billing-runs/9": json(run({ status: "finalized" })) });
    expect(await screen.findByText("October 2026 run")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /review|Finalize|Cancel|More actions/i })).not.toBeInTheDocument();
  });

  it("hides run actions from read-only users", async () => {
    go("/billing/runs/9", { "/api/v1/auth/me": json(me("read_only", READ)), "/api/v1/billing-runs/9": json(run()) });
    expect(await screen.findByText("October 2026 run")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mark reviewed|More actions/ })).not.toBeInTheDocument();
  });
});

describe("monthly runs list", () => {
  it("starts a run from a panel with this month and the previous two", async () => {
    go("/billing/runs", { "/api/v1/auth/me": json(me("billing", BILL)), "/api/v1/billing-runs": json([run({ warnings: [] })]) });
    expect(await screen.findByRole("link", { name: "Oct 2026" })).toBeInTheDocument();
    expect(screen.queryByText(/warning/)).not.toBeInTheDocument(); // no badge without warnings
    fireEvent.click(screen.getByRole("button", { name: "Start billing run" }));
    const panel = screen.getByRole("region", { name: "Start billing run" });
    expect(within(panel).getAllByRole("option")).toHaveLength(3);
    expect(panel).toHaveTextContent("Nothing is sent or numbered until you finalize.");
  });
});

describe("navigation", () => {
  it("shows the Billing menu to those who can read billing, and hides it otherwise", async () => {
    go("/dashboard", {
      "/api/v1/auth/me": json(me("tech", ["org:read", "user:read", "ticket:read"])),
      "/api/v1/dashboard": json({ my_open: [], unassigned: [], sla_at_risk: [], counts: { open: 0, mine: 0, unassigned: 0, sla_at_risk: 0, needs_triage: 0 } }),
    });
    expect(await screen.findByText("Dashboard", { selector: "h1" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Billing" })).not.toBeInTheDocument();
  });
});

describe("catalog-only access (billing:read without invoice:read)", () => {
  it("shows only the catalog tabs and sends invoice URLs to Agreements", async () => {
    const CATALOG = ["org:read", "user:read", "ticket:read", "billing:read"];
    go("/billing/invoices/5", { "/api/v1/auth/me": json(me("tech", CATALOG)), "/api/v1/agreements": json([]) });
    expect(await screen.findByRole("link", { name: "Agreements" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Products" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Invoices" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Receivables/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Draft invoice #5")).not.toBeInTheDocument();
    const urls = (fetch as unknown as { mock: { calls: string[][] } }).mock.calls.map((c) => c[0]);
    expect(urls.filter((u) => /invoices|receivables|billing-notices/.test(u))).toEqual([]);
  });
});
