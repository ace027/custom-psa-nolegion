import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { ToastProvider } from "./components/Toast";

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
const me = { contact_name: "Pat Payer", email: "pat@acme.com", organization_name: "Acme Corp", company_name: "Acme MSP", can_see_billing: false, can_see_all_tickets: false, can_see_devices: false, phone: null, title: null, timezone: "America/Chicago", support_email: null, support_phone: null };
const tk = (id: number, status: string, over = {}) => ({ id, number: 10000 + id, subject: `Subject ${id}`, status, created_at: "2026-09-30T12:00:00Z", updated_at: "2026-09-30T12:00:00Z", mine: true, ...over });
const note = { id: 1, author: "Sam Tech", from_you: false, from_support: true, body: "Looking now", created_at: "2026-09-30T13:00:00Z" };

function go(path: string, handlers: Record<string, () => Response>, calls: string[] = []) {
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    const key = init?.method && init.method !== "GET" ? `${init.method} ${url}` : url;
    calls.push(`${key} ${init?.body ?? ""}`);
    return Promise.resolve(handlers[key]?.() ?? new Response("{}", { status: 404 }));
  }));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><ToastProvider><MemoryRouter initialEntries={[path]}><App /></MemoryRouter></ToastProvider></QueryClientProvider>);
}
afterEach(() => vi.unstubAllGlobals());

const list = (tickets: unknown[]) => ({ "/api/v1/portal/me": json(me), "/api/v1/portal/tickets": json(tickets) });
const detail = (t: ReturnType<typeof tk>, notes = [note]) => ({
  ...list([t]),
  [`/api/v1/portal/tickets/${t.id}`]: json({ ...t, description: "It is slow", notes }),
  [`/api/v1/portal/tickets/${t.id}/attachments`]: json([]),
});

describe("portal tickets", () => {
  it("hides closed tickets until Show closed is switched on", async () => {
    go("/portal/tickets", list([tk(1, "open"), tk(2, "closed"), tk(3, "resolved")]));
    expect(await screen.findByText(/Subject 1/)).toBeInTheDocument();
    expect(screen.queryByText(/Subject 2/)).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: "Show closed (2 hidden)" }));
    expect(screen.getByText(/Subject 2/)).toBeInTheDocument();
    expect(screen.getByText(/Subject 3/)).toBeInTheDocument();
  });

  it("shows Requested by only when a ticket has it", async () => {
    go("/portal/tickets", list([tk(1, "open")]));
    await screen.findByText(/Subject 1/);
    expect(screen.queryByRole("columnheader", { name: "Requested by" })).toBeNull();
    go("/portal/tickets", list([tk(1, "open", { requested_by: "Lee K." })]));
    expect(await screen.findByRole("columnheader", { name: "Requested by" })).toBeInTheDocument();
  });

  it("opens a ticket from the New ticket panel and goes to it", async () => {
    const calls: string[] = [];
    const created = tk(7, "new");
    go("/portal/tickets", { ...detail(created, []), "POST /api/v1/portal/tickets": json(created, 201), "/api/v1/portal/tickets": json([]) }, calls);
    fireEvent.click(await screen.findAllByRole("button", { name: "New ticket" }).then((b) => b[0]));
    fireEvent.change(screen.getByLabelText(/Subject/), { target: { value: "Printer down" } });
    fireEvent.change(screen.getByLabelText(/What is happening/), { target: { value: "It jams" } });
    fireEvent.click(screen.getByRole("button", { name: "Open ticket" }));
    await waitFor(() => expect(calls.some((c) => c.startsWith("POST /api/v1/portal/tickets") && c.includes("Printer down"))).toBe(true));
    expect(await screen.findByRole("heading", { name: /#10007 Subject 7/ })).toBeInTheDocument();
  });

  it("asks for the chosen type's fields and shows why the server refused", async () => {
    const calls: string[] = [];
    go("/portal/tickets", {
      ...list([]),
      "/api/v1/portal/ticket-types": json([{ id: 7, name: "New hire", fields: [{ id: 1, name: "Manager", field_type: "text", options: null, required: true }] }]),
      "POST /api/v1/portal/tickets": json({ detail: "You have opened a lot of tickets today" }, 409),
    }, calls);
    const posts = () => calls.filter((c) => c.startsWith("POST /api/v1/portal/tickets"));
    fireEvent.click(await screen.findAllByRole("button", { name: "New ticket" }).then((b) => b[0]));
    fireEvent.change(await screen.findByLabelText("Type of request"), { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText(/Subject/), { target: { value: "New starter" } });
    fireEvent.change(screen.getByLabelText(/What is happening/), { target: { value: "Monday" } });
    fireEvent.click(screen.getByRole("button", { name: "Open ticket" }));
    expect(await screen.findByText("This is required.")).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
    fireEvent.change(screen.getByLabelText(/Manager/), { target: { value: "Ann" } });
    fireEvent.click(screen.getByRole("button", { name: "Open ticket" }));
    expect(await screen.findByText("You have opened a lot of tickets today")).toBeInTheDocument();
    expect(posts()[0]).toContain('"type_id":7,"custom_values":{"1":"Ann"}');
  });
});

describe("portal ticket detail", () => {
  it("labels support notes with (Support team) and a badge", async () => {
    go("/portal/tickets/3", detail(tk(3, "open")));
    expect(await screen.findByText("Sam (Support team)")).toBeInTheDocument();
    expect(screen.getByText("from support")).toBeInTheDocument();
  });

  it("asks for a message when the reply is empty and sends nothing", async () => {
    const calls: string[] = [];
    go("/portal/tickets/3", detail(tk(3, "open")), calls);
    fireEvent.click(await screen.findByRole("button", { name: "Send reply" }));
    expect(await screen.findByText("Write a message before sending.")).toBeInTheDocument();
    expect(calls.some((c) => c.startsWith("POST"))).toBe(false);
  });

  it("keeps the typed text and explains when sending fails", async () => {
    go("/portal/tickets/3", { ...detail(tk(3, "open")), "POST /api/v1/portal/tickets/3/reply": json({ detail: "x" }, 500) });
    fireEvent.change(await screen.findByLabelText("Add a reply"), { target: { value: "Thanks!" } });
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    expect(await screen.findByText("We could not send your request. Check your connection and try again.")).toBeInTheDocument();
    expect(screen.getByLabelText("Add a reply")).toHaveValue("Thanks!");
  });

  it("keeps the reply box on a closed ticket with the reopen hint", async () => {
    go("/portal/tickets/4", detail(tk(4, "closed")));
    expect(await screen.findByText("Replying reopens this ticket.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send reply" })).toBeEnabled();
  });
});
