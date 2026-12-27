import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isoDateIn } from "../../format";
import RmmPatching, { type PatchingTab } from "./RmmPatching";

const CTX = { clients: [{ organization_id: 1, name: "Acme", rmm_client_id: "c1", sites: [{ site_id: 10, name: "HQ", rmm_site_id: "s1" }, { site_id: 11, name: "Depot", rmm_site_id: "s2" }] }] };
const update = (key: string, over: object = {}) => ({
  source: "windows", key, title: `Update ${key}`, kb: ["5030211"], classification: "security", severity: "critical", available_version: null,
  released_at: "2026-12-01T00:00:00Z", first_seen_at: "2026-12-02T00:00:00Z", device_count: 3, decision: null, defer_until: null, note: null, decided_by: null, approved_count: 0, ...over,
});
const status = (hostname: string, over: object = {}) => ({
  device_id: hostname, client_id: "c1", site_id: "s1", hostname, windows_scanned_at: "2026-12-26T10:00:00Z", winget_scanned_at: "2026-12-26T10:00:00Z",
  scan_failed: false, restart_required: false, missing: 0, missing_security: 0, missing_critical: 0, missing_apps: 0, oldest_security_released_at: null, pending: 0, ...over,
});
const POLICY = {
  site_id: null, enabled: true, days: [6, 2], start_time: "22:00", duration_minutes: 120, timezone: "UTC", restart: "never", auto_classifications: ["security"], auto_after_days: 7, auto_apps: [],
  updated_by: "oid-1", updated_at: "2026-12-20T10:00:00Z", window_starts_at: "2026-12-29T22:00:00Z", window_ends_at: "2026-12-30T00:00:00Z",
};

function setup(tab: PatchingTab, { query = "?client=c1", role = ["rmm:view", "rmm:act", "rmm:admin"], updates = [update("a"), update("b", { decision: "declined", note: "Breaks printing" })], devices = [] as object[], policies = [] as object[], ready = {} as object, runs = [] as object[], detail = null as object | null, putStatus = 200 } = {}) {
  const sent: { key: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn((raw: string, init?: RequestInit) => {
    const path = raw.replace("/api/v1", "").replace("/rmm/proxy/", "");
    const method = init?.method ?? "GET";
    if (method !== "GET") {
      sent.push({ key: `${method} ${path}`, body: init?.body ? JSON.parse(init.body as string) : null });
      return Promise.resolve(new Response(putStatus === 200 ? "{}" : JSON.stringify({ error: "unknown update" }), { status: putStatus }));
    }
    const out = path === "/auth/me" ? { id: 1, permissions: role } : path === "/rmm/context" ? CTX : path === "/rmm/technicians" ? [{ id: "oid-1", name: "Pat Admin" }]
      : path.startsWith("patch-status") ? { items: devices, next_cursor: null } : path.startsWith("clients/c1/updates") ? updates : path === "clients/c1/patch-policies" ? { items: policies, ...ready }
      : path.startsWith("clients/c1/patch-runs") ? { items: runs, next_cursor: null } : path === "patch-runs/r1" ? detail : null;
    return Promise.resolve(new Response(JSON.stringify(out ?? { error: "x" }), { status: out ? 200 : 404 }));
  }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[`/rmm/patching${query}`]}><RmmPatching tab={tab} /></MemoryRouter>
    </QueryClientProvider>,
  );
  return sent;
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const cells = async (host: string) => within((await screen.findByRole("link", { name: host })).closest("tr")!).getAllByRole("cell").map((c) => c.textContent);

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("RmmPatching devices", () => {
  it("never calls a device up to date that was not scanned", async () => {
    setup("devices", { query: "", devices: [status("ok"), status("new", { windows_scanned_at: null, winget_scanned_at: null }), status("half", { winget_scanned_at: null }), status("bad", { missing: 4, missing_security: 2 })] });
    expect((await cells("ok"))[2]).toBe("Up to date");
    expect((await cells("new")).slice(2, 8)).toEqual(["Not scanned", "—", "—", "—", "—", "—"]);
    expect((await cells("half"))[2]).toBe("Partly scanned");
    expect((await cells("bad")).slice(2, 4)).toEqual(["Updates missing", "2"]);
    await screen.findByText(/Installing isn't available yet/);
  });
});

describe("RmmPatching approvals", () => {
  it("asks for a client first", async () => {
    setup("updates", { query: "" });
    await screen.findByText("Choose a client to see and approve its updates.");
  });

  it("approves the picked updates", async () => {
    const sent = setup("updates");
    fireEvent.click(await screen.findByLabelText("Pick Update a"));
    press("Approve");
    await screen.findByText("Approved 1 update for Acme.");
    expect(sent).toEqual([{ key: "PUT clients/c1/update-decisions", body: { updates: [{ source: "windows", key: "a" }], decision: "approved" } }]);
  });

  it("decides only on updates that the filters show", async () => {
    const sent = setup("updates");
    fireEvent.click(await screen.findByLabelText("Pick all 2 shown"));
    fireEvent.change(screen.getByLabelText("Decision"), { target: { value: "declined" } });
    screen.getByText("1 update picked");
    press("Take back decision");
    await waitFor(() => expect(sent[0].body).toEqual({ updates: [{ source: "windows", key: "b" }], decision: "none" }));
  });

  it("defers with a date and a note", async () => {
    const sent = setup("updates");
    fireEvent.click(await screen.findByLabelText("Pick Update a"));
    press("Defer…");
    expect(screen.getByRole("button", { name: "Defer 1 update" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/^Defer until/), { target: { value: "2999-01-31" } });
    expect(screen.getByRole("button", { name: "Defer 1 update" })).toBeDisabled(); // over a year away
    const day = isoDateIn(undefined, new Date(Date.now() + 30 * 86_400_000));
    fireEvent.change(screen.getByLabelText(/^Defer until/), { target: { value: day } });
    fireEvent.change(screen.getByLabelText(/^Note/), { target: { value: " Wait for the fix " } });
    press("Defer 1 update");
    await waitFor(() => expect(sent[0].body).toEqual({ updates: [{ source: "windows", key: "a" }], decision: "deferred", defer_until: new Date(`${day}T00:00`).toISOString(), note: "Wait for the fix" }));
  });

  it("shows a deferral that has run out as not decided", async () => {
    setup("updates", { updates: [update("a", { decision: "deferred", defer_until: "2026-01-01T00:00:00Z", note: "Old note", approved_count: 2 })] });
    const row = within((await screen.findByLabelText("Pick Update a")).closest("tr")!);
    row.getByText("Not decided");
    row.getByText(/approved on 2 by schedule/);
    expect(row.queryByText(/Old note/)).toBeNull();
  });

  it("keeps the pick and shows why when the RMM refuses", async () => {
    setup("updates", { putStatus: 422 });
    fireEvent.click(await screen.findByLabelText("Pick Update a"));
    press("Approve");
    await screen.findByText("unknown update");
    screen.getByText("1 update picked");
  });

  it("refuses more than 200 at once", async () => {
    setup("updates", { updates: Array.from({ length: 201 }, (_, i) => update(`u${i}`)) });
    fireEvent.click(await screen.findByLabelText("Pick all 201 shown"));
    expect(screen.getByRole("button", { name: "Approve" })).toBeDisabled();
  });

  it("only lists updates for someone who cannot act, or from an RMM without approvals", async () => {
    setup("updates", { role: ["rmm:view"] });
    await screen.findByText("Update a");
    screen.getByText("Not decided", { selector: "td *" });
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    cleanup();
    setup("updates", { updates: [update("a", { decision: undefined })] });
    await screen.findByText("Update a");
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByLabelText("Decision")).toBeNull();
  });
});

describe("RmmPatching schedules", () => {
  it("adds a schedule that is off until switched on", async () => {
    const sent = setup("schedules");
    fireEvent.click(await screen.findByRole("button", { name: "Add a schedule for all of Acme" }));
    press("Save schedule");
    screen.getByText("Choose at least one day.");
    expect(sent).toEqual([]);
    fireEvent.click(screen.getByLabelText("Sunday"));
    fireEvent.click(screen.getByLabelText("Monday"));
    fireEvent.change(screen.getByLabelText(/^Apps to keep/), { target: { value: "Google.Chrome\n\n Google.Chrome" } });
    press("Save schedule");
    await screen.findByRole("button", { name: "Add a schedule for all of Acme" });
    expect(sent[0]).toMatchObject({ key: "PUT clients/c1/patch-policies", body: { site_id: null, enabled: false, days: [1, 7], restart: "never", auto_classifications: [], auto_apps: ["Google.Chrome"] } });
  });

  it("starts a site's schedule from the client's, without the fields the RMM adds", async () => {
    const sent = setup("schedules", { policies: [POLICY] });
    await screen.findByText(/^Tue and Sat at 22:00 for 2h/);
    await screen.findByText(/by Pat Admin/);
    fireEvent.change(screen.getByLabelText("A site with its own schedule"), { target: { value: "s2" } });
    press("Add site schedule");
    press("Save schedule");
    const { updated_by: _a, updated_at: _b, window_starts_at: _c, window_ends_at: _d, ...input } = POLICY;
    await waitFor(() => expect(sent[0]?.body).toEqual({ ...input, site_id: "s2" }));
  });

  it("says that a schedule that is off approves nothing on its own", async () => {
    setup("schedules", { policies: [{ ...POLICY, enabled: false }] });
    await screen.findByText(/While this is off, nothing is approved on its own/);
    expect(screen.queryByText(/^Next:/)).toBeNull();
  });

  const READY = { install_ready: true, install_blocked: null };
  const NEW = { ...POLICY, winget_enabled: true, needs_confirmation: true, install_confirmed_at: null, install_confirmed_by: null };

  it("starts installing only after a confirmation, on the schedule as it is", async () => {
    const sent = setup("schedules", { policies: [NEW], ready: READY });
    fireEvent.click(await screen.findByRole("button", { name: "Start installing on this schedule" }));
    screen.getByText(/^Are you sure\? Approved updates will be installed on Acme's devices/);
    expect(screen.queryByText(/Installing isn't available/)).toBeNull();
    expect(sent).toEqual([]);
    press("Start installing");
    await waitFor(() => expect(sent).toHaveLength(1));
    const { updated_by: _a, updated_at: _b, window_starts_at: _c, window_ends_at: _d, ...input } = POLICY;
    expect(sent[0]).toEqual({ key: "PUT clients/c1/patch-policies", body: { ...input, winget_enabled: true, confirm_install: true } });
  });

  it("does not start a schedule that someone changed in the meantime", async () => {
    const policies = [NEW];
    const sent = setup("schedules", { policies, ready: READY });
    fireEvent.click(await screen.findByRole("button", { name: "Start installing on this schedule" }));
    policies[0] = { ...NEW, restart: "if_needed", updated_at: "2026-12-21T10:00:00Z" };
    press("Start installing");
    await screen.findByText(/Someone changed this schedule/);
    await screen.findByText(/Devices restart if an update needs it/);
    expect(sent).toEqual([]);
  });

  it("shows why the RMM refuses to start", async () => {
    setup("schedules", { policies: [NEW], ready: READY, putStatus: 422 });
    fireEvent.click(await screen.findByRole("button", { name: "Start installing on this schedule" }));
    press("Start installing");
    await screen.findByText("unknown update");
  });

  it("offers no start to technicians, for a confirmed schedule or while the RMM cannot install", async () => {
    const start = () => screen.queryByRole("button", { name: "Start installing on this schedule" });
    setup("schedules", { policies: [NEW], ready: READY, role: ["rmm:view", "rmm:act"] });
    await screen.findByText(/until an admin starts it/);
    expect(start()).toBeNull();
    cleanup();
    setup("schedules", { policies: [{ ...NEW, needs_confirmation: false, install_confirmed_at: "2026-12-21T10:00:00Z", install_confirmed_by: "oid-1" }], ready: READY });
    await screen.findByText(/^Installing since .* started by Pat Admin/);
    expect(start()).toBeNull();
    cleanup();
    setup("schedules", { policies: [NEW], ready: { install_ready: false, install_blocked: "the signed action patching.install is missing" } });
    await screen.findByText(/The RMM says: the signed action patching.install is missing\./);
    await screen.findByText(/Once installing is available, an admin has to start it/);
    expect(start()).toBeNull();
  });

  it("keeps the app switch on a save and never confirms with it", async () => {
    const sent = setup("schedules", { policies: [NEW], ready: READY });
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText(/^App updates \(unproven\)/)).toHaveValue("true");
    press("Save schedule");
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].body).toMatchObject({ winget_enabled: true });
    expect(sent[0].body).not.toHaveProperty("confirm_install");
  });

  it("starts with app updates off, and leaves the switch out for an RMM without it", async () => {
    const save = async (ready: object) => {
      const sent = setup("schedules", { ready });
      fireEvent.click(await screen.findByRole("button", { name: "Add a schedule for all of Acme" }));
      fireEvent.click(screen.getByLabelText("Sunday"));
      press("Save schedule");
      await waitFor(() => expect(sent).toHaveLength(1));
      cleanup();
      return sent[0].body;
    };
    expect(await save(READY)).toMatchObject({ winget_enabled: false });
    expect(await save({})).not.toHaveProperty("winget_enabled");
  });

  it("removes a site's schedule after a confirmation", async () => {
    const sent = setup("schedules", { policies: [{ ...POLICY, site_id: "s1" }, POLICY] });
    const site = within(await screen.findByRole("region", { name: "Schedule for HQ" }));
    fireEvent.click(site.getByRole("button", { name: "Remove" }));
    site.getByText(/The site then follows the client's schedule/);
    expect(sent).toEqual([]);
    fireEvent.click(site.getByRole("button", { name: "Remove schedule" }));
    await waitFor(() => expect(sent[0]?.key).toBe("DELETE clients/c1/patch-policies?site_id=s1"));
  });

  it("shows technicians the schedule without the means to change it", async () => {
    setup("schedules", { policies: [POLICY], role: ["rmm:view", "rmm:act"] });
    await screen.findByText(/^Tue and Sat/);
    for (const name of ["Edit", "Remove", "Add site schedule"]) expect(screen.queryByRole("button", { name })).toBeNull();
  });
});

describe("RmmPatching history", () => {
  const RUN = {
    id: "r1", client_id: "c1", device_id: "d1", hostname: "PC-1", cmd_id: "x", status: "partial", window_starts_at: "2026-12-26T22:00:00Z", window_ends_at: "2026-12-27T00:00:00Z",
    restart_allowed: false, restart: "pending", error: null, created_at: "2026-12-26T22:00:10Z", finished_at: "2026-12-26T22:40:00Z", update_count: 3, installed_count: 1, failed_count: 1,
  };

  it("lists installations and shows what became of each update", async () => {
    const line = (key: string, outcome: string | null, error: string | null = null) => ({ source: "windows", key, title: `Update ${key}`, outcome, error });
    setup("history", { runs: [RUN], detail: { run: RUN, updates: [line("a", "installed"), line("b", "failed", "0x80240022"), line("c", null)] } });
    expect((await cells("PC-1")).slice(1, 5)).toEqual(["Partly installed", "1 of 3", "1", "Still needed"]);
    press(/^Show updates on PC-1/);
    await screen.findByText("0x80240022");
    screen.getByText("Not reported");
    press("Close");
    expect(screen.queryByText("0x80240022")).toBeNull();
  });

  it("says so when nothing was installed", async () => {
    setup("history");
    await screen.findByText("Nothing has been installed at Acme yet.");
  });
});
