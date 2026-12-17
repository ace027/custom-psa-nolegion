import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { ToastProvider } from "./components/Toast";
import { parseDuration } from "./pages/admin/settings/TicketSettings";

const ME = {
  id: 1, email: "u@example.com", display_name: "Una User", role: "admin",
  permissions: ["ticket:read", "org:read", "user:read", "service:configure", "config:manage"],
};
const SETTINGS = { timezone: "UTC", business_days: [0, 1, 2, 3, 4], business_start_minute: 480, business_end_minute: 1020, billing_increment_minutes: 15, sla_at_risk_percent: 25 };
const PRIORITIES = [
  { id: 1, name: "Normal", rank: 3, first_response_minutes: 480, resolution_minutes: 4320, is_default: true, archived_at: null },
  { id: 2, name: "High", rank: 2, first_response_minutes: null, resolution_minutes: null, is_default: false, archived_at: null },
];
const STATUSES = [{ id: 7, name: "Parked", behavior: "waiting_on_customer", position: 1, archived_at: null }];

function open() {
  const calls: { method: string; url: string; body: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((raw: string, init?: RequestInit) => {
      const url = raw.split("?")[0];
      const method = init?.method ?? "GET";
      if (method !== "GET") calls.push({ method, url, body: String(init?.body) });
      const body =
        url === "/api/v1/auth/me" ? ME
        : url === "/api/v1/settings" ? SETTINGS
        : url === "/api/v1/priorities" ? PRIORITIES
        : url === "/api/v1/ticket-statuses" ? STATUSES
        : url === "/api/v1/me/bookmarks" ? { items: null }
        : [];
      return Promise.resolve(new Response(JSON.stringify(body)));
    }),
  );
  vi.spyOn(window, "prompt");
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={["/admin/settings/tickets"]}><App /></MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return calls;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Settings: Tickets", () => {
  it("parses hours and minutes", () => {
    expect(parseDuration("4h 00m")).toBe(240);
    expect(parseDuration("1h")).toBe(60);
    expect(parseDuration("45m")).toBe(45);
    expect(parseDuration("")).toBeNull();
    expect(parseDuration("soon")).toBeUndefined();
  });

  it("saves an SLA target typed as '4h 00m' as 240 minutes, with the business-time equivalent", async () => {
    const calls = open();
    const input = await screen.findByLabelText("High first response");
    fireEvent.change(input, { target: { value: "4h 00m" } });
    expect(await screen.findByText("≈ 4 business hours")).toBeInTheDocument();
    fireEvent.blur(input);
    await waitFor(() => expect(calls.find((c) => c.url === "/api/v1/priorities/2")).toBeTruthy());
    expect(JSON.parse(calls.find((c) => c.url === "/api/v1/priorities/2")!.body)).toEqual({ first_response_minutes: 240 });
    // 4320 minutes at a 9 h business day (480 to 1020)
    expect(screen.getByText("≈ 8 business days")).toBeInTheDocument();
  });

  it("renames a status inline, with no window.prompt", async () => {
    const calls = open();
    fireEvent.click(await screen.findByRole("button", { name: "Actions for Parked" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    const field = screen.getByLabelText("Name of Parked");
    fireEvent.change(field, { target: { value: "On hold" } });
    fireEvent.click(within(field.closest("form")!).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.find((c) => c.url === "/api/v1/ticket-statuses/7")).toBeTruthy());
    expect(JSON.parse(calls.find((c) => c.url === "/api/v1/ticket-statuses/7")!.body)).toEqual({ name: "On hold" });
    expect(window.prompt).not.toHaveBeenCalled();
    expect(screen.getByText("Behaves like: Waiting on customer")).toBeInTheDocument();
  });

  it("shows Undo after archiving a status", async () => {
    const calls = open();
    fireEvent.click(await screen.findByRole("button", { name: "Actions for Parked" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Archive" }));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/v1/ticket-statuses/7/archive")).toBe(true));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/v1/ticket-statuses/7/unarchive")).toBe(true));
  });
});
