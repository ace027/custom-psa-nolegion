import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "./components/Toast";
import OrgHoursCard from "./pages/OrgHoursCard";

const URL_ = "/api/v1/organizations/12/business-hours";
const COMPANY = { timezone: "America/Chicago", business_days: [0, 1, 2, 3, 4], business_start_minute: 480, business_end_minute: 1020 };
const OWN = { timezone: "UTC", business_days: [0, 1, 2, 3, 4, 5, 6], business_start_minute: 0, business_end_minute: 1440, observe_holidays: false };

/** A tiny server: GET answers what the last PUT or DELETE left. */
function mount(initial: unknown, permissions = ["service:configure"]) {
  let hours = initial;
  const writes: { method: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    const ok = (b: unknown) => Promise.resolve(new Response(JSON.stringify(b)));
    if (url === "/api/v1/auth/me") return ok({ id: 1, role: "admin", permissions });
    if (url === "/api/v1/settings") return ok(COMPANY);
    if (url === URL_ && init?.method) {
      hours = init.method === "PUT" ? JSON.parse(String(init.body)) : null;
      writes.push({ method: init.method, body: hours });
      return init.method === "PUT" ? ok(hours) : Promise.resolve(new Response(null, { status: 204 }));
    }
    return ok(url === URL_ ? hours : []);
  }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <MemoryRouter initialEntries={["/organizations/12"]}>
          <Routes><Route path="/organizations/:id" element={<OrgHoursCard orgName="Acme" />} /></Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return writes;
}

afterEach(() => vi.unstubAllGlobals());

describe("client business hours", () => {
  it("shows the company hours and starts a client's own hours from them", async () => {
    const writes = mount(null);
    expect(await screen.findByText(/Mon, Tue, Wed, Thu, Fri, 08:00 to 17:00 \(America\/Chicago\)/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Set own hours" }));
    fireEvent.click(screen.getByLabelText("Sat"));
    fireEvent.change(screen.getByLabelText("Closes"), { target: { value: "20:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save hours" }));
    expect(await screen.findByText(/Own hours/)).toBeInTheDocument();
    expect(writes).toEqual([{ method: "PUT", body: { ...COMPANY, business_days: [0, 1, 2, 3, 4, 5], business_end_minute: 1200, observe_holidays: true } }]);
  });

  it("sets round-the-clock hours and refuses impossible ones", async () => {
    const writes = mount(null);
    fireEvent.click(await screen.findByRole("button", { name: "Set own hours" }));
    fireEvent.change(screen.getByLabelText("Closes"), { target: { value: "07:00" } });
    expect(screen.getByText("Closing time must be after opening time")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save hours" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Open 24 hours"));
    for (const d of ["Mon", "Tue", "Wed", "Thu", "Fri"]) fireEvent.click(screen.getByLabelText(d));
    expect(screen.getByText("Pick at least one day")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Sun"));
    fireEvent.click(screen.getByRole("button", { name: "Save hours" }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body).toMatchObject({ business_days: [6], business_start_minute: 0, business_end_minute: 1440 });
  });

  it("goes back to the company hours, with Undo", async () => {
    const writes = mount(OWN);
    expect(await screen.findByText(/Every day, 24 hours \(UTC\)/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Use company hours" }));
    expect(await screen.findByText("Company hours:")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Own hours:")).toBeInTheDocument();
    expect(writes).toEqual([{ method: "DELETE", body: null }, { method: "PUT", body: OWN }]);
  });

  it("is read-only without the service settings permission", async () => {
    mount(OWN, ["org:read", "org:write"]);
    expect(await screen.findByText(/Every day, 24 hours/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
