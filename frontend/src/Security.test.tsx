import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const me = { id: 1, email: "u@example.com", display_name: "Una", role: "tech", permissions: ["org:read", "ticket:read", "rmm:view"] };
const counts = { devices: 3, managed: 2, alerts: 1, os: 1, os_ending: 2, os_unknown: 1, silent: 1, unmanaged: 0, silent_unknown: 0, warranty: 0, warranty_unknown: 2, accepted: {},
  updates: 1, software: 0, encryption: 2, antivirus: 0, firewall: 0, administrators: 0, remote_desktop: 0, smb1: 0, uac: 0, secure_boot: 0, tpm: 0, settings_unknown: { encryption: 1 }, score: 82, coverage: 74 };
const overview = (over = {}, c = {}) => ({
  rmm_connected: true, rmm_measured: true, alerts_on: true, alert_min_severity: "MODERATE", rmm_synced_at: new Date().toISOString(), rmm_stale: false, silent_after_days: 14, os_ending_days: 90, os_dates_reviewed_on: "2026-12-27", os_dates_stale: false, score_weights: { os: 5, tpm: 1 }, score_min_coverage: 50, software_rules: { rules: 2, listed: 1867, not_looked_at: 1800, list_copied_at: "2026-12-27T12:00:00Z", list_stale: false },
  totals: { ...counts, ...c }, clients: [{ organization_id: 3, organization_name: "Acme", rmm_stale: false, ...counts, ...c }], ...over,
});
const finding = (over = {}) => ({
  check: "alerts", organization_id: 3, organization_name: "Acme", asset_id: 8, asset_name: "PC-1", asset_kind: "computer",
  rmm_device_id: "d-1", severity: "CRITICAL", message: "Disk failing", ticket_id: 42, since: "2026-10-02T12:00:00Z", warranty_end: null, os_version: null, os_ends: null, accepted: null, ...over,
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
    expect(within(table).getByRole("link", { name: "Open ticket: open alerts on PC-1" })).toHaveAttribute("href", "/tickets/42");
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

  it("shows accepted risks beside a zero, and lets a tech see but not change them", async () => {
    const accepted = { id: 5, reason: "Spare laptop", expires_on: "2027-03-01", accepted_by: "Mo", accepted_at: "2026-12-01T12:00:00Z" };
    const o = overview({}, { silent: 0, accepted: { silent: 1 } });
    go("/security?check=silent", {
      "/api/v1/security/overview": o,
      "/api/v1/security/findings?check=silent": [finding({ check: "silent", ticket_id: null, accepted })],
    });
    expect(await screen.findByText("Until Mon 1 Mar 2027")).toBeInTheDocument();
    expect(screen.getByText(/1 accepted risk is not in these counts/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Stop accepting/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Not checking in/ }));
    expect(await screen.findByText("1 accepted")).toBeInTheDocument();
  });

  it("names the programs with a known weakness, what was not looked at, and offers no blanket acceptance", async () => {
    const message = "Contoso Zip 2, version 2.3: CVE-2026-0001, fixed in 2.4";
    go("/security?check=software", {
      "/api/v1/auth/me": { ...me, role: "manager", permissions: [...me.permissions, "risk:accept"] },
      "/api/v1/security/overview": overview({}, { software: 1 }),
      "/api/v1/security/findings?check=software": [finding({ check: "software", ticket_id: null, message })],
      "/api/v1/security/unmeasured?check=software": [],
    });
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText(/2 rules of our own.*1867 entries.*Nobody has looked at 1800 of them/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Accept risk/ })).toBeNull();
  });

  it("warns when the public list is old", async () => {
    const rules = { rules: 2, listed: 1867, not_looked_at: 1800, list_copied_at: "2026-12-20T12:00:00Z", list_stale: true };
    go("/security", { "/api/v1/security/overview": overview({ software_rules: rules }) });
    expect(await screen.findByText(/last copied Sun 20 Dec 2026, so newer entries are missing/)).toBeInTheDocument();
  });

  it("makes a ticket for a problem that has none, and links the one it has", async () => {
    go("/security?check=silent", {
      "/api/v1/auth/me": { ...me, permissions: [...me.permissions, "ticket:write"] },
      "/api/v1/security/overview": overview(),
      "/api/v1/security/findings?check=silent": [finding({ check: "silent", ticket_id: null }), finding({ check: "silent", asset_id: 9, asset_name: "PC-2" })],
      "/api/v1/security/tickets": { ticket_id: 50, ticket_number: 1050 },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Make ticket: not checking in on PC-1" }));
    const posts = () => vi.mocked(fetch).mock.calls.filter(([, i]) => i?.method === "POST");
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(JSON.parse(posts()[0][1]!.body as string)).toEqual({ asset_id: 8, check: "silent" });
    expect(screen.getByRole("link", { name: "Open ticket: not checking in on PC-2" })).toHaveAttribute("href", "/tickets/42");
    expect(screen.queryByRole("button", { name: "Make ticket: not checking in on PC-2" })).toBeNull();
  });

  it("asks for a reason before accepting a risk, then sends it", async () => {
    go("/security?check=silent", {
      "/api/v1/auth/me": { ...me, role: "manager", permissions: [...me.permissions, "risk:accept"] },
      "/api/v1/security/overview": overview(),
      "/api/v1/security/findings?check=silent": [finding({ check: "silent", ticket_id: null })],
      "/api/v1/security/accepted-risks": { id: 5 },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Accept risk: not checking in on PC-1" }));
    const form = screen.getByRole("region", { name: /Accept risk/ });
    fireEvent.click(within(form).getByRole("button", { name: "Accept risk" }));
    expect(within(form).getByText("Say why this is acceptable.")).toBeInTheDocument();
    const posts = () => vi.mocked(fetch).mock.calls.filter(([, i]) => i?.method === "POST");
    expect(posts()).toHaveLength(0);
    fireEvent.change(within(form).getByLabelText(/Reason/), { target: { value: "Spare laptop" } });
    fireEvent.click(within(form).getByRole("button", { name: "Accept risk" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(JSON.parse(posts()[0][1]!.body as string)).toMatchObject({ asset_id: 8, check: "silent", reason: "Spare laptop" });
    await waitFor(() => expect(screen.queryByRole("region", { name: /Accept risk/ })).toBeNull());
  });

  it("shows a client's history without turning an unmeasured day into a zero", async () => {
    const day = (d: string, over = {}) => ({ day: d, ...counts, ...over });
    go("/security?org=3", {
      "/api/v1/security/overview?organization_id=3": overview(),
      "/api/v1/security/findings?organization_id=3": [],
      "/api/v1/security/history?organization_id=3&days=90": [day("2026-12-01", { silent: 4, alerts: null, coverage: 90 }), day("2026-12-02", { silent: 2 })],
    });
    const table = await screen.findByRole("table", { name: "Security history" });
    expect(within(table).getByRole("columnheader", { name: "Tue 1 Dec 2026" })).toBeInTheDocument();
    expect(within(table).getByRole("img", { name: "Share of checks measured (%): 90 on Tue 1 Dec 2026, 74 on Wed 2 Dec 2026" })).toBeInTheDocument();
    expect(within(table).getByText("Not measured")).toBeInTheDocument();
    expect(within(table).getByRole("img", { name: "Not checking in: 4 on Tue 1 Dec 2026, 2 on Wed 2 Dec 2026" })).toBeInTheDocument();
    expect(within(table).queryByRole("img", { name: /Open alerts/ })).toBeNull();
  });

  it("does not show accepting a risk as a drop in the history", async () => {
    const day = (d: string, over = {}) => ({ day: d, ...counts, ...over });
    go("/security?org=3", {
      "/api/v1/security/overview?organization_id=3": overview(),
      "/api/v1/security/findings?organization_id=3": [],
      "/api/v1/security/history?organization_id=3&days=90": [day("2026-12-01", { silent: 3 }), day("2026-12-02", { silent: 1, accepted: { silent: 2 } })],
    });
    const table = await screen.findByRole("table", { name: "Security history" });
    expect(within(table).getByText("+ 2 accepted")).toBeInTheDocument();
    expect(within(table).getByRole("img", { name: "Not checking in: 3 on Tue 1 Dec 2026, 3 on Wed 2 Dec 2026" })).toBeInTheDocument();
  });

  it("shows the score only with how much was measured", async () => {
    go("/security", { "/api/v1/security/overview": overview() });
    expect(await screen.findByText(/out of 100 with 74% of the checks measured/)).toBeInTheDocument();
    expect(screen.getByText("74% measured")).toBeInTheDocument();
    expect(screen.getByText("Unsupported Windows: weight 5")).toBeInTheDocument();
  });

  it("gives no score when too little was measured", async () => {
    go("/security", { "/api/v1/security/overview": overview({}, { score: null, coverage: 30 }) });
    expect(await screen.findByText(/No score yet: only 30% of the checks measured. It needs 50%/)).toBeInTheDocument();
    expect(screen.queryByText(/out of 100/)).toBeNull();
  });

  it("warns when the sync is out of date and lists what nothing checks", async () => {
    go("/security", { "/api/v1/security/overview": overview({ rmm_stale: true }) });
    expect(await screen.findByText(/sync is out of date/)).toBeInTheDocument();
    expect(screen.getByText(/weaknesses in programs that no rule covers/)).toBeInTheDocument();
  });

  it("lists a device setting's problems, and the devices not measured with the reason", async () => {
    const pc2 = { organization_id: 3, organization_name: "Acme", asset_id: 9, asset_name: "PC-2", rmm_device_id: null, reason: "The agent has not sent this yet" };
    go("/security", {
      "/api/v1/security/overview": overview(),
      "/api/v1/security/findings?check=encryption": [finding({ check: "encryption", severity: null, ticket_id: null, since: null, message: "BitLocker protection is suspended" })],
      "/api/v1/security/unmeasured?check=encryption": [pc2],
    });
    fireEvent.click(await screen.findByRole("button", { name: "2 with drive not protected by BitLocker" }));
    expect(await screen.findByText("BitLocker protection is suspended")).toBeInTheDocument();
    const table = await screen.findByRole("table", { name: "Devices not measured" });
    expect(within(table).getByText("PC-2")).toBeInTheDocument();
    expect(within(table).getByText("The agent has not sent this yet")).toBeInTheDocument();
  });

  it("shows a setting no device has sent as not measured, never as zero", async () => {
    go("/security", { "/api/v1/security/overview": overview({}, { tpm: null, settings_unknown: { tpm: 2 } }) });
    const row = within(await screen.findByRole("table", { name: "Device settings" })).getByText("TPM missing").closest("tr")!;
    expect(within(row).getByText("Not measured")).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "2 not measured for TPM missing" })).toBeInTheDocument();
  });
});
