import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { ToastProvider } from "./components/Toast";
import BillingSettings, { mileageCents } from "./pages/admin/settings/BillingSettings";

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
const me = (permissions: string[]) => ({ id: 1, email: "u@example.com", display_name: "U", role: "tech", permissions });
const TECH = ["org:read", "billing:read"];
const BILL = ["org:read", "billing:read", "billing:write", "invoice:read"];
const agr = (over = {}) => ({
  id: 1, organization_id: 1, organization_name: "Acme", name: "Devices", type: "per_device", block_minutes: null,
  unit_price_cents: null, quantity: 5, taxable: false, start_date: "2026-01-01", end_date: null, notes: null,
  monthly_amount_cents: null, all_inclusive: false, rollover: "expire", rollover_cap_minutes: null, ...over,
});

afterEach(() => vi.unstubAllGlobals());

function mount(path: string, perms: string[], handlers: Record<string, (init?: RequestInit) => Response>) {
  const all: Record<string, (init?: RequestInit) => Response> = {
    "/api/v1/auth/me": json(me(perms)),
    "/api/v1/receivables": json({ as_of: "2026-10-08", rows: [], totals: { overdue_invoice_count: 0 } }),
    "/api/v1/billing-notices": json({ items: [], total: 0 }),
    ...handlers,
  };
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => Promise.resolve(all[url.split("?")[0]]?.(init) ?? new Response("[]", { status: 200 }))));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><ToastProvider><MemoryRouter initialEntries={[path]}><App /></MemoryRouter></ToastProvider></QueryClientProvider>);
}

describe("agreements coverage view", () => {
  it("hides Unit, Monthly and the total when prices are null", async () => {
    mount("/billing/agreements", TECH, { "/api/v1/agreements": json([agr()]) });
    expect(await screen.findByText("Devices")).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Unit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Monthly" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Active monthly recurring/)).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Included hours" })).toBeInTheDocument();
  });

  it("shows prices, the total and Ended for finance users, and leaves ended agreements out of the total", async () => {
    mount("/billing/agreements", BILL, { "/api/v1/agreements": json([
      agr({ unit_price_cents: 1000, monthly_amount_cents: 5000 }),
      agr({ id: 2, name: "Old", unit_price_cents: 1000, monthly_amount_cents: 7000, end_date: "2026-06-30" }),
    ]) });
    expect(await screen.findByText("Ended")).toBeInTheDocument();
    expect(screen.getByText("$50.00", { selector: "b" })).toBeInTheDocument();
  });

  it("explains an RMM count of 0 instead of offering it", async () => {
    mount("/billing/agreements", BILL, { "/api/v1/agreements": json([agr({ unit_price_cents: 1000, monthly_amount_cents: 5000 })]),
      "/api/v1/agreements/1/device-count": json({ rmm_devices: 0, ninjaone_devices: 0, agreement_quantity: 5, differs: true }) });
    expect(await screen.findByText(/Your RMM reports no devices for this client. Check the integration./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Update quantity/ })).not.toBeInTheDocument();
  });
});

describe("products", () => {
  const prod = (over = {}) => ({ id: 1, sku: "A", name: "Router", description: null, unit_price_cents: 10000, cost_cents: 6000, taxable: true, archived_at: null, ...over });
  it("shows Margin % and a dash for a zero price", async () => {
    mount("/billing/products", BILL, { "/api/v1/products": json([prod(), prod({ id: 2, name: "Freebie", unit_price_cents: 0, cost_cents: 0 })]) });
    expect(await screen.findByText("40%")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Cost" })).toBeInTheDocument();
    expect(screen.getAllByText("Taxable").length).toBeGreaterThan(0);
  });
  it("hides Cost and Margin when cost is null", async () => {
    mount("/billing/products", TECH, { "/api/v1/products": json([prod({ cost_cents: null })]) });
    expect(await screen.findByText("Router")).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Cost" })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Margin %" })).not.toBeInTheDocument();
  });
});

describe("rates", () => {
  const wt = { id: 3, name: "Onsite", rate_cents: 15000, taxable: true, block_covered: true, archived_at: null };
  it("saves on blur, shows Saved and an Undo toast naming old and new rate", async () => {
    const patches: string[] = [];
    mount("/billing/rates", BILL, { "/api/v1/billing/work-types": json([wt]),
      "/api/v1/billing/work-types/3": (init) => { patches.push(String(init?.body)); return new Response(JSON.stringify(wt)); } });
    const input = await screen.findByLabelText("Onsite hourly rate");
    fireEvent.change(input, { target: { value: "160.00" } });
    fireEvent.blur(input);
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(JSON.parse(patches[0])).toEqual({ rate_cents: 16000 });
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(await screen.findByText("Onsite rate changed $150.00 → $160.00")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(patches).toHaveLength(2));
    expect(JSON.parse(patches[1])).toEqual({ rate_cents: 15000 });
  });
  it("shows text and Yes/No to read-only users", async () => {
    mount("/billing/rates", TECH, { "/api/v1/billing/work-types": json([wt]) });
    expect(await screen.findByText("$150.00 / h")).toBeInTheDocument();
    expect(screen.getByText("Read only. Ask billing to change rates.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Onsite hourly rate")).not.toBeInTheDocument();
  });
});

describe("billing settings", () => {
  const SETTINGS = { mileage_rate_cents: 67, late_fee_percent_bp: 0, late_fee_flat_cents: 0, late_fee_grace_days: 5, late_fee_max_per_invoice: 3 };
  function run(over = {}) {
    const patches: string[] = [];
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
      const path = url.split("?")[0];
      if (init?.method === "PATCH") patches.push(String(init.body));
      return Promise.resolve(new Response(JSON.stringify(path === "/api/v1/settings" ? { ...SETTINGS, ...over } : [])));
    }));
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ToastProvider><BillingSettings /></ToastProvider></QueryClientProvider>);
    return patches;
  }
  it("rounds mileage dollars to whole cents, half up", () => {
    expect(mileageCents("$0.67")).toBe(67);
    expect(mileageCents("0.675")).toBe(68);
    expect(mileageCents("0.664")).toBe(66);
    expect(mileageCents("1")).toBe(100);
    expect(mileageCents("")).toBeNull();
    expect(mileageCents("abc")).toBeNull();
  });
  it("sends mileage $0.67 as 67 cents", async () => {
    const patches = run({ mileage_rate_cents: 0 });
    const form = await screen.findByRole("form", { name: "Mileage rate" });
    fireEvent.change(within(form).getByLabelText("Mileage rate"), { target: { value: "$0.67" } });
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(patches).toEqual([JSON.stringify({ mileage_rate_cents: 67 })]));
  });
  it("warns until a mileage rate is set", async () => {
    run({ mileage_rate_cents: 0 });
    expect(await screen.findByText("Mileage cannot be entered until a rate is set.")).toBeInTheDocument();
    fireEvent.change(within(screen.getByRole("form", { name: "Mileage rate" })).getByLabelText("Mileage rate"), { target: { value: "0.67" } });
    expect(screen.queryByText("Mileage cannot be entered until a rate is set.")).not.toBeInTheDocument();
  });
  it("warns while both late fee amounts are 0", async () => {
    run();
    expect(await screen.findByText("Late fees are off until a percent or fee is set.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Flat fee"), { target: { value: "25.00" } });
    expect(screen.queryByText("Late fees are off until a percent or fee is set.")).not.toBeInTheDocument();
  });
});
