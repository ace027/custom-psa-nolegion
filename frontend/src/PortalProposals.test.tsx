import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { ToastProvider } from "./components/Toast";

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
const me = (over = {}) => ({ contact_name: "Sam Signer", email: "sam@newco.com", organization_name: "Newco", company_name: "Acme MSP", can_see_billing: false, can_see_all_tickets: false, can_see_devices: false, can_sign_quotes: true, phone: null, title: "Owner", timezone: "America/Chicago", support_email: null, support_phone: null, ...over });
const row = { id: 7, number: "Q-7", version: 1, kind: "new", status: "open", price_cents: 157500, term_months: 12, effective_date: null, valid_until: "2027-01-26" };
const detail = (over = {}) => ({
  ...row, client_name: "Newco", client_address: "5 Oak Ave", seller_name: "Acme MSP", seller_address: null, prepared: "2026-12-27", included: "Onboarding is included; there is no separate setup fee.", found: "10 users across 1 site(s).", price_note: "The price reflects effort.",
  intro_text: null, base_lines: [{ description: "Users", quantity: 10, unit_cents: 10000, amount_cents: 100000 }], base_cents: 126000,
  factors: [{ label: "Hardware out of warranty", reason: "5 of 9", bp: 2500 }], adjustment_cents: 0,
  consent_text: "I agree to this proposal.", terms_sha256: "a".repeat(64), signed_by: null, signed_at: null, ...over,
});

let calls: { url: string; body: unknown }[] = [];
function go(path: string, handlers: Record<string, () => Response>) {
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    if (init?.method === "POST") calls.push({ url, body: JSON.parse(String(init.body)) });
    return Promise.resolve(handlers[url]?.() ?? new Response("{}", { status: 404 }));
  }));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><ToastProvider><MemoryRouter initialEntries={[path]}><App /></MemoryRouter></ToastProvider></QueryClientProvider>);
}
beforeEach(() => { calls = []; });
afterEach(() => vi.unstubAllGlobals());

describe("portal proposals", () => {
  it("lists proposals for someone who can sign", async () => {
    go("/portal/quotes", { "/api/v1/portal/me": json(me()), "/api/v1/portal/quotes": json([row, { ...row, id: 6, number: "Q-6", status: "expired" }]) });
    expect(await screen.findByRole("link", { name: "Q-7" })).toHaveAttribute("href", "/portal/quotes/7");
    expect(screen.getByText("Waiting for you")).toBeInTheDocument();
    expect(screen.getByText("Expired")).toBeInTheDocument();
  });

  it("keeps the signed copy of a withdrawn proposal", async () => {
    go("/portal/quotes/7", { "/api/v1/portal/me": json(me()), "/api/v1/portal/quotes/7": json(detail({ status: "withdrawn", signed_by: "Sam Signer", signed_at: "2026-12-27T06:00:00Z" })) });
    expect(await screen.findByText(/withdrawn this proposal/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download signed PDF" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign proposal" })).toBeNull();
  });

  it("signs only after agreeing, and sends the terms that were on screen", async () => {
    go("/portal/quotes/7", {
      "/api/v1/portal/me": json(me()), "/api/v1/portal/quotes/7": json(detail()),
      "/api/v1/portal/quotes/7/sign": json(detail({ status: "signed", signed_by: "Sam Signer", signed_at: "2026-12-27T06:00:00Z" }), 201),
    });
    const button = await screen.findByRole("button", { name: "Sign proposal" });
    expect(screen.getAllByText("$1,575.00").length).toBeGreaterThan(0);
    // everything the signature covers is on the page
    for (const t of ["Q-7, version 1", "Newco", "5 Oak Ave", "Base price", /no separate setup fee/, "10 users across 1 site(s).", "The price reflects effort."]) expect(screen.getByText(t)).toBeInTheDocument();
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByLabelText("I agree to this proposal."));
    fireEvent.click(button);
    expect(await screen.findByText(/Signed by Sam Signer on/)).toBeInTheDocument();
    expect(calls).toEqual([{ url: "/api/v1/portal/quotes/7/sign", body: { name: "Sam Signer", title: "Owner", agree: true, terms_sha256: "a".repeat(64) } }]);
    expect(screen.queryByRole("button", { name: "Sign proposal" })).toBeNull();
    expect(screen.getByRole("button", { name: "Download signed PDF" })).toBeInTheDocument();
  });

  it("asks before declining and passes the reason on", async () => {
    go("/portal/quotes/7", { "/api/v1/portal/me": json(me()), "/api/v1/portal/quotes/7": json(detail()), "/api/v1/portal/quotes/7/decline": json(detail({ status: "declined" })) });
    fireEvent.click(await screen.findByRole("button", { name: "Decline" }));
    fireEvent.change(screen.getByLabelText("Reason (optional)"), { target: { value: "Too much" } });
    expect(calls).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Decline proposal" }));
    expect(await screen.findByText("Declined")).toBeInTheDocument();
    expect(calls[0].body).toEqual({ note: "Too much" });
  });

  it("shows why signing failed", async () => {
    go("/portal/quotes/7", { "/api/v1/portal/me": json(me()), "/api/v1/portal/quotes/7": json(detail()), "/api/v1/portal/quotes/7/sign": json({ detail: "This proposal has expired. Ask us for a current one" }, 409) });
    fireEvent.click(await screen.findByLabelText("I agree to this proposal."));
    fireEvent.click(screen.getByRole("button", { name: "Sign proposal" }));
    expect(await screen.findByText(/has expired/)).toBeInTheDocument();
  });

  it("sends anyone else to tickets", async () => {
    go("/portal/quotes", { "/api/v1/portal/me": json(me({ can_sign_quotes: false })), "/api/v1/portal/tickets": json([]) });
    expect(await screen.findByText(/You do not have access to proposals/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("link", { name: "Proposals" })).toBeNull());
  });
});
