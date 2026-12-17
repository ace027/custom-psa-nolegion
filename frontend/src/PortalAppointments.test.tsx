import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
const meBase = { contact_name: "Pat Payer", email: "pat@acme.com", organization_name: "Acme Corp", company_name: "Acme MSP", can_see_billing: false, can_see_all_tickets: false, can_see_devices: false, timezone: "America/Chicago", support_email: null, support_phone: null };
const day = 86400000;
const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();
const appt = (id: number, startOffset: number, over = {}) => ({ id, ticket_id: 40 + id, ticket_number: 10040 + id, ticket_subject: `Subject ${id}`, starts_at: iso(startOffset), ends_at: iso(startOffset + 3600000), tech_first_name: "Sam", ...over });

function go(handlers: Record<string, () => Response>) {
  vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(handlers[url]?.() ?? new Response("{}", { status: 404 }))));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={["/portal/appointments"]}><App /></MemoryRouter></QueryClientProvider>);
}
afterEach(() => vi.unstubAllGlobals());
const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

describe("portal appointments", () => {
  it("groups upcoming and past, shows the tech first name and links to the ticket", async () => {
    go({ "/api/v1/portal/me": json(meBase), "/api/v1/portal/appointments": json([appt(1, -5 * day), appt(2, 2 * day)]) });
    expect(await screen.findByText("Upcoming")).toBeInTheDocument();
    expect(screen.getByText("Past 30 days")).toBeInTheDocument();
    expect(screen.getAllByText("Technician: Sam")).toHaveLength(2);
    expect(screen.getByRole("link", { name: /Subject 2/ })).toHaveAttribute("href", "/portal/tickets/42");
    expect(screen.getByRole("link", { name: /Subject 1/ })).toHaveAttribute("href", "/portal/tickets/41");
    expect(screen.getByRole("link", { name: "Appointments" })).toBeInTheDocument();
  });

  it("says so when there are no appointments", async () => {
    go({ "/api/v1/portal/me": json(meBase), "/api/v1/portal/appointments": json([]) });
    expect(await screen.findByText("No visits are booked. When a technician is scheduled for one of your tickets, it appears here.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open a ticket" })).toHaveAttribute("href", "/portal/tickets");
  });

  it("shows an error when the request fails", async () => {
    go({ "/api/v1/portal/me": json(meBase), "/api/v1/portal/appointments": json({ detail: "Boom" }, 500) });
    expect(await screen.findByText(/Boom/)).toBeInTheDocument();
    expect(screen.queryByText(/No visits are booked/)).toBeNull();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("names the company time zone only when the browser zone differs", async () => {
    const other = browserZone === "Asia/Tokyo" ? "America/Chicago" : "Asia/Tokyo";
    go({ "/api/v1/portal/me": json({ ...meBase, timezone: other }), "/api/v1/portal/appointments": json([appt(2, 2 * day)]) });
    expect(await screen.findByText(new RegExp(`\\(${other.split("/")[1].replace("_", " ")} time\\)`))).toBeInTheDocument();
    cleanup();
    go({ "/api/v1/portal/me": json({ ...meBase, timezone: browserZone }), "/api/v1/portal/appointments": json([appt(2, 2 * day)]) });
    await screen.findByText("Upcoming");
    expect(screen.queryByText(/ time\)/)).toBeNull();
  });
});
