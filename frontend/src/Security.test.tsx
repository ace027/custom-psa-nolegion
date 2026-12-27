import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const me = { id: 1, email: "u@example.com", display_name: "Una", role: "tech", permissions: ["org:read", "ticket:read", "rmm:view"] };
const counts = { devices: 3, managed: 2, alerts: 1, os: 1, os_ending: 2, os_unknown: 1, silent: 1, unmanaged: 0, silent_unknown: 0, warranty: 0, warranty_unknown: 2 };
const overview = (over = {}, c = {}) => ({
  rmm_connected: true, rmm_measured: true, alerts_on: true, alert_min_severity: "MODERATE", rmm_synced_at: new Date().toISOString(), rmm_stale: false, silent_after_days: 14, os_ending_days: 90, os_dates_reviewed_on: "2026-12-27", os_dates_stale: false,
  totals: { ...counts, ...c }, clients: [{ organization_id: 3, organization_name: "Acme", rmm_stale: false, ...counts, ...c }], ...over,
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
    go("/security", { "/api/v1/security/overview": overview({ rmm_connected: false, rmm_measured: false, rmm_synced_at: null }, none) });
    expect(await screen.findByText(/No RMM is connected/)).toBeInTheDocument();
    expect(screen.getAllByText("Not measured")).toHaveLength(4);
    expect(screen.getByRole("button", { name: /Open alerts \(not measured\)/ })).toHaveTextContent("—");
  });

  it("does not show a bare zero when some of a client's devices were not measured", async () => {
    go("/security", { "/api/v1/security/overview": overview({}, { os: 0, os_unknown: 4 }) });
    expect(await screen.findByText("4 not measured")).toBeInTheDocument();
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

  it("says why alerts are not measured, and names clients with old data", async () => {
    const o = overview({ alerts_on: false, alert_min_severity: null }, { alerts: null });
    go("/security", { "/api/v1/security/overview": { ...o, clients: [{ ...o.clients[0], rmm_stale: true }] } });
    expect(await screen.findByText(/Alerts are turned off/)).toBeInTheDocument();
    expect(screen.getByText(/not updating Acme/)).toBeInTheDocument();
    expect(screen.queryByText(/Alerts below/)).toBeNull();
  });

  it("does not say no problems were found by a check that did not run", async () => {
    go("/security?check=alerts", {
      "/api/v1/security/overview": overview({ alerts_on: false, alert_min_severity: null }, { alerts: null }),
      "/api/v1/security/findings?check=alerts": [],
    });
    expect(await screen.findByText("Not measured: open alerts.")).toBeInTheDocument();
    expect(screen.queryByText(/No problems found/)).toBeNull();
  });

  it("does not call a first sync that never finished a successful one", async () => {
    const none = { managed: null, os: null, os_ending: null, os_unknown: null, alerts: null, silent: null, silent_unknown: null, unmanaged: null };
    go("/security", { "/api/v1/security/overview": overview({ rmm_measured: false, rmm_synced_at: null }, none) });
    expect(await screen.findByText(/has not finished a sync yet/)).toBeInTheDocument();
    expect(screen.queryByText(/last successful sync/)).toBeNull();
  });

  it("warns when the sync is out of date and lists what nothing checks", async () => {
    go("/security", { "/api/v1/security/overview": overview({ rmm_stale: true }) });
    expect(await screen.findByText(/sync is out of date/)).toBeInTheDocument();
    expect(screen.getByText(/disk encryption, antivirus/)).toBeInTheDocument();
  });
});
