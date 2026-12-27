import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import App from "./App";

const me = { id: 1, email: "tech@example.com", display_name: "Tess Tech", role: "tech", permissions: ["org:read", "ticket:read"], notify_assigned: true, notify_sla: true, notify_reply: false, staff_emails_enabled: true };

afterEach(() => vi.unstubAllGlobals());

it("lets a user turn their own notification emails on and off", async () => {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${url} ${init?.body ?? ""}`);
    return Promise.resolve(new Response(JSON.stringify(url === "/api/v1/auth/me" || url.endsWith("notifications") ? me : {}), { status: 200 }));
  }));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={["/profile"]}><App /></MemoryRouter></QueryClientProvider>);
  const box = await screen.findByLabelText(/A customer replies on my ticket/);
  expect(box).not.toBeChecked();
  fireEvent.click(box);
  await waitFor(() => expect(calls.some((c) => c.startsWith("PATCH /api/v1/auth/me/notifications") && c.includes('"notify_reply":true'))).toBe(true));
  expect(await screen.findByText("Saved")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "My profile" })).toBeInTheDocument();
  expect(screen.getByText("Tess Tech · tech@example.com · Tech")).toBeInTheDocument();
  expect(screen.queryByText("Your admin has turned ticket emails off.")).toBeNull();
});

it("shows an amber line when the company has staff emails off", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify({ ...me, staff_emails_enabled: false }), { status: 200 }))));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={["/profile"]}><App /></MemoryRouter></QueryClientProvider>);
  expect(await screen.findByText("Your admin has turned ticket emails off.")).toBeInTheDocument();
});

it("offers the timesheet reminder only to people who log time", async () => {
  const calls: string[] = [];
  let permissions = me.permissions;
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${url} ${init?.body ?? ""}`);
    return Promise.resolve(new Response(JSON.stringify(url === "/api/v1/auth/me" ? { ...me, permissions, notify_timesheet: true } : {}), { status: 200 }));
  }));
  const open = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={["/profile"]}><App /></MemoryRouter></QueryClientProvider>);
  const first = open();
  await screen.findByLabelText(/A customer replies on my ticket/);
  expect(screen.queryByLabelText(/last week's timesheet/)).toBeNull();
  first.unmount();
  permissions = [...permissions, "time:write"];
  open();
  fireEvent.click(await screen.findByLabelText(/last week's timesheet/));
  await waitFor(() => expect(calls.some((c) => c.startsWith("PATCH") && c.includes('"notify_timesheet":false'))).toBe(true));
});
