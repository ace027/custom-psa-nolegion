import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { ClientScopeProvider } from "./clientScope";
import OrgBillingCard from "./pages/OrgBillingCard";
import RemindersCard, { AutoSendCard } from "./pages/RemindersCard";

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
const me = (role: string, permissions: string[]) => ({ id: 1, email: "u@example.com", display_name: "Una User", role, permissions });
const READ = ["org:read", "user:read", "ticket:read", "billing:read", "invoice:read"];
const BILL = [...READ, "billing:write", "billing:finalize", "charge:write", "payment:write"];

const notice = (over = {}) => ({
  id: 7, kind: "reminder", organization_id: 1, organization_name: "Acme Corp", status: "pending", manual: false,
  stage_name: "Friendly reminder", subject: "Past due invoice", body_text: "Hello Pat,\n\nPlease pay.", to_emails: ["pat@acme.com"],
  blocked_reason: null, statement_id: null, stale: false, total_due_cents: 10000, created_at: "2026-09-30T12:00:00Z",
  decided_at: null, dismiss_reason: null, email_status: null,
  invoices: [{ invoice_id: 1, number: "INV-2026-0001", due_date: "2026-09-01", balance_cents: 10000, days_past_due: 29, new_stage: true }], ...over,
});
const page = (items: unknown[]) => ({ items, total: items.length, limit: 200, offset: 0 });
const PENDING = "/api/v1/billing-notices?status=pending&limit=200";

function go(path: string, handlers: Record<string, () => Response>, calls: string[] = []) {
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    const key = init?.method && init.method !== "GET" ? `${init.method} ${url}` : url;
    calls.push(key);
    return Promise.resolve(handlers[key]?.() ?? new Response("{}", { status: 404 }));
  }));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[path]}><App /></MemoryRouter></QueryClientProvider>);
}
afterEach(() => vi.unstubAllGlobals());

describe("reminder review queue", () => {
  it("shows what will be sent, and sends only when approved", async () => {
    const calls: string[] = [];
    go("/billing/reminders", {
      "/api/v1/auth/me": json(me("billing", BILL)), "/api/v1/receivables": json({ as_of: "2026-09-30", rows: [], totals: {} }),
      [PENDING]: json(page([notice()])), "POST /api/v1/billing-notices/7/send": json(notice({ status: "sent" })),
    }, calls);
    expect(await screen.findByText("Acme Corp")).toBeInTheDocument();
    expect(screen.getByText(/To: pat@acme.com/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(screen.getByDisplayValue("Past due invoice")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /approve & send/i }));
    expect(screen.getByText(/Send to pat@acme.com for \$100.00 \(Acme Corp\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(calls.some((c) => c.startsWith("POST"))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /approve & send/i }));
    fireEvent.click(screen.getByRole("button", { name: "Send email" }));
    await waitFor(() => expect(calls).toContain("POST /api/v1/billing-notices/7/send"));
  });

  it("blocks sending when there is no recipient or the numbers changed", async () => {
    go("/billing/reminders", {
      "/api/v1/auth/me": json(me("billing", BILL)), "/api/v1/receivables": json({ as_of: "2026-09-30", rows: [], totals: {} }),
      [PENDING]: json(page([notice({ blocked_reason: "No billing or primary contact has an email address", to_emails: [] }), notice({ id: 8, organization_name: "Beta LLC", stale: true })])),
    });
    expect(await screen.findByText(/No billing or primary contact/)).toBeInTheDocument();
    expect(screen.getByText(/Balances have changed/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve & send/i })).toBeNull();
    for (const b of screen.getAllByRole("button", { name: "Review" })) fireEvent.click(b);
    expect(screen.getByRole("button", { name: /approve & send/i })).toBeDisabled();
  });

  it("needs a reason to dismiss", async () => {
    const calls: string[] = [];
    go("/billing/reminders", {
      "/api/v1/auth/me": json(me("billing", BILL)), "/api/v1/receivables": json({ as_of: "2026-09-30", rows: [], totals: {} }),
      [PENDING]: json(page([notice()])), "POST /api/v1/billing-notices/7/dismiss": json(notice({ status: "dismissed" })),
    }, calls);
    fireEvent.click(await screen.findByRole("button", { name: "Review" }));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.getByRole("button", { name: /confirm dismiss/i })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Dismiss reason/), { target: { value: "spoke by phone" } });
    fireEvent.click(screen.getByRole("button", { name: /confirm dismiss/i }));
    await waitFor(() => expect(calls).toContain("POST /api/v1/billing-notices/7/dismiss"));
  });

  it("is read-only for people who cannot write billing", async () => {
    go("/billing/reminders", {
      "/api/v1/auth/me": json(me("tech", READ)), "/api/v1/receivables": json({ as_of: "2026-09-30", rows: [], totals: {} }),
      [PENDING]: json(page([notice()])),
    });
    expect(await screen.findByText("Acme Corp")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve & send/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /prepare reminders/i })).toBeNull();
  });

  it("shows the review count on the Billing tab", async () => {
    go("/billing/reminders", {
      "/api/v1/auth/me": json(me("billing", BILL)), "/api/v1/receivables": json({ as_of: "2026-09-30", rows: [], totals: {} }),
      [PENDING]: json(page([notice(), notice({ id: 8 })])),
    });
    expect(await screen.findByText("2 to review")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Client emails 2 to review" })).toHaveAttribute("href", "/billing/reminders");
  });

  it("labels invoice emails and lists them with the other client emails", async () => {
    go("/billing/reminders", {
      "/api/v1/auth/me": json(me("billing", BILL)), "/api/v1/receivables": json({ as_of: "2026-09-30", rows: [], totals: {} }),
      [PENDING]: json(page([notice({ kind: "invoice", stage_name: null, subject: "Invoice INV-2026-0001 from Acme MSP" })])),
    });
    expect(await screen.findByText("Invoice")).toBeInTheDocument();
    expect(screen.getByText("Invoice INV-2026-0001 from Acme MSP")).toBeInTheDocument();
  });

  it("shows a count on each segment and confirms a bulk send", async () => {
    const calls: string[] = [];
    const base = "/api/v1/billing-notices?status=";
    go("/billing/reminders", {
      "/api/v1/auth/me": json(me("billing", BILL)), "/api/v1/receivables": json({ as_of: "2026-09-30", rows: [], totals: {} }),
      [PENDING]: json(page([notice(), notice({ id: 8, organization_name: "Beta LLC", total_due_cents: 5000 })])),
      [`${base}pending&limit=1`]: json({ items: [], total: 2, limit: 1, offset: 0 }), [`${base}sent&limit=1`]: json({ items: [], total: 24, limit: 1, offset: 0 }),
      [`${base}dismissed&limit=1`]: json({ items: [], total: 3, limit: 1, offset: 0 }), [`${base}expired&limit=1`]: json({ items: [], total: 0, limit: 1, offset: 0 }),
      "POST /api/v1/billing-notices/send": json([]),
    }, calls);
    expect(await screen.findByRole("button", { name: "Pending review 2" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Sent 24" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Expired 0" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Select all ready" }));
    fireEvent.click(screen.getByRole("button", { name: "Send 2 selected" }));
    expect(screen.getByText(/Send 2 emails totalling \$150.00/)).toBeInTheDocument();
    expect(screen.getByText(/Beta LLC \$50.00/)).toBeInTheDocument();
    expect(calls).not.toContain("POST /api/v1/billing-notices/send");
    fireEvent.click(screen.getByRole("button", { name: "Send 2" }));
    await waitFor(() => expect(calls).toContain("POST /api/v1/billing-notices/send"));
  });

  it("names the overdue clients when nothing is pending", async () => {
    go("/billing/reminders", {
      "/api/v1/auth/me": json(me("billing", BILL)),
      "/api/v1/receivables": json({ as_of: "2026-09-30", rows: [{ organization_name: "Acme Corp", overdue_invoice_count: 2 }, { organization_name: "Calm Co", overdue_invoice_count: 0 }], totals: {} }),
      [PENDING]: json(page([])),
    });
    expect(await screen.findByText(/1 client has overdue invoices: Acme Corp/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Prepare reminders" })).toBeInTheDocument();
  });
});

describe("payment reminders settings card", () => {
  it("says '1 day past due' in the singular", async () => {
    const stage = (id: number, days: number) => ({ id, name: `Stage ${id}`, days_past_due: days, enabled: true, subject: "S", body: "B" });
    const settings = { auto_prepare_reminders: false, reminder_min_gap_days: 7 };
    vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(new Response(JSON.stringify(
      url === "/api/v1/billing/reminder-stages" ? [stage(1, 1), stage(2, 30)] : url === "/api/v1/settings" ? settings : {},
    )))));
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RemindersCard /></QueryClientProvider>);
    expect(await screen.findByText("Stage 1 · 1 day past due")).toBeInTheDocument();
    expect(screen.getByText("Stage 2 · 30 days past due")).toBeInTheDocument();
  });
});

describe("automatic sending", () => {
  it("shows when an email sends by itself, and which ones did", async () => {
    const at = "2026-10-01T12:00:00Z";
    go("/billing/reminders", {
      "/api/v1/auth/me": json(me("billing", BILL)), "/api/v1/receivables": json({ as_of: "2026-09-30", rows: [], totals: {} }),
      [PENDING]: json(page([notice({ auto_send_at: at }), notice({ id: 8, organization_name: "Beta LLC", auto_send_at: null })])),
      "/api/v1/billing-notices?status=sent&limit=200": json(page([notice({ status: "sent", decided_at: at, auto_sent: true })])),
    });
    expect(await screen.findAllByText(/Sends automatically/)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Sent" }));
    expect(await screen.findByText(/sent automatically/)).toBeInTheDocument();
  });

  it("asks before turning on the master switch", async () => {
    const calls = vi.fn((url: string, _init?: RequestInit) => Promise.resolve(new Response(JSON.stringify(
      url === "/api/v1/settings" ? { auto_send_billing_emails: false, auto_send_delay_hours: 24 } : [],
    ))));
    vi.stubGlobal("fetch", calls);
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AutoSendCard /></QueryClientProvider>);
    fireEvent.click(await screen.findByRole("switch"));
    expect(calls.mock.calls.some(([, i]) => i?.method === "PATCH")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    await waitFor(() => expect(calls.mock.calls.find(([, i]) => i?.method === "PATCH")?.[1]?.body).toBe(JSON.stringify({ auto_send_billing_emails: true })));
  });

  it("opts a client in only after a confirmation naming it", async () => {
    const calls: { url: string; body: unknown }[] = [];
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") calls.push({ url, body: init.body });
      return Promise.resolve(new Response(JSON.stringify(
        url === "/api/v1/auth/me" ? me("billing", BILL)
          : url.endsWith("/billing") ? { payment_terms_days: 30, tax_rate_bp: 0, do_not_remind: false, late_fees_enabled: false, auto_send_billing_emails: false, rates: [] }
          : url.includes("receivables") ? { as_of: "2026-09-30", rows: [], totals: {} } : [],
      )));
    }));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><ClientScopeProvider value={1}><OrgBillingCard orgName="Acme Corp" /></ClientScopeProvider></MemoryRouter>
      </QueryClientProvider>,
    );
    const box = await screen.findByRole("checkbox", { name: "Send billing emails to this client automatically" });
    await waitFor(() => expect(box).toBeEnabled());
    fireEvent.click(box);
    expect(screen.getByRole("group", { name: "Confirm" })).toHaveTextContent("to Acme Corp without approving each one?");
    expect(calls).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    await waitFor(() => expect(calls).toEqual([{ url: "/api/v1/organizations/1/billing", body: JSON.stringify({ auto_send_billing_emails: true }) }]));
  });
});
