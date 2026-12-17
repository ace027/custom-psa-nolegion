import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
const perms = (role: string, permissions: string[]) => ({ id: 1, email: "u@example.com", display_name: "Una User", role, permissions });
const READ = ["org:read", "user:read", "ticket:read"];

const ticket = (over = {}) => ({
  id: 7, number: 10007, organization_id: 1, organization_name: "Acme", contact_id: null, contact_name: null,
  site_id: null, queue_id: 1, queue_name: "Support", category_id: null, category_name: null,
  priority_id: 3, priority_name: "Normal", priority_rank: 3, status: "open", assignee_id: null,
  assignee_name: null, subject: "Printer down", description: "It is jammed", source: "ui",
  requester_email: null, needs_triage: false, sla_state: "at_risk", sla_first_response_due: null,
  sla_resolution_due: null, first_responded_at: null, created_at: "2026-09-30T12:00:00Z",
  updated_at: "2026-09-30T12:00:00Z", ...over,
});
const base = {
  "/api/v1/queues": json([{ id: 1, name: "Support", archived_at: null, is_default: true }]),
  "/api/v1/categories": json([]),
  "/api/v1/priorities": json([{ id: 3, name: "Normal", rank: 3, archived_at: null, is_default: true, first_response_minutes: 240, resolution_minutes: 1440 }]),
  "/api/v1/work-types": json([{ id: 1, name: "Remote", archived_at: null }]),
  "/api/v1/users": json([]),
  "/api/v1/settings": json({ timezone: "America/Chicago", business_days: [0, 1, 2, 3, 4], business_start_minute: 480, business_end_minute: 1020, billing_increment_minutes: 15, sla_at_risk_percent: 25 }),
  "/api/v1/tickets/7/notes": json([
    { id: 1, author_name: "Una User", author_email: null, visibility: "internal", source: "ui", body: "secret thought", created_at: "2026-09-30T12:05:00Z", email_status: null },
    { id: 2, author_name: null, author_email: "pat@acme.com", visibility: "customer", source: "email", body: "still broken", created_at: "2026-09-30T12:10:00Z", email_status: "received" },
  ]),
  "/api/v1/tickets/7/time": json([{ id: 1, user_id: 1, work_type_id: 1, work_date: "2026-09-30", minutes_actual: 20, minutes_billable: 30, billable: true, note: null, voided_at: null }]),
  "/api/v1/tickets/7/attachments": json([{ id: 5, filename: "report.pdf", size_bytes: 2048 }]),
};

function run(handlers: Record<string, () => Response>, route = "/tickets/7") {
  vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(handlers[url]?.() ?? new Response("{}", { status: 404 }))));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[route]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("ticket list", () => {
  const listUrls = () => (fetch as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0])).filter((u) => u.startsWith("/api/v1/tickets?"));
  const page = (items: unknown[]) => json({ items, total: items.length, limit: 50, offset: 0 });

  it("sends unscheduled=true from the URL, shows the chip and clears it with Reset filters", async () => {
    run({ ...base, "/api/v1/auth/me": json(perms("tech", READ)) }, "/tickets?unscheduled=true");
    vi.mocked(fetch).mockImplementation((url) => Promise.resolve(
      String(url).startsWith("/api/v1/tickets?") ? page([ticket()])() : (base as Record<string, () => Response>)[String(url)]?.() ?? (String(url) === "/api/v1/auth/me" ? json(perms("tech", READ))() : new Response("{}", { status: 404 })),
    ));
    expect(await screen.findByText("Needs scheduling")).toBeInTheDocument();
    await waitFor(() => expect(listUrls().some((u) => u.includes("unscheduled=true"))).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    await waitFor(() => expect(screen.queryByText("Needs scheduling")).toBeNull());
    await waitFor(() => expect(listUrls().at(-1)).not.toContain("unscheduled"));
  });

  it("shows a resolved ticket in the same tone as search", async () => {
    run({ ...base, "/api/v1/auth/me": json(perms("tech", READ)), "/api/v1/tickets?limit=50&offset=0&sort=updated&descending=true&open_only=true": page([ticket({ status: "resolved" })]) }, "/tickets");
    expect(await screen.findByText("Resolved")).toHaveClass("bg-green-100");
  });
});

describe("ticket page", () => {
  it("shows notes, time, attachments and the SLA badge for a tech", async () => {
    run({ ...base, "/api/v1/auth/me": json(perms("tech", [...READ, "ticket:write", "time:write"])), "/api/v1/tickets/7": json(ticket()) });
    expect(await screen.findByText(/#10007 Printer down/)).toBeInTheDocument();
    expect(screen.getByText("SLA at risk")).toBeInTheDocument();
    expect(screen.getByText("secret thought")).toBeInTheDocument();
    expect(screen.getByText(/internal note/)).toBeInTheDocument();
    expect(screen.getByText(/email from customer/)).toBeInTheDocument();
    expect(screen.getAllByText("30 min").length).toBeGreaterThan(0);
    expect(screen.getByText(/Total billable/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "report.pdf" })).toHaveAttribute("href", "/api/v1/attachments/5/download");
    expect(screen.getByRole("button", { name: "Add note" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log time" })).toBeInTheDocument();
  });

  it("hides write controls from read-only users", async () => {
    run({ ...base, "/api/v1/auth/me": json(perms("read_only", READ)), "/api/v1/tickets/7": json(ticket()) });
    expect(await screen.findByText(/#10007 Printer down/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add note" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Log time" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("combobox")[0]).toBeDisabled(); // status select
  });

  it("shows the triage panel for unmatched tickets and blocks time logging", async () => {
    run({
      ...base,
      "/api/v1/auth/me": json(perms("tech", [...READ, "ticket:write", "time:write"])),
      "/api/v1/tickets/7": json(ticket({ organization_id: null, organization_name: null, needs_triage: true, requester_email: "stranger@x.com", source: "email" })),
      "/api/v1/organizations?limit=200&include_archived=false&q=": json({ items: [{ id: 1, name: "Acme", status: "active", archived_at: null }], total: 1, limit: 200, offset: 0 }),
    });
    expect(await screen.findByText("Needs triage")).toBeInTheDocument();
    expect(screen.getByText("stranger@x.com")).toBeInTheDocument();
    expect(screen.getByText(/Assign an organization before logging time/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Log time" })).not.toBeInTheDocument();
  });
});

describe("dashboard and navigation", () => {
  it("lands on the dashboard with counts, and hides Settings from techs", async () => {
    const t = ticket({ sla_state: "breached" });
    vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(
      ({
        "/api/v1/auth/me": json(perms("tech", [...READ, "ticket:write"])),
        "/api/v1/dashboard": json({ my_open: [], unassigned: [t], sla_at_risk: [t], counts: { open: 4, mine: 0, unassigned: 1, sla_at_risk: 1, needs_triage: 2 } }),
      } as Record<string, () => Response>)[url]?.() ?? new Response("{}", { status: 404 }),
    )));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/"]}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Needs triage")).toBeInTheDocument();
    expect(screen.getAllByText("SLA breached").length).toBeGreaterThan(0);
    expect(screen.getByText("Nothing assigned to you.")).toBeInTheDocument();
    expect(screen.queryByText("Settings")).not.toBeInTheDocument();
  });
});

describe("tickets list", () => {
  const page = (items: unknown[]) => json({ items, total: items.length, limit: 50, offset: 0 });
  const orgs = json({ items: [{ id: 1, name: "Acme", status: "active", archived_at: null }], total: 1, limit: 200, offset: 0 });

  function list(path: string, items: unknown[] | "pending", extra: Record<string, () => Response> = {}) {
    const urls: string[] = [];
    const handlers: Record<string, () => Response> = {
      ...base,
      "/api/v1/auth/me": json(perms("tech", [...READ, "ticket:write"])),
      "/api/v1/ticket-statuses": json([{ id: 4, name: "Waiting on vendor", behavior: "waiting_on_customer", position: 1, archived_at: null }]),
      "/api/v1/ticket-types": json([]),
      "/api/v1/organizations?limit=200&include_archived=false&q=": orgs,
      ...extra,
    };
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      urls.push(url);
      if (url.startsWith("/api/v1/tickets?")) return items === "pending" ? new Promise(() => {}) : Promise.resolve(page(items)());
      return Promise.resolve(handlers[url]?.() ?? new Response("{}", { status: 404 }));
    }));
    const Where = () => <output data-testid="where">{useLocation().pathname + useLocation().search}</output>;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[path]}>
          <App />
          <Where />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    return urls;
  }
  const last = (urls: string[]) => new URLSearchParams(urls.filter((u) => u.startsWith("/api/v1/tickets?")).at(-1)!.split("?")[1]);

  it("opens the dialog for ?new=1, removes the param on close and navigates after create", async () => {
    list("/tickets?new=1", [], {
      "/api/v1/tickets": json(ticket({ id: 42 }), 201),
    });
    const dialog = await screen.findByRole("dialog", { name: "New ticket" });
    fireEvent.click(screen.getByRole("button", { name: "Create ticket" }));
    expect(screen.getByText("Choose a client.")).toBeInTheDocument();
    expect(screen.getByText("Enter a subject.")).toBeInTheDocument();
    await within(dialog).findByRole("option", { name: "Acme" });
    fireEvent.change(within(dialog).getByLabelText(/Client/), { target: { value: "1" } });
    fireEvent.change(within(dialog).getByLabelText(/Subject/), { target: { value: "Broken screen" } });
    fireEvent.click(screen.getByRole("button", { name: "Create ticket" }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/tickets/42"));
  });

  it("closing the dialog drops ?new", async () => {
    list("/tickets?new=1", []);
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/tickets$/);
  });

  it("maps the status select to params and keeps filters in the URL", async () => {
    const urls = list("/tickets", []);
    await waitFor(() => expect(last(urls).get("open_only")).toBe("true"));
    const status = await screen.findByRole("combobox", { name: "Status" });
    fireEvent.change(status, { target: { value: "all" } });
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("status=all"));
    await waitFor(() => expect(last(urls).has("open_only") || last(urls).has("status_id")).toBe(false));
    fireEvent.change(status, { target: { value: "4" } });
    await waitFor(() => expect(last(urls).get("status_id")).toBe("4"));
    expect(screen.getByTestId("where")).toHaveTextContent("status=4");
  });

  it("reads filters from the URL", async () => {
    const urls = list("/tickets?assignee=none&sort=number&descending=false&page=2", []);
    await waitFor(() => expect(urls.some((u) => u.startsWith("/api/v1/tickets?"))).toBe(true));
    const p = last(urls);
    expect(p.get("unassigned")).toBe("true");
    expect(p.get("sort")).toBe("number");
    expect(p.get("descending")).toBe("false");
    expect(p.get("offset")).toBe("50");
  });

  it("shows the sender and a badge on a triage row", async () => {
    list("/tickets", [ticket({ needs_triage: true, organization_id: null, organization_name: null, requester_email: "stranger@x.com" }), ticket({ id: 8, number: 10008, needs_triage: true, organization_name: null, requester_email: null })]);
    expect(await screen.findByText("stranger@x.com")).toBeInTheDocument();
    expect(screen.getByText("Unmatched sender")).toBeInTheDocument();
    expect(screen.getAllByText("Needs triage").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("columnheader", { name: "Client" })).toBeInTheDocument();
  });

  it("shows a skeleton, not 'No tickets', while loading", async () => {
    list("/tickets", "pending");
    expect((await screen.findAllByText("Loading…")).length).toBeGreaterThan(0);
    expect(screen.queryByText(/No tickets/)).not.toBeInTheDocument();
  });
});
