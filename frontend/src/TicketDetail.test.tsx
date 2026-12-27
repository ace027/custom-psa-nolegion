import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const ME = { id: 1, email: "u@example.com", display_name: "Una User", role: "tech" };
const STAFF = ["org:read", "user:read", "ticket:read", "ticket:write", "time:write", "billing:read", "charge:write", "schedule:read", "schedule:write"];

const ticket = (over = {}) => ({
  id: 7, number: 10007, organization_id: 1, organization_name: "Acme", contact_id: null, contact_name: null,
  site_id: null, queue_id: 1, queue_name: "Support", category_id: null, category_name: null,
  priority_id: 3, priority_name: "Normal", priority_rank: 3, status: "open", status_id: 2, status_name: "Open", assignee_id: null,
  assignee_name: null, subject: "Printer down", description: "It is jammed", source: "ui",
  requester_email: null, needs_triage: false, sla_state: "ok", sla_first_response_due: "2026-10-01T18:00:00Z",
  sla_resolution_due: null, first_responded_at: null, created_at: "2026-09-30T12:00:42Z",
  updated_at: "2026-09-30T12:00:00Z", ...over,
});
const ENTRY = { id: 11, user_id: 1, work_type_id: 1, work_date: "2026-09-30", minutes_actual: 60, minutes_billable: 60, billable: true, entry_type: "labour", note: "Cleared jam", voided_at: null, agreement_id: null, invoice_line_id: null };
const CHARGE = { id: 21, organization_id: 1, ticket_id: 7, description: "Toner", quantity: "2", unit_price_cents: 4500, taxable: true, charged_on: "2026-09-30", invoice_line_id: null, voided_at: null };

type Handler = (body: unknown) => Response;
interface Call { method: string; path: string; body: unknown }

function run(over: Record<string, Handler> = {}, t = ticket()) {
  const calls: Call[] = [];
  let current = t;
  const routes: Record<string, Handler> = {
    "GET /api/v1/auth/me": () => json({ ...ME, permissions: STAFF }),
    "GET /api/v1/tickets/7": () => json(current),
    "PATCH /api/v1/tickets/7": (b) => { current = { ...current, ...(b as object) }; return json(current); },
    "GET /api/v1/ticket-statuses": () => json([{ id: 2, name: "Open", archived_at: null }, { id: 4, name: "Resolved", archived_at: null }]),
    "GET /api/v1/queues": () => json([{ id: 1, name: "Support", archived_at: null, is_default: true }]),
    "GET /api/v1/priorities": () => json([{ id: 3, name: "Normal", rank: 3, archived_at: null }, { id: 4, name: "High", rank: 2, archived_at: null }]),
    "GET /api/v1/work-types": () => json([{ id: 1, name: "Remote", archived_at: null }]),
    "GET /api/v1/settings": () => json({ timezone: "America/Chicago", billing_increment_minutes: 15 }),
    "GET /api/v1/tickets/7/notes": () => json([{ id: 1, author_type: "human", author_name: "Una User", author_email: null, visibility: "internal", source: "ui", body: "Looking now", created_at: "2026-09-30T12:05:00Z", email_status: null }]),
    "GET /api/v1/tickets/7/time": () => json([ENTRY]),
    "GET /api/v1/product-charges": () => json([CHARGE]),
    "GET /api/v1/products": () => json([{ id: 1, name: "Toner", unit_price_cents: 4500 }]),
    "GET /api/v1/organization-timezone": () => json({ timezone: "America/Chicago" }),
    "GET /api/v1/tickets/7/links": () => json([]),
    "GET /api/v1/tickets/7/attachments": () => json([]),
    "GET /api/v1/tickets/7/hudu-articles": () => json({ configured: false, articles: [], error: null }),
    "GET /api/v1/tickets/7/csat": () => json(null),
    "GET /api/v1/users": () => json([]),
    "GET /api/v1/categories": () => json([]),
    "GET /api/v1/ticket-types": () => json([]),
    "GET /api/v1/canned-responses": () => json([]),
    "GET /api/v1/agreements": () => json([]),
    "GET /api/v1/appointments": () => json([]),
    "POST /api/v1/time-entries/11/void": () => json({}),
    "POST /api/v1/product-charges/21/void": () => json({}),
    ...over,
  };
  vi.stubGlobal("fetch", vi.fn(async (raw: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    const path = new URL(raw, "http://x").pathname;
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, body });
    const h = routes[`${method} ${path}`];
    return h ? h(body) : json({ detail: "not found" }, 404);
  }));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/tickets/7"]}><App /></MemoryRouter>
    </QueryClientProvider>,
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("ticket detail layout", () => {
  it("puts the description before the notes and the time, and dates have no seconds", async () => {
    run();
    const description = await screen.findByRole("heading", { name: "Description" });
    const notes = screen.getByRole("heading", { name: "Notes" });
    const time = screen.getByRole("heading", { name: "Time" });
    expect(description.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(notes.compareDocumentPosition(time) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("It is jammed")).toBeInTheDocument();
    expect(screen.getByLabelText("Add a note")).toBeInTheDocument();
    expect(screen.getByText(/Opened \w{3} 30 Sep, \d{2}:\d{2} via ui/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\d{1,2}:\d{2}:\d{2}/);
  });

  it("shows why a file is blocked by the malware scan instead of a link", async () => {
    const file = { size_bytes: 10, scan_signature: null };
    run({ "GET /api/v1/tickets/7/attachments": () => json([
      { ...file, id: 1, filename: "new.zip", scan_status: "pending" },
      { ...file, id: 2, filename: "bad.zip", scan_status: "infected", scan_signature: "Eicar-Test" },
      { ...file, id: 3, filename: "odd.zip", scan_status: "failed" },
      { ...file, id: 4, filename: "ok.txt", scan_status: "clean" },
      { ...file, id: 5, filename: "old.txt", scan_status: "not_scanned" },
    ]) });
    expect(await screen.findByText("Checking for malware")).toBeInTheDocument();
    expect(screen.getByText("Malware found, download blocked (Eicar-Test)")).toBeInTheDocument();
    expect(screen.getByText("Could not be checked for malware, download blocked")).toBeInTheDocument();
    for (const name of ["new.zip", "bad.zip", "odd.zip"]) expect(screen.getByText(name).closest("a")).toBeNull();
    expect(screen.getByRole("link", { name: "ok.txt" })).toHaveAttribute("href", "/api/v1/attachments/4/download");
    expect(screen.getByRole("link", { name: "old.txt" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Scan again" })).toBeNull(); // admins only
  });

  it("lets an admin scan a file again that could not be checked", async () => {
    let scan_status = "failed";
    const calls = run({
      "GET /api/v1/auth/me": () => json({ ...ME, role: "admin", permissions: [...STAFF, "config:manage"] }),
      "GET /api/v1/tickets/7/attachments": () => json([{ id: 3, filename: "odd.zip", size_bytes: 10, scan_status, scan_signature: null }]),
      "POST /api/v1/attachments/3/rescan": () => { scan_status = "pending"; return json({}); },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Scan again" }));
    expect(await screen.findByText("Checking for malware")).toBeInTheDocument();
    expect(calls.some((c) => c.method === "POST" && c.path === "/api/v1/attachments/3/rescan")).toBe(true);
  });

  it("says 'No description' when there is none", async () => {
    run({}, ticket({ description: "" }));
    expect(await screen.findByText("No description")).toBeInTheDocument();
  });

  it("shows a placeholder, not 'Loading…' text, while the ticket loads", async () => {
    run({ "GET /api/v1/tickets/7": () => new Promise(() => {}) as unknown as Response });
    await waitFor(() => expect(document.querySelector("main .animate-pulse")).not.toBeNull());
    expect(screen.queryByText("Loading…", { selector: ":not(.sr-only)" })).not.toBeInTheDocument();
  });

  it("uses the primary style only for Add note and Log time", async () => {
    run();
    await screen.findByRole("button", { name: "Book" });
    await screen.findByRole("button", { name: "Add to ticket" });
    const primary = screen.getAllByRole("button").filter((b) => b.className.includes("bg-blue-600"));
    expect(primary.map((b) => b.textContent)).toEqual(["Add note", "Log time"]);
  });

  it("opens Links and duplicates when the ticket has links", async () => {
    run({ "GET /api/v1/tickets/7/links": () => json([{ id: 3, relation: "related", ticket_id: 9, number: 10009, subject: "Big job", status: "open", status_name: "Open" }]) });
    expect(await screen.findByRole("button", { name: "Links and duplicates (1)" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("#10009 Big job")).toBeInTheDocument();
  });
});

describe("ticket detail void", () => {
  it("asks before voiding time and calls the API only after confirming", async () => {
    const calls = run();
    const table = await screen.findByRole("table", { name: "Time entries" });
    fireEvent.click(await within(table).findByRole("button", { name: "Void" }));
    const ask = screen.getByRole("group", { name: "Confirm" });
    expect(ask).toHaveTextContent("Void 1h 00m Remote on Wed 30 Sep 2026? This cannot be undone.");
    expect(calls.some((c) => c.path.endsWith("/void"))).toBe(false);

    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("group", { name: "Confirm" })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path.endsWith("/void"))).toBe(false);

    fireEvent.click(within(table).getByRole("button", { name: "Void" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Confirm" })).getByRole("button", { name: "Void" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.path === "/api/v1/time-entries/11/void")).toBe(true));
  });

  it("asks before voiding a part", async () => {
    const calls = run();
    const parts = (await screen.findByRole("heading", { name: "Parts and products" })).closest("section")!;
    fireEvent.click(await within(parts as HTMLElement).findByRole("button", { name: "Void" }));
    const ask = within(parts as HTMLElement).getByRole("group", { name: "Confirm" });
    expect(ask).toHaveTextContent("Void 2 × Toner? This cannot be undone.");
    expect(calls.some((c) => c.path.endsWith("/void"))).toBe(false);
    fireEvent.click(within(ask).getByRole("button", { name: "Void" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.path === "/api/v1/product-charges/21/void")).toBe(true));
  });
});

describe("ticket details save status", () => {
  it("shows Saved after a change", async () => {
    const calls = run();
    const priority = await screen.findByLabelText("Priority");
    await within(priority).findByRole("option", { name: "High" });
    fireEvent.change(priority, { target: { value: "4" } });
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(calls.find((c) => c.method === "PATCH")!.body).toEqual({ priority_id: 4 });
    expect(priority).toHaveValue("4");
  });

  it("puts the old value back and shows the reason when the save fails", async () => {
    run({ "PATCH /api/v1/tickets/7": () => json({ detail: "Priority is locked" }, 409) });
    const priority = await screen.findByLabelText("Priority");
    await within(priority).findByRole("option", { name: "High" });
    fireEvent.change(priority, { target: { value: "4" } });
    expect(await screen.findByText("Could not save: Priority is locked")).toBeInTheDocument();
    expect(priority).toHaveValue("3");
  });
});

describe("ticket time on phones", () => {
  it("shows each entry as a card with the agreement as text and Change", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("max-width"), addEventListener: () => {}, removeEventListener: () => {} }));
    run({ "GET /api/v1/agreements": () => json([{ id: 5, organization_id: 1, name: "Block plan", end_date: null }]) });
    expect(await screen.findByText("Wed 30 Sep 2026 · Remote · 1h 00m, billable 1h 00m")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Time entries" })).not.toBeInTheDocument();
    expect(screen.getByText("Cleared jam")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Change agreement for time entry 11" }));
    expect(screen.getByLabelText("Agreement for time entry 11")).toBeInTheDocument();
  });
});
