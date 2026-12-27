import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "./components/Toast";
import OrganizationDetail from "./pages/OrganizationDetail";
import Organizations from "./pages/Organizations";

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
const meBody = (permissions: string[]) => ({ id: 1, email: "a@x.com", display_name: "A", role: "tech", permissions, notify_assigned: true, notify_sla: true, notify_reply: true });
const org = (over = {}) => ({ id: 12, uuid: "u", rmm_client_id: null, name: "Acme", status: "active", billing_address: null, notes: null, assets_published: false, entra_tenant_id: null, archived_at: null, ...over });
const contact = { id: 1, uuid: "c", organization_id: 12, site_id: null, name: "Dana", email: "dana@acme.com", phone: "555-0100", title: "Owner", is_primary: true, is_billing_contact: false, portal_access: false, portal_org_tickets: false, portal_assets: false, archived_at: null };
const site = { id: 5, uuid: "s", organization_id: 12, name: "Main Office", address_line1: null, city: null, state: null, postal_code: null, archived_at: null };

function mount(ui: React.ReactNode, path: string, routePath: string, handlers: Record<string, () => Response>, calls: string[] = []) {
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    const key = init?.method && init.method !== "GET" ? `${init.method} ${url}` : url;
    calls.push(`${key} ${init?.body ?? ""}`);
    return Promise.resolve(handlers[key]?.() ?? new Response("[]", { status: 200 }));
  }));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path={routePath} element={ui} />
            <Route path="/organizations/:id" element={<p>Client page</p>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("clients list", () => {
  const list = (items: unknown[]) => ({ items, total: items.length, limit: 200, offset: 0 });
  const handlers = (items: unknown[]) => ({
    "/api/v1/auth/me": json(meBody(["org:read", "org:write"])),
    "/api/v1/organizations?limit=200&include_archived=false&q=": json(list(items)),
  });

  it("shows name link, status badge, primary contact and site count", async () => {
    mount(<Organizations />, "/organizations", "/organizations", handlers([org({ status: "prospect", primary_contact_name: "Dana", site_count: 2 })]));
    expect(await screen.findByRole("link", { name: "Acme" })).toHaveAttribute("href", "/organizations/12");
    expect(within(screen.getByRole("table")).getByText("Prospect")).toBeInTheDocument();
    expect(await screen.findByText("Dana")).toBeInTheDocument();
    expect(await screen.findByText("2")).toBeInTheDocument();
  });

  it("shows an empty state and keeps search in the URL-backed filter", async () => {
    const calls: string[] = [];
    mount(<Organizations />, "/organizations?q=zzz", "/organizations", { ...handlers([]), "/api/v1/organizations?limit=200&include_archived=false&q=zzz": json(list([])) }, calls);
    expect(await screen.findByText("No clients.")).toBeInTheDocument();
    expect(screen.getByLabelText("Search")).toHaveValue("zzz");
  });

  it("creates a client from the header panel, then opens its page with a toast", async () => {
    const calls: string[] = [];
    mount(<Organizations />, "/organizations", "/organizations", { ...handlers([]), "POST /api/v1/organizations": json(org({ name: "Newco" })) }, calls);
    fireEvent.click(await screen.findByRole("button", { name: "New client" }));
    fireEvent.change(screen.getByLabelText("Client name"), { target: { value: "Newco" } });
    fireEvent.click(screen.getByRole("button", { name: "Create client" }));
    expect(await screen.findByText("Client page")).toBeInTheDocument();
    expect(screen.getByText("Client created")).toBeInTheDocument();
    expect(calls.some((c) => c.startsWith("POST /api/v1/organizations ") && c.includes('"name":"Newco"') && c.includes('"status":"active"'))).toBe(true);
  });
});

describe("client page", () => {
  const detail = (perms: string[], path = "/organizations/12", o = org(), calls: string[] = [], extra: Record<string, () => Response> = {}) =>
    mount(<OrganizationDetail />, path, "/organizations/:id", {
      "/api/v1/auth/me": json(meBody(perms)),
      "/api/v1/organizations/12": json(o),
      "/api/v1/organizations/12/sites?include_archived=true": json([site]),
      "/api/v1/organizations/12/contacts?include_archived=true": json([contact]),
      "/api/v1/organizations/12/business-hours": json(null),
      "/api/v1/settings": json({ timezone: "UTC", business_days: [0, 1, 2, 3, 4], business_start_minute: 480, business_end_minute: 1020 }),
      "PATCH /api/v1/organizations/12": json(o),
      "POST /api/v1/organizations/12/archive": json(o),
      ...extra,
    }, calls);
  const tabNames = () => within(screen.getByRole("navigation", { name: "Page sections" })).getAllByRole("button").map((b) => b.textContent);

  it("shows the header with status and primary contact, and trims tabs by permission", async () => {
    detail(["org:read", "org:write", "ticket:write"]);
    expect(await screen.findByRole("heading", { name: /Acme/ })).toHaveTextContent("Active");
    expect(await screen.findByText(/Dana, Owner · 555-0100 · Main Office/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "← Clients" })).toHaveAttribute("href", "/organizations");
    expect(screen.getByRole("button", { name: "New ticket" })).toBeInTheDocument();
    expect(tabNames()).toEqual(["Overview", "Devices", "Settings"]);
  });

  it("offers Billing and Sales with invoice:read and crm:read", async () => {
    detail(["org:read", "invoice:read", "crm:read"]);
    await screen.findByRole("heading", { name: /Acme/ });
    expect(tabNames()).toEqual(["Overview", "Devices", "Billing", "Sales", "Settings"]);
  });

  it("shows the Hudu articles card on Overview with ticket:read only", async () => {
    const hudu = { "/api/v1/organizations/12/hudu-articles": json({ configured: true, hudu_url: "https://hudu.example.com/c/12", articles: [], error: null }) };
    detail(["org:read", "ticket:read"], "/organizations/12", org(), [], hudu);
    expect(await screen.findByText("Hudu articles")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Open in Hudu ↗" })).toHaveAttribute("href", "https://hudu.example.com/c/12");
  });

  it("hides the Hudu articles card without ticket:read", async () => {
    const calls: string[] = [];
    detail(["org:read"], "/organizations/12", org(), calls);
    await screen.findByText("Contacts");
    expect(screen.queryByText("Hudu articles")).toBeNull();
    expect(calls.some((c) => c.includes("hudu-articles"))).toBe(false);
  });

  it("falls back to Overview for a tab the user may not open", async () => {
    detail(["org:read"], "/organizations/12?tab=billing");
    expect(await screen.findByText("Contacts")).toBeInTheDocument();
    expect(screen.queryByText("Account:")).toBeNull();
  });

  it("hides Archive without org:archive, so a tech can still edit", async () => {
    detail(["org:read", "org:write"], "/organizations/12?tab=settings");
    await screen.findByLabelText("Name");
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Archive client" })).toBeNull();
  });

  it("gates Archive behind a confirmation with org:archive", async () => {
    const calls: string[] = [];
    detail(["org:read", "org:write", "org:archive"], "/organizations/12?tab=settings", org(), calls);
    fireEvent.click(await screen.findByRole("button", { name: "Archive client" }));
    expect(calls.some((c) => c.startsWith("POST") && c.includes("/archive"))).toBe(false);
    const confirm = screen.getByRole("group", { name: "Confirm" });
    expect(confirm).toHaveTextContent("Archive Acme? It disappears from lists and pickers.");
    fireEvent.click(within(confirm).getByRole("button", { name: "Archive" }));
    await waitFor(() => expect(calls.some((c) => c.startsWith("POST /api/v1/organizations/12/archive"))).toBe(true));
  });

  it("shows SaveStatus and an Undo toast after a detail edit", async () => {
    const calls: string[] = [];
    detail(["org:read", "org:write"], "/organizations/12?tab=settings", org(), calls);
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Acme Inc" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getAllByRole("status").some((s) => s.textContent === "Saved")).toBe(true));
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
    expect(calls.some((c) => c.startsWith("PATCH /api/v1/organizations/12") && c.includes('"name":"Acme Inc"'))).toBe(true);
  });

  it("puts every contact action in one menu", async () => {
    detail(["org:read", "org:write"]);
    const menu = await screen.findByLabelText("Actions for Dana");
    expect(menu).toBeInTheDocument();
    expect(within(screen.getAllByRole("list")[0]).getByText("Primary")).toBeInTheDocument();
  });
});
