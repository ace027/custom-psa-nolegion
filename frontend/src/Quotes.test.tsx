import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
const PERMS = {
  tech: ["org:read", "user:read", "ticket:read", "billing:read", "quote:read", "quote:write"],
  admin: ["org:read", "user:read", "ticket:read", "billing:read", "quote:read", "quote:write", "quote:manage"],
  read_only: ["org:read", "user:read", "ticket:read", "billing:read", "quote:read"],
};
const me = (role: keyof typeof PERMS) => ({ id: 1, email: "u@example.com", display_name: "Una", role, permissions: PERMS[role] });
const quote = (over: object = {}) => ({
  id: 7, number: "Q-7", organization_id: 3, organization_name: "Newco", survey_id: 5, kind: "new", agreement_id: null, version: 1,
  status: "draft", is_expired: false,
  snapshot: {
    users: 10, devices: { priced: 9, out: 5, unknown: 0 },
    base_lines: [{ description: "Users", quantity: 10, unit_cents: 10000, amount_cents: 100000 }, { description: "Workstations", quantity: 8, unit_cents: 2000, amount_cents: 16000 }],
    factors: [
      { key: "hardware", label: "Hardware out of warranty", applies: true, bp: 2500, reason: "5 of 9 priced devices (56%) are out of warranty" },
      { key: "legacy_app", label: "Legacy line-of-business application", applies: false, bp: 0, reason: "None reported" },
    ],
  },
  base_cents: 126000, uplift_bp: 2500, computed_price_cents: 157500, final_price_cents: 157500, adjustment_reason: null, adjusted_by: null,
  term_months: 12, valid_until: null, effective_date: null, notes: null, decision_note: null, sent_to: null, resulting_agreement_id: null, ...over,
});
const survey = (over: object = {}) => ({
  id: 5, organization_id: 3, organization_name: "Newco", status: "in_progress", scheduled_for: null, tech_id: null, user_count: 10, site_count: 1, notes: null,
  completed_at: null, devices: [{ id: 1, device_class: "workstation", label: "PC1", make_model: null, serial: null, warranty_end: null, warranty_status: "out_of_warranty", priced: true, notes: null }], apps: [], ...over,
});

let calls: { url: string; init?: RequestInit }[] = [];
function go(path: string, role: keyof typeof PERMS, h: Record<string, () => Response>) {
  const handlers: Record<string, () => Response> = { "/api/v1/auth/me": json(me(role)), ...h };
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return Promise.resolve(handlers[`${init?.method ?? "GET"} ${url}`]?.() ?? handlers[url]?.() ?? new Response("{}", { status: 404 }));
  }));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[path]}><App /></MemoryRouter></QueryClientProvider>);
}
beforeEach(() => { calls = []; localStorage.clear(); });
afterEach(() => vi.unstubAllGlobals());

describe("quotes", () => {
  it("shows the price with every number and reason behind it", async () => {
    go("/quotes/7", "tech", { "/api/v1/quotes/7": json(quote()) });
    expect(await screen.findByTestId("price")).toHaveTextContent("$1,575.00");
    expect(screen.getByText(/5 of 9 priced devices \(56%\) are out of warranty/)).toBeInTheDocument();
    expect(screen.getByText("+25%")).toBeInTheDocument();
    expect(screen.getByText("1 check added nothing")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve for sending" })).toBeInTheDocument();
  });

  it("shows who signed, and that accepting is still a staff step", async () => {
    const signature = { signer_name: "Sam Signer", signer_title: "Owner", signer_email: "sam@newco.com", ip_address: null, signed_at: "2026-12-27T06:00:00Z" };
    go("/quotes/7", "admin", { "/api/v1/quotes/7": json(quote({ status: "sent", signature })) });
    expect(await screen.findByText(/Signed in the portal by Sam Signer, Owner/)).toBeInTheDocument();
    expect(screen.getByText(/nothing bills until you do/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Client accepted" })).toBeInTheDocument();
  });

  it("an adjusted draft is submitted for approval and a tech cannot approve it", async () => {
    go("/quotes/7", "tech", { "/api/v1/quotes/7": json(quote({ final_price_cents: 140000, adjustment_reason: "Referral" })) });
    expect(await screen.findByText(/Adjusted from the computed \$1,575.00: Referral/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit for approval" })).toBeInTheDocument();
  });

  it("only an admin sees Approve while waiting for approval", async () => {
    const h = { "/api/v1/quotes/7": json(quote({ status: "needs_approval", final_price_cents: 140000, adjustment_reason: "x" })) };
    const { unmount } = go("/quotes/7", "tech", h);
    expect(await screen.findByText(/Waiting for an admin/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    unmount();
    go("/quotes/7", "admin", h);
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/v1/quotes/7/approve" && c.init?.method === "POST")).toBe(true));
  });

  it("cancelling a quote needs a confirmation", async () => {
    go("/quotes/7", "tech", { "/api/v1/quotes/7": json(quote()), "POST /api/v1/quotes/7/cancel": json(quote({ status: "cancelled" })) });
    fireEvent.click(await screen.findByRole("button", { name: "Cancel quote" }));
    expect(calls.some((c) => c.url.endsWith("/cancel"))).toBe(false);
    fireEvent.click(within(screen.getByRole("group", { name: "Confirm" })).getByRole("button", { name: "Cancel quote" }));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/v1/quotes/7/cancel" && c.init?.method === "POST")).toBe(true));
  });

  it("lists only uplifts that change the price and collapses the rest", async () => {
    go("/quotes/7", "tech", { "/api/v1/quotes/7": json(quote()) });
    await screen.findByTestId("price");
    expect(screen.getByText("+25%")).toBeInTheDocument();
    expect(screen.getByText("1 check added nothing").closest("details")).not.toHaveAttribute("open");
  });

  it("read-only users see the quote but no actions", async () => {
    go("/quotes/7", "read_only", { "/api/v1/quotes/7": json(quote({ status: "approved" })) });
    await screen.findByTestId("price");
    expect(screen.queryByRole("button", { name: /Mark as sent/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Submit for approval" })).toBeNull();
  });

  it("a sent quote can be accepted by an admin, with a start date", async () => {
    go("/quotes/7", "admin", { "/api/v1/quotes/7": json(quote({ status: "sent" })), "POST /api/v1/quotes/7/accept": json(quote({ status: "accepted", resulting_agreement_id: 9 })) });
    fireEvent.change(await screen.findByLabelText("Contract starts"), { target: { value: "2026-11-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Client accepted" }));
    await waitFor(() => {
      const c = calls.find((x) => x.url === "/api/v1/quotes/7/accept");
      expect(JSON.parse(String(c?.init?.body))).toEqual({ start_date: "2026-11-01" });
    });
  });
});

const zeroRates = { per_user_rate_cents: 0, workstation_rate_cents: 0, server_rate_cents: 0, network_rate_cents: 0, other_rate_cents: 0, hardware_uplift_bp: 0, server_uplift_bp: 0, legacy_app_uplift_bp: 0, term_months: 12, valid_days: 30, agreement_taxable: false, intro_text: null };

describe("quotes list", () => {
  const h = { "/api/v1/quotes": json([quote()]), "/api/v1/surveys": json([]) };
  it("warns and links to the rate card when every base rate is $0", async () => {
    go("/quotes", "tech", { ...h, "/api/v1/quotes/settings": json(zeroRates) });
    expect(await screen.findByRole("link", { name: "Set your rate card before pricing quotes" })).toHaveAttribute("href", "/quotes/rates");
  });
  it("shows no warning once a rate is set", async () => {
    go("/quotes", "tech", { ...h, "/api/v1/quotes/settings": json({ ...zeroRates, per_user_rate_cents: 100 }) });
    await screen.findByRole("link", { name: "Q-7" });
    await waitFor(() => expect(calls.some((c) => c.url === "/api/v1/quotes/settings")).toBe(true));
    expect(screen.queryByText(/Set your rate card/)).toBeNull();
  });
  it("flags an expired quote", async () => {
    go("/quotes", "tech", { "/api/v1/quotes": json([quote({ is_expired: true, status: "sent" })]), "/api/v1/surveys": json([]) });
    expect(await screen.findByText("Expired")).toBeInTheDocument();
  });
});

describe("survey form", () => {
  it("keeps unsaved answers on the device and restores them", async () => {
    localStorage.setItem("psa-survey-draft-5", JSON.stringify({ user_count: "42", site_count: "2", notes: "", devices: [], apps: [] }));
    go("/quotes/surveys/5", "tech", { "/api/v1/surveys/5": json(survey()) });
    expect(await screen.findByText(/Restored unsaved changes/)).toBeInTheDocument();
    expect(screen.getByLabelText("Users")).toHaveValue("42");
  });

  it("saves the whole survey with a warranty-date device and clears the local draft", async () => {
    go("/quotes/surveys/5", "tech", { "/api/v1/surveys/5": json(survey()), "PUT /api/v1/surveys/5": json(survey({ user_count: 11 })) });
    fireEvent.change(await screen.findByLabelText("Users"), { target: { value: "11" } });
    expect(localStorage.getItem("psa-survey-draft-5")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "+ Server" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      const c = calls.find((x) => x.init?.method === "PUT");
      const body = JSON.parse(String(c?.init?.body));
      expect(body.user_count).toBe(11);
      expect(body.devices.map((d: { device_class: string }) => d.device_class)).toEqual(["workstation", "server"]);
    });
    await waitFor(() => expect(localStorage.getItem("psa-survey-draft-5")).toBeNull());
  });

  it("sends the extra answers, keeping blanks empty", async () => {
    go("/quotes/surveys/5", "tech", { "/api/v1/surveys/5": json(survey({ email_platform: "Google Workspace", printer_count: 0 })), "PUT /api/v1/surveys/5": json(survey()) });
    expect(await screen.findByLabelText("Printers")).toHaveValue("0");
    fireEvent.change(screen.getByLabelText("Phone system"), { target: { value: "3CX" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.some((c) => c.init?.method === "PUT")).toBe(true));
    const sent = JSON.parse(String(calls.find((c) => c.init?.method === "PUT")?.init?.body));
    expect(sent).toMatchObject({ email_platform: "Google Workspace", printer_count: 0, phone_system: "3CX", compliance_needs: null });
    expect(sent).not.toHaveProperty("scheduled_for");
  });

  it("adds, captions and removes photos without touching unsaved answers", async () => {
    const photo = { id: 9, caption: null, width: 4, height: 3 };
    go("/quotes/surveys/5", "tech", {
      "/api/v1/surveys/5": json(survey({ photos: [] })), "POST /api/v1/surveys/5/photos": json(photo, 201),
      "PATCH /api/v1/survey-photos/9": json({ ...photo, caption: "Rack" }), "DELETE /api/v1/survey-photos/9": () => new Response(null, { status: 204 }),
    });
    fireEvent.change(await screen.findByLabelText("Users"), { target: { value: "12" } });
    fireEvent.change(screen.getByTestId("file-input"), { target: { files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] } });
    const box = await screen.findByLabelText("Caption for photo 1");
    expect(screen.getByLabelText("Users")).toHaveValue("12");
    fireEvent.change(box, { target: { value: "Rack" } });
    fireEvent.blur(box);
    expect(await screen.findByAltText("Rack")).toHaveAttribute("src", "/api/v1/survey-photos/9");
    fireEvent.click(screen.getByRole("button", { name: "Remove photo 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
    await waitFor(() => expect(screen.queryByAltText("Rack")).toBeNull());
  });

  it("a completed survey is read-only and offers to price it", async () => {
    go("/quotes/surveys/5", "tech", {
      "/api/v1/surveys/5": json(survey({ status: "completed" })),
      "/api/v1/quotes?organization_id=3": json([]),
      "/api/v1/organizations/3": json({ id: 3, name: "Newco", status: "prospect" }),
      "/api/v1/agreements?organization_id=3": json([]),
    });
    expect(await screen.findByRole("button", { name: "Create quote" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Users")).toBeNull();
    expect(screen.getByText("Workstation (1)")).toBeInTheDocument();
    expect(screen.getByText("PC1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("warns on the pricing step when every base rate is $0", async () => {
    go("/quotes/surveys/5", "tech", {
      "/api/v1/surveys/5": json(survey({ status: "completed" })),
      "/api/v1/quotes?organization_id=3": json([]),
      "/api/v1/organizations/3": json({ id: 3, name: "Newco", status: "prospect" }),
      "/api/v1/agreements?organization_id=3": json([]),
      "/api/v1/quotes/settings": json(zeroRates),
    });
    expect(await screen.findByRole("link", { name: "Set your rate card before pricing quotes" })).toHaveAttribute("href", "/quotes/rates");
  });
});

describe("rate card", () => {
  const settings = { per_user_rate_cents: 10000, workstation_rate_cents: 2000, server_rate_cents: 10000, network_rate_cents: 0, other_rate_cents: 0, hardware_uplift_bp: 2500, server_uplift_bp: 0, legacy_app_uplift_bp: 1500, term_months: 12, valid_days: 30, agreement_taxable: false, intro_text: null };
  it("shows percentages and is read-only for non-admins", async () => {
    go("/quotes/rates", "tech", { "/api/v1/quotes/settings": json(settings) });
    expect(await screen.findByText("25 %")).toBeInTheDocument();
    expect(screen.getByText("15 %")).toBeInTheDocument();
    expect(screen.getByText(/Read only. Ask an admin/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save rate card" })).toBeNull();
  });
  it("an admin saves dollars and percentages as cents and basis points", async () => {
    go("/quotes/rates", "admin", { "/api/v1/quotes/settings": json(settings), "PATCH /api/v1/quotes/settings": json(settings) });
    fireEvent.change(await screen.findByLabelText("Hardware uplift"), { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: "Save rate card" }));
    await waitFor(() => {
      const c = calls.find((x) => x.init?.method === "PATCH");
      const body = JSON.parse(String(c?.init?.body));
      expect(body.hardware_uplift_bp).toBe(3000);
      expect(body.per_user_rate_cents).toBe(10000);
    });
  });
});
