import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { ToastProvider } from "./components/Toast";
import SecurityReports from "./pages/SecurityReports";
import SecuritySharing from "./pages/SecuritySharing";

const me = (over = {}) => ({ contact_name: "Pat", email: "pat@acme.com", organization_name: "Acme", company_name: "MSP", can_see_billing: false, can_see_all_tickets: false, can_see_devices: false, can_see_security: true, timezone: "America/Denver", support_email: null, support_phone: null, ...over });
const check = (over = {}) => ({ check: "firewall", label: "Firewall off", problems: 2, accepted: 1, not_measured: 3, ...over });
const body = (over = {}) => ({ as_of: "2026-12-27T05:00:00Z", out_of_date: false, devices: 9, score: 82, coverage: 74, min_coverage: 50, checks: [check()], not_measured: ["Leaked passwords"], ...over });

let sent: { url: string; body: unknown }[] = [];
function setup(ui: React.ReactNode, path: string, answers: Record<string, unknown>) {
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    if (init?.method === "PUT") sent.push({ url, body: JSON.parse(String(init.body)) });
    return Promise.resolve(url in answers ? new Response(JSON.stringify(answers[url])) : new Response("{}", { status: 404 }));
  }));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><ToastProvider><MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter></ToastProvider></QueryClientProvider>);
}
const portal = (m: unknown, s: unknown) => setup(<App />, "/portal/security", { "/api/v1/portal/me": m, "/api/v1/portal/security": s, "/api/v1/portal/security/reports": [{ id: 4, created_at: "2026-10-02T15:00:00Z", score: 71 }], "/api/v1/portal/tickets": [] });
beforeEach(() => { sent = []; });
afterEach(() => vi.unstubAllGlobals());

describe("portal security page", () => {
  it("shows the counts, the date in the company's zone, and what is not measured", async () => {
    portal(me(), body());
    const row = (await screen.findByText("Firewall off")).closest("tr")!;
    expect(within(row).getAllByRole("cell").slice(-3).map((c) => c.textContent)).toEqual(["2", "1", "3"]);
    expect(screen.getByText(/Measured Sat 26 Dec 2026/)).toBeInTheDocument();
    expect(screen.getByText("Leaked passwords")).toBeInTheDocument();
    expect(screen.getByText(/not an independent audit/)).toBeInTheDocument();
    expect(screen.queryByText(/numbers are old/)).toBeNull();
    expect(await screen.findByText("Score 71")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeInTheDocument();
  });

  it("never shows a zero for what was not measured", async () => {
    portal(me(), body({ as_of: null, out_of_date: true, score: null, coverage: 10, checks: [check({ problems: null, accepted: 0, not_measured: null })] }));
    const row = (await screen.findByText("Firewall off")).closest("tr")!;
    expect(within(row).getByText("Not measured")).toBeInTheDocument();
    expect(screen.getByText("Score (too little measured)")).toBeInTheDocument();
    expect(screen.getByText(/numbers are old/)).toBeInTheDocument();
  });

  it("is not there for a contact it is not shared with", async () => {
    portal(me({ can_see_security: false }), body());
    expect(await screen.findByText(/do not have access to security results/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Security" })).toBeNull();
  });
});

describe("security reports", () => {
  it("lists them for staff and says which were made on their own", async () => {
    const report = (over = {}) => ({ id: 4, created_at: "2026-10-02T15:00:00Z", score: null, quarter: null, created_by_name: "Una", ...over });
    setup(<SecurityReports orgId={3} />, "/", { "/api/v1/auth/me": { id: 1, permissions: ["org:read"] }, "/api/v1/security/reports?organization_id=3": [report({ id: 5, quarter: "2026-10-01", created_by_name: null }), report()] });
    expect(await screen.findByText("Quarterly report")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Download the report/ })[1]).toHaveAttribute("href", "/api/v1/security/reports/4/pdf");
    expect(screen.queryByRole("button", { name: "Make report" })).toBeNull(); // reading is not making
  });
});

describe("a client without devices", () => {
  it("is told that nothing is measured, not that all is clear", async () => {
    portal(me(), body({ devices: 0, score: null, coverage: null, checks: [check({ problems: null, accepted: 0, not_measured: null })] }));
    expect(await screen.findByText(/no devices on record for you yet, so nothing is measured/)).toBeInTheDocument();
    expect(screen.getByText("Not measured")).toBeInTheDocument();
    expect(screen.queryByText(/^Measured/)).toBeNull();
  });
});

describe("publishing the security summary", () => {
  const org = (security_published: boolean) => ({ "/api/v1/organizations/3": { id: 3, name: "Acme", security_published }, "/api/v1/organizations/3/security-sharing": { organization_id: 3, published: !security_published } });

  it("asks before it publishes", async () => {
    setup(<SecuritySharing orgId={3} />, "/", org(false));
    fireEvent.click(await screen.findByRole("button", { name: "Publish to portal" }));
    expect(sent).toEqual([]);
    expect(screen.getByText("Publish the security summary to Acme's portal?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(sent).toEqual([{ url: "/api/v1/organizations/3/security-sharing", body: { published: true } }]));
  });

  it("withdraws at once", async () => {
    setup(<SecuritySharing orgId={3} />, "/", org(true));
    fireEvent.click(await screen.findByRole("button", { name: "Withdraw" }));
    await waitFor(() => expect(sent[0].body).toEqual({ published: false }));
  });
});
