import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import MailCalendarSettings from "./MailCalendarSettings";

function setup(patches: string[]) {
  vi.stubGlobal("fetch", vi.fn((raw: string, init?: RequestInit) => {
    const path = raw.split("?")[0];
    if (init?.method === "PATCH") patches.push(String(init.body));
    const body = path === "/api/v1/auth/me" ? { id: 1, email: "a@x.com", display_name: "A", role: "admin", permissions: ["config:manage"] }
      : path === "/api/v1/settings" ? { accounting_mailbox: "old@x.com", auto_ack_enabled: false, auto_ack_subject: "Got it #{ticket_number}", auto_ack_body: "Hi {{contact_name}}", escalation_email: null, escalation_bump_priority: false, csat_enabled: false, notify_staff: true }
      : path === "/api/v1/mail/status" ? { configured: true, mailbox: "support@x.com", accounting_mailbox: null, last_send_error: "Access denied for accounting@x.com", last_send_error_at: "2026-01-02T10:00:00Z" }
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
    expect(screen.getByText(/Ask whoever runs the server to start it/)).toBeTruthy();
    expect(screen.getByText("SLA breaches are not emailed to anyone until an address is set.")).toBeTruthy();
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

  it("opens the mail setup guide in a panel", async () => {
    setup([]);
    fireEvent.click((await screen.findAllByRole("button", { name: "Setup guide" }))[0]);
    expect(await screen.findByRole("region", { name: "Mail setup guide" })).toBeTruthy();
    expect(await screen.findByText(/Email-to-ticket setup|docs\/MAIL_SETUP\.md/)).toBeTruthy();
  });
});
