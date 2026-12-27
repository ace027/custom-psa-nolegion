import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { isAssignable } from "./api";
import { NAV_ITEMS, SETTINGS_PAGES, allRoutes, canOpen } from "./nav/navConfig";

// Role permissions as in backend/app/permissions.py MATRIX (phase 16 split).
const READ = ["org:read", "user:read", "ticket:read", "billing:read", "quote:read", "schedule:read", "crm:read"];
const RMM = ["rmm:view", "rmm:act"];
const TECH = [...READ, "org:write", "ticket:write", "time:write", "charge:write", "quote:write", "schedule:write", "project:write", "crm:write", ...RMM];
const PERMS: Record<string, string[]> = {
  read_only: READ,
  tech: TECH,
  manager: [...TECH, "timesheet:approve", "timeoff:approve", "report:read", "audit:read", "invoice:read", "service:configure"],
  billing: [...READ, "invoice:read", "procurement:read", "billing:write", "billing:finalize", "charge:write", "payment:write", "report:read", "procurement:write"],
  admin: [
    ...TECH, "invoice:read", "procurement:read", "procurement:write", "service:configure", "user:manage", "audit:read", "timesheet:approve", "config:manage",
    "portal:manage", "quote:manage", "integration:manage", "timeoff:approve", "apikey:manage", "automation:manage", "billing:write", "billing:finalize",
    "payment:write", "report:read", "rmm:admin",
  ],
};

const COMMON = ["Dashboard", "Tickets", "Projects", "Dispatch", "On-call", "Clients", "Security", "Pipeline", "Leads", "Forecast", "Renewals", "Quotes", "Rate card", "Search"];
const FINANCE_INVOICES = ["Monthly runs", "Invoices", "Receivables", "Client emails", "Payments", "Credit memos", "Late fees", "Agreements", "Products", "Rates", "Billing reports"];
const PROCUREMENT = ["Procurement"];
const RMM_PAGES = ["Devices", "Updates", "Enrollment"];
// rmm:admin adds Webhooks and Action catalog; the admin list comes from NAV_ITEMS, so tech and manager (rmm:act only) must not list them.
const REPORTS = ["SLA report", "Utilisation report", "Aging report", "Profitability report", "Satisfaction report", "Quote report", "Report schedules", "Warranty"];
const EXPECTED: Record<string, string[]> = {
  read_only: COMMON,
  tech: [...COMMON, "My timesheet", "My expenses", ...RMM_PAGES],
  manager: [...COMMON, "My timesheet", "My expenses", ...FINANCE_INVOICES, ...REPORTS, ...RMM_PAGES, "Settings", "Audit log"],
  billing: [...COMMON, ...FINANCE_INVOICES, ...PROCUREMENT, ...REPORTS],
  admin: NAV_ITEMS.filter((i) => i.id !== "setup").map((i) => i.label), // Setup needs onboarding_enabled
};

function Where() {
  const loc = useLocation();
  return <output data-testid="where">{loc.pathname}</output>;
}

function go(path: string, role: string, extra: Record<string, unknown> = {}, bookmarks: string[] | null = null) {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      const body =
        url === "/api/v1/auth/me"
          ? { id: 1, email: "u@example.com", display_name: "Una User", role, permissions: PERMS[role], ...extra }
          : url === "/api/v1/me/bookmarks"
            ? { items: bookmarks }
            : null;
      return Promise.resolve(body ? new Response(JSON.stringify(body)) : new Response("{}", { status: 404 }));
    }),
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <App />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

// Wait for the app shell, then let <Navigate> effects run before reading the location.
async function settled() {
  await screen.findByRole("navigation", { name: "Main" });
  await act(() => new Promise((r) => setTimeout(r, 0)));
}

async function openCollapsedAllPages() {
  fireEvent.click(await screen.findByRole("button", { name: "All pages" }));
  return screen.getByRole("region", { name: "All pages" });
}

// Sections start collapsed, so open them all before looking for pages.
async function openAllPages() {
  const panel = await openCollapsedAllPages();
  within(panel).getAllByRole("button", { expanded: false }).forEach((b) => fireEvent.click(b));
  return panel;
}

describe("All pages by role", () => {
  for (const role of Object.keys(EXPECTED)) {
    it(`shows ${role} exactly the pages the role can open`, async () => {
      go("/organizations", role);
      const panel = await openAllPages();
      const shown = within(panel)
        .getAllByRole("button", { name: /^Bookmark / })
        .map((b) => b.getAttribute("aria-label")!.replace(/^Bookmark /, ""));
      expect([...shown].sort()).toEqual([...EXPECTED[role]].sort());
      const me = { permissions: PERMS[role] } as Parameters<typeof canOpen>[0];
      for (const label of shown) {
        const item = NAV_ITEMS.find((i) => i.label === label)!;
        expect(canOpen(me, item)).toBe(true);
      }
      const finance = within(panel).queryByRole("heading", { name: "Finance" });
      if (role === "tech" || role === "read_only") expect(finance).toBeNull();
      else expect(finance).not.toBeNull();
    });
  }
});

describe("routes", () => {
  it("registers every nav route", async () => {
    for (const route of allRoutes()) {
      const { unmount } = go(route, "admin");
      await settled();
      expect(screen.getByTestId("where")).toHaveTextContent(new RegExp(`^${route}$`));
      unmount();
    }
  });

  it("gives Vendors its own URL for roles with procurement:read, and keeps others out", async () => {
    const { unmount } = go("/procurement/vendors", "billing");
    await settled();
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/procurement\/vendors$/);
    unmount();
    go("/procurement/vendors", "tech");
    await settled();
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/dashboard$/);
  });

  it.each([
    ["/settings", "/admin/settings"],
    ["/webhooks", "/admin/webhooks"],
    ["/integrations", "/admin/integrations"],
    ["/automation", "/admin/automation"],
    ["/api-keys", "/admin/api-keys"],
    ["/audit", "/admin/audit"],
    ["/users", "/admin/users"],
    ["/kb", "/tickets"],
    ["/kb/123", "/tickets"],
    ["/rmm/keys", "/profile"],
  ])("redirects %s to %s", async (from, to) => {
    go(from, "admin");
    await settled();
    expect(screen.getByTestId("where")).toHaveTextContent(new RegExp(`^${to}$`));
  });

  it.each([
    ...["tech", "read_only"].flatMap((role) =>
      ["/admin/users", "/users", "/procurement", "/reports/sla", "/admin/settings/mail", "/audit", "/api-keys", "/rmm/admin/webhooks", "/rmm/admin/catalog"].map((p) => [role, p, "/dashboard"]),
    ),
    ...["tech", "read_only"].flatMap((role) => ["/billing/invoices", "/billing/payments", "/billing"].map((p) => [role, p, "/billing/agreements"])),
    ["manager", "/admin/users", "/admin/settings"],
    ["manager", "/procurement", "/dashboard"],
    ["manager", "/admin/settings/mail", "/admin/settings"],
    ["manager", "/api-keys", "/admin/settings"], // /admin/api-keys, then the first Admin page they may open
  ])("sends %s from %s to %s", async (role, from, to) => {
    go(from, role);
    await settled();
    expect(screen.getByTestId("where")).toHaveTextContent(new RegExp(`^${to}$`));
  });

  it("offers a manager only the Tickets settings cards their permissions can write", async () => {
    go("/admin/settings/tickets", "manager");
    expect(await screen.findByRole("heading", { name: "Tickets" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Queues" })).toBeInTheDocument();
    expect(screen.queryByText("Canned responses")).toBeNull();
    expect(screen.queryByText("Ticket types and custom fields")).toBeNull();
  });

  it("lists managers as assignable staff", () => {
    const u = { is_active: true };
    expect(isAssignable({ ...u, role: "manager" })).toBe(true);
    expect(isAssignable({ ...u, role: "billing" })).toBe(false);
    expect(isAssignable({ is_active: false, role: "tech" })).toBe(false);
  });

  it("gives Admin pages a sub-nav of the admin pages the role can open", async () => {
    go("/admin/users", "admin");
    const sub = await screen.findByRole("navigation", { name: "Admin" });
    expect(within(sub).getAllByRole("link").map((a) => a.textContent)).toEqual([
      "Users", "Settings", ...SETTINGS_PAGES.map((p) => p.label), "Integrations", "Automation", "Webhooks", "API keys", "Audit log",
    ]);
  });

  it("indents the Settings pages under Settings in the side list", async () => {
    go("/admin/settings/tickets", "admin");
    const sub = await screen.findByRole("navigation", { name: "Admin" });
    const tickets = within(sub).getByRole("link", { name: "Tickets" });
    expect(tickets.closest("li")).toHaveClass("ml-4");
    expect(tickets).toHaveAttribute("aria-current", "page");
    expect(within(sub).getByRole("link", { name: "Settings" })).not.toHaveAttribute("aria-current");
  });

  it("keeps the query string when an old admin URL redirects", async () => {
    go("/webhooks?x=1", "admin");
    await settled();
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/admin\/webhooks$/);
  });

  it("lists Setup only for an admin on an install with onboarding on", async () => {
    const adminSideList = async (extra: Record<string, unknown>) => {
      const { unmount } = go("/admin/users", "admin", extra);
      const sub = await screen.findByRole("navigation", { name: "Admin" });
      const names = within(sub).getAllByRole("link").map((a) => a.textContent);
      unmount();
      return names;
    };
    expect(await adminSideList({ onboarding_enabled: false })).not.toContain("Setup");
    expect(await adminSideList({ onboarding_enabled: true })).toContain("Setup");
  });

  it("hides Setup from All pages when onboarding is off, and shows it when on", async () => {
    const { unmount } = go("/organizations", "admin", { onboarding_enabled: true });
    expect(within(await openAllPages()).getByRole("button", { name: "Bookmark Setup" })).toBeInTheDocument();
    unmount();
    go("/organizations", "admin", { onboarding_enabled: false });
    expect(within(await openAllPages()).queryByRole("button", { name: "Bookmark Setup" })).toBeNull();
  });

  it("drops bookmarks to the retired Inventory and Markup rules pages without an error", async () => {
    go("/organizations", "billing", {}, ["inventory", "markup-rules", "purchase-orders", "invoices"]);
    const rail = await screen.findByRole("navigation", { name: "Main" });
    expect(await within(rail).findByRole("link", { name: /Procurement/ })).toBeInTheDocument();
    expect(within(rail).queryByRole("link", { name: /Inventory|Markup/ })).toBeNull();
  });

  it("lists Warranty under Clients & sales, after Clients, and Procurement once under Finance", async () => {
    go("/organizations", "billing");
    const panel = await openAllPages();
    const section = (name: string) => within(panel).getByRole("heading", { name }).parentElement!;
    const clients = within(section("Clients & sales")).getAllByRole("link").map((a) => a.textContent);
    expect(clients.slice(0, 2)).toEqual(["Clients", "Warranty"]);
    expect(within(section("Reports")).queryByRole("link", { name: "Warranty" })).toBeNull();
    expect(within(section("Finance")).getAllByRole("link", { name: /Procurement|Orders|Inventory|Markup/ })).toHaveLength(1);
  });
});

describe("billing navigation", () => {
  it("names a billing page a tech can open in the header, though it is not listed for them", async () => {
    go("/billing/agreements", "tech");
    await settled();
    const header = screen.getAllByRole("banner")[0];
    expect(within(header).getByText("Agreements", { selector: "b" })).toBeInTheDocument();
    expect(within(header).getByText(/Finance ›/)).toBeInTheDocument();
  });

  it("groups the billing tabs: daily, month end, setup, reports", async () => {
    go("/billing/invoices", "billing");
    const tabs = await screen.findByRole("navigation", { name: "Billing" });
    expect(within(tabs).getAllByRole("link").map((a) => a.textContent)).toEqual([
      "Invoices", "Receivables", "Payments", "Client emails", "Monthly runs", "Credit memos", "Late fees", "Agreements", "Products", "Rates", "Reports",
    ]);
    expect(screen.queryByRole("heading", { name: "Billing" })).toBeNull();
  });

  it("shows a labelled page select instead of tabs on phones", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("max-width"), media: q, addEventListener() {}, removeEventListener() {} }));
    go("/billing/runs/3", "billing");
    const select = await screen.findByRole("combobox", { name: "Billing page" });
    expect(select).toHaveValue("/billing/runs");
    expect(screen.queryByRole("navigation", { name: "Billing" })).toBeNull();
    fireEvent.change(select, { target: { value: "/billing/payments" } });
    expect(screen.getByTestId("where")).toHaveTextContent("/billing/payments");
  });
});

describe("All pages panel", () => {
  it("closes on Esc and returns focus to its button", async () => {
    go("/organizations", "tech");
    const button = await screen.findByRole("button", { name: "All pages" });
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("region", { name: "All pages" })).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "All pages" })).toBeNull();
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("starts with every section collapsed and no page links", async () => {
    go("/organizations", "admin");
    const panel = await openCollapsedAllPages();
    const toggles = within(panel).getAllByRole("button", { expanded: false });
    expect(toggles.length).toBeGreaterThan(1);
    expect(within(panel).queryAllByRole("button", { expanded: true })).toHaveLength(0);
    expect(within(panel).queryAllByRole("link")).toHaveLength(0);
  });

  it("opens a section on click and collapses it on the second click", async () => {
    go("/organizations", "admin");
    const panel = await openCollapsedAllPages();
    const toggle = within(panel).getByRole("button", { name: "Finance" });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById(toggle.getAttribute("aria-controls")!)).not.toBeNull();
    expect(within(panel).getByRole("link", { name: "Invoices" })).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(within(panel).queryByRole("link", { name: "Invoices" })).toBeNull();
  });

  it("starts collapsed again when the panel is re-opened", async () => {
    go("/organizations", "admin");
    const panel = await openCollapsedAllPages();
    fireEvent.click(within(panel).getByRole("button", { name: "Finance" }));
    fireEvent.keyDown(document, { key: "Escape" });
    const again = await openCollapsedAllPages();
    expect(within(again).getByRole("button", { name: "Finance" })).toHaveAttribute("aria-expanded", "false");
    expect(within(again).queryAllByRole("link")).toHaveLength(0);
  });
});
