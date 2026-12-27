import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const me = { id: 1, email: "u@example.com", display_name: "Una", role: "tech", permissions: ["org:read", "ticket:read", "rmm:view"] };
const counts = { devices: 3, managed: 2, alerts: 1, os: 1, os_ending: 2, os_unknown: 1, silent: 1, unmanaged: 0, warranty: 0, warranty_unknown: 2 };
const overview = (over = {}, c = {}) => ({
  rmm_connected: true, rmm_synced_at: new Date().toISOString(), rmm_stale: false, silent_after_days: 14, os_ending_days: 90, os_dates_reviewed_on: "2026-12-27", os_dates_stale: false,
  totals: { ...counts, ...c }, clients: [{ organization_id: 3, organization_name: "Acme", ...counts, ...c }], ...over,
});
const finding = (over = {}) => ({
  check: "alerts", organization_id: 3, organization_name: "Acme", asset_id: 8, asset_name: "PC-1", asset_kind: "computer",
  rmm_device_id: "d-1", severity: "CRITICAL", message: "Disk failing", ticket_id: 42, since: "2026-10-02T12:00:00Z", warranty_end: null, os_version: null, os_ends: null, ...over,
});

function go(path: string, handlers: Record<string, unknown>) {
  const all: Record<string, unknown> = { "/api/v1/auth/me": me, ...handlers };
  vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(url in all ? new Response(JSON.stringify(all[url])) : new Response("{}", { status: 404 }))));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[path]}><App /></MemoryRouter></QueryClientProvider>);
}
afterEach(() => vi.unstubAllGlobals());

describe("security page", () => {
  it("opens the devices behind a client's count", async () => {
    go("/security", {
      "/api/v1/security/overview": overview(),
      "/api/v1/security/overview?organization_id=3": overview(),
      "/api/v1/security/findings?organization_id=3&check=alerts": [finding()],
    });
    fireEvent.click(await screen.findByRole("button", { name: "1 open alerts at Acme" }));
    const table = await screen.findByRole("table", { name: "Problems found" });
    expect(await within(table).findByRole("link", { name: "PC-1" })).toHaveAttribute("href", "/rmm/devices/d-1");
    expect(within(table).getByText("Critical")).toBeInTheDocument();
    expect(within(table).getByRole("link", { name: "Open ticket" })).toHaveAttribute("href", "/tickets/42");
  });

  it("says not measured instead of zero when no RMM is connected", async () => {
    const none = { managed: null, os: null, os_ending: null, os_unknown: null, alerts: null, silent: null, unmanaged: null };
    go("/security", { "/api/v1/security/overview": overview({ rmm_connected: false, rmm_synced_at: null }, none) });
    expect(await screen.findByText(/No RMM is connected/)).toBeInTheDocument();
    expect(screen.getAllByText("Not measured")).toHaveLength(4);
    expect(screen.getByRole("button", { name: /Open alerts \(not measured\)/ })).toHaveTextContent("—");
  });

  it("lists devices whose Windows support ends soon", async () => {
    go("/security", {
      "/api/v1/security/overview": overview(),
      "/api/v1/security/findings?check=os_ending": [finding({ check: "os_ending", os_version: "Windows Server 2016 Standard  (build 14393)", os_ends: "2027-01-12" })],
    });
    fireEvent.click(await screen.findByRole("button", { name: /2 devices lose Windows support within 90 days/ }));
    expect(await screen.findByText(/build 14393\): support ends .*12 Jan 2027/)).toBeInTheDocument();
    expect(screen.getByText(/not measured on 1 device/)).toBeInTheDocument();
  });

  it("warns when the sync is out of date and lists what nothing checks", async () => {
    go("/security", { "/api/v1/security/overview": overview({ rmm_stale: true }) });
    expect(await screen.findByText(/sync is out of date/)).toBeInTheDocument();
    expect(screen.getByText(/disk encryption, antivirus/)).toBeInTheDocument();
  });
});
