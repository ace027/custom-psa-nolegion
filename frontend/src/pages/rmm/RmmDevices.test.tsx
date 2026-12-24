import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import RmmDevices from "./RmmDevices";

const CTX = {
  clients: [
    { organization_id: 1, name: "Acme", rmm_client_id: "c1", sites: [{ site_id: 10, name: "HQ", rmm_site_id: "s1" }] },
    { organization_id: 2, name: "Beta", rmm_client_id: "c2", sites: [{ site_id: 20, name: "Depot", rmm_site_id: "s2" }] },
  ],
};
const dev = (id: string, over: object = {}) => ({
  id, client_id: "c1", site_id: "s1", hostname: `host-${id}`, os_family: "windows", os_version: "11", status: "active",
  offline_since: null, agent: null, updated_at: "2026-01-02T10:00:00Z", change_seq: 1, ...over,
});

class FakeSource {
  static CLOSED = 2;
  static last: FakeSource;
  readyState = 1;
  onmessage: ((e: { data: string }) => void) | null = null;
  constructor() { FakeSource.last = this; }
  close() {}
}

function setup(handler: (params: URLSearchParams) => unknown, ctxResponse: () => Response = () => new Response(JSON.stringify(CTX)), perms: string[] = ["rmm:view"]) {
  const urls: string[] = [];
  vi.stubGlobal("fetch", vi.fn((raw: string) => {
    urls.push(raw);
    if (raw === "/api/v1/auth/me") return Promise.resolve(new Response(JSON.stringify({ id: 1, permissions: perms })));
    if (raw === "/api/v1/rmm/context") return Promise.resolve(ctxResponse());
    const [, qs = ""] = raw.split("?");
    return Promise.resolve(new Response(JSON.stringify(handler(new URLSearchParams(qs)))));
  }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/rmm/devices"]}><RmmDevices /></MemoryRouter>
    </QueryClientProvider>,
  );
  return urls;
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("RmmDevices", () => {
  it("lists devices with client and site names, and Unlinked for unknown ids", async () => {
    setup(() => ({ items: [dev("a"), dev("b", { client_id: "zz", site_id: "zz" })], next_cursor: null }));
    const link = await screen.findByRole("link", { name: "host-a" });
    expect(link).toHaveAttribute("href", "/rmm/devices/a");
    const row = link.closest("tr")!;
    await waitFor(() => expect(within(row).getByText("Acme")).toBeTruthy());
    expect(within(row).getByText("HQ")).toBeTruthy();
    expect(within(screen.getByRole("link", { name: "host-b" }).closest("tr")!).getAllByText("Unlinked")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });

  it("sends client_id on a client change and resets the site", async () => {
    const urls = setup(() => ({ items: [dev("a")], next_cursor: null }));
    await screen.findByRole("link", { name: "host-a" });
    await screen.findByRole("option", { name: "Acme" });
    fireEvent.change(screen.getByLabelText("Client"), { target: { value: "c1" } });
    await screen.findByRole("option", { name: "HQ" });
    fireEvent.change(screen.getByLabelText("Site"), { target: { value: "s1" } });
    await waitFor(() => expect(urls.some((u) => u.includes("client_id=c1") && u.includes("site_id=s1"))).toBe(true));
    fireEvent.change(screen.getByLabelText("Client"), { target: { value: "c2" } });
    await waitFor(() => expect(urls.some((u) => u.includes("client_id=c2") && !u.includes("site_id"))).toBe(true));
    expect(screen.getByLabelText("Site")).toHaveValue("");
  });

  it("Offline shows only devices with offline_since", async () => {
    setup(() => ({ items: [dev("a"), dev("b", { offline_since: "2026-01-01T00:00:00Z" })], next_cursor: null }));
    await screen.findByRole("link", { name: "host-a" });
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "offline" } });
    await waitFor(() => expect(screen.queryByRole("link", { name: "host-a" })).toBeNull());
    expect(screen.getByRole("link", { name: "host-b" })).toBeTruthy();
  });

  it("shows Revoked, Suspect clone and Rejected chips; revoked wins over offline", async () => {
    const agent = (status: string) => ({ id: "ag", version: "1", status, last_seen: null });
    setup(() => ({ items: [
      dev("a", { agent: agent("revoked"), offline_since: "2026-01-01T00:00:00Z" }),
      dev("b", { agent: agent("suspect_clone") }),
      dev("c", { status: "rejected" }),
    ], next_cursor: null }));
    await screen.findByRole("link", { name: "host-a" });
    expect(screen.getByText("Revoked")).toBeTruthy();
    expect(screen.getByText("Suspect clone")).toBeTruthy();
    expect(screen.getByText("Rejected", { selector: "span" })).toBeTruthy();
    expect(screen.queryByText("Offline", { selector: "span" })).toBeNull();
  });

  it("Load more appends the next page and hides itself at the end", async () => {
    setup((p) => (p.get("cursor") ? { items: [dev("b")], next_cursor: null } : { items: [dev("a")], next_cursor: "n1" }));
    await screen.findByRole("link", { name: "host-a" });
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    await screen.findByRole("link", { name: "host-b" });
    expect(screen.getByRole("link", { name: "host-a" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });

  it("shows the empty state with an Integrations hint", async () => {
    setup(() => ({ items: [], next_cursor: null }));
    expect(await screen.findByRole("link", { name: /Integrations/ })).toHaveAttribute("href", "/admin/integrations");
  });

  it("shows the connect link with return_to when consent is required", async () => {
    vi.stubGlobal("fetch", vi.fn((raw: string) =>
      Promise.resolve(raw === "/api/v1/auth/me" ? new Response(JSON.stringify({ id: 1, permissions: ["rmm:view"] })) : raw === "/api/v1/rmm/context" ? new Response(JSON.stringify(CTX))
        : new Response(JSON.stringify({ detail: { code: "rmm_consent_required", connect_url: "/api/v1/auth/rmm/connect" } }), { status: 409 }))));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/rmm/devices"]}><RmmDevices /></MemoryRouter>
      </QueryClientProvider>,
    );
    const a = await screen.findByRole("link", { name: "Connect your account to the RMM" });
    expect(a).toHaveAttribute("href", "/api/v1/auth/rmm/connect?return_to=%2Frmm%2Fdevices");
  });

  const ACT = ["rmm:view", "rmm:act"];

  it("hides the selection controls without rmm:act", async () => {
    setup(() => ({ items: [dev("a")], next_cursor: null }));
    await screen.findByRole("link", { name: "host-a" });
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Run on selected" })).toBeNull();
  });

  it("selects rows, selects the page, and opens the bulk dialog with the client and device ids", async () => {
    setup(() => ({ items: [dev("a"), dev("b")], next_cursor: null }), undefined, ACT);
    const runBtn = await screen.findByRole("button", { name: "Run on selected" });
    expect(runBtn).toBeDisabled();
    fireEvent.click(await screen.findByLabelText("Select host-a"));
    expect(runBtn).not.toBeDisabled();
    fireEvent.click(screen.getByLabelText("Select all on this page"));
    expect(screen.getByLabelText("Select host-b")).toBeChecked();
    expect(screen.getByText(/^2 selected/)).toBeTruthy();
    fireEvent.click(runBtn);
    expect(await screen.findByRole("dialog", { name: "Run action on 2 devices" })).toBeTruthy();
  });

  it("disables a device of a second client once one is selected", async () => {
    setup(() => ({ items: [dev("a"), dev("b", { client_id: "c2" })], next_cursor: null }), undefined, ACT);
    fireEvent.click(await screen.findByLabelText("Select host-a"));
    expect(screen.getByLabelText("Select host-b")).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Select all on this page"));
    expect(screen.getByLabelText("Select host-b")).not.toBeChecked();
  });

  it("refuses a 51st selection", async () => {
    const items = Array.from({ length: 52 }, (_, i) => dev(`d${i}`));
    setup(() => ({ items, next_cursor: null }), undefined, ACT);
    fireEvent.click(await screen.findByLabelText("Select all on this page"));
    expect(screen.getByText(/^50 selected/)).toBeTruthy();
    expect(screen.getByLabelText("Select host-d50")).toBeDisabled();
    expect(screen.getByLabelText("Select host-d51")).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Select host-d0"));
    expect(screen.getByLabelText("Select host-d50")).not.toBeDisabled();
  });

  it("updates the status from a stream event and keeps the row selected", async () => {
    vi.stubGlobal("EventSource", FakeSource);
    let offline: string | null = null;
    setup(() => ({ items: [dev("a", { offline_since: offline })], next_cursor: null }), undefined, ACT);
    fireEvent.click(await screen.findByLabelText("Select host-a"));
    offline = "2026-01-03T00:00:00Z";
    FakeSource.last.onmessage!({ data: JSON.stringify({ type: "device.offline", kind: "device", id: "a" }) });
    expect(await screen.findByText("Offline", { selector: "span" }, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByLabelText("Select host-a")).toBeChecked();
  });

  it("labels merged and removed devices and leaves them out of the selection", async () => {
    const urls = setup((p) => ({ items: p.get("status") === "archived"
      ? [dev("b", { status: "archived", offline_since: "2026-01-01T00:00:00Z" })]
      : [dev("m", { status: "merged" }), dev("a", { client_id: "c2" })], next_cursor: null }), undefined, ACT);
    await screen.findByRole("link", { name: "host-m" });
    expect(screen.getByText("Merged")).toBeTruthy();
    await screen.findByLabelText("Select host-a"); // the merged row does not decide the page's client
    expect(screen.queryByLabelText("Select host-m")).toBeNull();
    fireEvent.click(screen.getByLabelText("Select all on this page"));
    expect(screen.getByText(/^1 selected/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "archived" } });
    await screen.findByRole("link", { name: "host-b" });
    expect(urls.some((u) => u.includes("status=archived"))).toBe(true);
    expect(screen.getByText("Removed", { selector: "span" })).toBeTruthy();
    expect(screen.queryByText("Offline", { selector: "span" })).toBeNull();
    expect(screen.queryByLabelText("Select host-b")).toBeNull();
    expect(screen.getByLabelText("Select all on this page")).toBeDisabled();
  });
});
