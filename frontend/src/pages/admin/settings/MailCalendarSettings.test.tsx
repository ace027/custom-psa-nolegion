import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import MailCalendarSettings from "./MailCalendarSettings";

function setup(patches: string[]) {
  vi.stubGlobal("fetch", vi.fn((raw: string, init?: RequestInit) => {
    const path = raw.split("?")[0];
    if (init?.method === "PATCH") patches.push(String(init.body));
    const body = path === "/api/v1/auth/me" ? { id: 1, email: "a@x.com", display_name: "A", role: "admin", permissions: ["config:manage"] }
      : path === "/api/v1/settings" ? { accounting_mailbox: "old@x.com", auto_ack_enabled: false, auto_ack_subject: "Got it #{ticket_number}", auto_ack_body: "Hi {{contact_name}}", escalation_email: null, escalation_bump_priority: false, csat_enabled: false, notify_staff: true, csat_alert_email: null, warranty_alert_email: "old@msp.example", warranty_alert_days: [90, 30] }
      : path === "/api/v1/mail/status" ? { configured: true, mailbox: "support@x.com", accounting_mailbox: null, scanner_enabled: true, scanner_error: "The malware scanner cannot be reached", last_send_error: "Access denied for accounting@x.com", last_send_error_at: "2026-01-02T10:00:00Z" }
      : {};
    return Promise.resolve(new Response(JSON.stringify(body)));
  }));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MailCalendarSettings /></QueryClientProvider>);
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Mail and calendar settings", () => {
  it("shows the last send failure with a text label", async () => {
    setup([]);
    expect(await screen.findByText("Last send failure")).toBeTruthy();
    expect(screen.getByText(/Access denied for accounting@x.com/)).toBeTruthy();
  });

  it("saves the accounting address, and empty saves as null", async () => {
    const patches: string[] = [];
    setup(patches);
    const form = await screen.findByRole("form", { name: "Accounting sender" });
    fireEvent.change(within(form).getByLabelText("Accounting sender address"), { target: { value: "acct@x.com" } });
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(patches).toContain(JSON.stringify({ accounting_mailbox: "acct@x.com" })));
    fireEvent.change(await screen.findByLabelText("Accounting sender address"), { target: { value: "" } });
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(patches).toContain(JSON.stringify({ accounting_mailbox: "" })));
  });

  it("shows the worker status with a next step, and the SLA address warning", async () => {
    setup([]);
    expect(await screen.findByText("Worker not running")).toBeTruthy();
    expect(screen.getByText("Scanner not reachable")).toBeTruthy();
    expect(screen.getByText(/Ask whoever runs the server to start it/)).toBeTruthy();
    expect(screen.getByText("SLA breaches are not emailed to anyone until an address is set.")).toBeTruthy();
  });

  it("saves the staff alert addresses and warranty days, and an emptied address turns the alert off", async () => {
    const patches: string[] = [];
    setup(patches);
    const form = within(await screen.findByRole("form", { name: "Staff alerts" }));
    fireEvent.change(form.getByLabelText(/rates a ticket 1 or 2/), { target: { value: "lead@msp.example" } });
    fireEvent.change(form.getByLabelText(/warranties are about to end/), { target: { value: "" } });
    fireEvent.click(form.getByRole("button", { name: "Remove 90 days" }));
    fireEvent.click(form.getByRole("button", { name: "Remove 30 days" }));
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(form.getByRole("alert").textContent).toContain("Add at least one alert day");
    expect(patches).toEqual([]);
    fireEvent.click(form.getByRole("button", { name: "+ Add" }));
    fireEvent.change(form.getByLabelText("Days before the end"), { target: { value: "45" } });
    fireEvent.click(form.getByRole("button", { name: "Add day" }));
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(patches.map((p) => JSON.parse(p))).toEqual([{ csat_alert_email: "lead@msp.example", warranty_alert_email: "", warranty_alert_days: [45] }]));
  });

  it("previews the auto-acknowledgement with sample values and saves only after confirm", async () => {
    const patches: string[] = [];
    setup(patches);
    fireEvent.click(await screen.findByRole("switch", { name: /Email a confirmation/ }));
    expect(screen.getByText("Got it #10012")).toBeTruthy();
    expect(screen.getByText("Hi Pat Payer")).toBeTruthy();
    expect(patches).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    await waitFor(() => expect(patches).toEqual([JSON.stringify({ auto_ack_enabled: true })]));
  });

  it("inserts a placeholder chip into the subject", async () => {
    setup([]);
    const subject = (await screen.findByLabelText("Subject")) as HTMLInputElement;
    fireEvent.click(within(screen.getByRole("group", { name: "Insert into Subject" })).getByRole("button", { name: "{{ticket_number}}" }));
    await waitFor(() => expect(subject.value).toContain("{{ticket_number}}"));
  });

  it("lists set-aside emails, retries one and dismisses one after confirming", async () => {
    const posts: string[] = [];
    const row = { status: "quarantined", from_email: "pat@acme.com", received_at: null, error: "Graph error 400", attempts: 5, first_failed_at: "2026-01-02T10:00:00Z", last_failed_at: "2026-01-02T10:05:00Z" };
    setup([]);
    const base = fetch;
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "POST") posts.push(url);
      if (url.startsWith("/api/v1/mail/set-aside")) return Promise.resolve(new Response(JSON.stringify([{ ...row, id: 1, subject: "Broken one" }, { ...row, id: 2, subject: null, status: "retry_requested" }])));
      return base(url, init);
    }));
    cleanup();
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MailCalendarSettings /></QueryClientProvider>);
    expect(await screen.findByText("Broken one")).toBeTruthy();
    expect(screen.getByText("(no subject)")).toBeTruthy();
    expect(screen.getByText("Trying again on the next poll")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(posts).toEqual(["/api/v1/mail/set-aside/1/retry"]));
    await waitFor(() => expect((screen.getByRole("button", { name: "Dismiss" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(posts).toHaveLength(1);
    fireEvent.click(await screen.findByRole("button", { name: "Dismiss email" }));
    await waitFor(() => expect(posts).toEqual(["/api/v1/mail/set-aside/1/retry", "/api/v1/mail/set-aside/1/dismiss"]));
  });

  it("opens the mail setup guide in a panel", async () => {
    setup([]);
    fireEvent.click((await screen.findAllByRole("button", { name: "Setup guide" }))[0]);
    expect(await screen.findByRole("region", { name: "Mail setup guide" })).toBeTruthy();
    expect(await screen.findByText(/Email-to-ticket setup|docs\/MAIL_SETUP\.md/)).toBeTruthy();
  });
});
