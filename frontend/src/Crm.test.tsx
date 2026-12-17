import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { ToastProvider } from "./components/Toast";
import SalesSettings from "./pages/admin/settings/SalesSettings";

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
const WRITE = ["crm:read", "crm:write"];
const READ = ["crm:read"];
const me = (role: string, permissions: string[]) => ({ id: 1, email: "u@example.com", display_name: "Una", role, permissions });
const TS = "2026-10-01T12:00:00Z";

const stages = [
  { id: 1, name: "Prospecting", position: 1, probability_bp: 1000, kind: "open", active: true },
  { id: 2, name: "Proposal", position: 2, probability_bp: 5000, kind: "open", active: true },
  { id: 3, name: "Won", position: 3, probability_bp: 10000, kind: "won", active: true },
  { id: 4, name: "Lost", position: 4, probability_bp: 0, kind: "lost", active: true },
];
const opp = (over = {}) => ({
  id: 5, organization_id: 3, organization_name: "Acme", name: "Acme managed IT", kind: "new", stage_id: 1, stage_name: "Prospecting", stage_kind: "open",
  probability_bp: 1000, owner_id: null, owner_name: "Dana", monthly_cents: 150000, term_months: 12, expected_close_date: "2026-11-15", quote_id: null,
  quote_number: null, agreement_id: null, agreement_name: null, lost_reason: null, closed_at: null, notes: null, created_at: TS, updated_at: TS, ...over,
});
const lead = (over = {}) => ({
  id: 9, name: "Pat Smith", company: "Smith Co", email: "pat@smith.example", phone: null, source: "Referral", status: "qualified", owner_id: null, owner_name: null,
  notes: "Wants managed IT", converted_organization_id: null, converted_at: null, created_at: TS, updated_at: TS, ...over,
});
const bucket = (over = {}) => ({ key: "2026-11", label: "Nov 2026", count: 2, monthly_cents: 300000, weighted_monthly_cents: 150050, contract_value_cents: 3600000, ...over });
const reminder = (over = {}) => ({
  id: 4, organization_id: 3, organization_name: "Acme", agreement_id: 8, agreement_name: "Managed services", lead_days: 60, due_on: "2026-12-20", status: "open",
  opportunity_id: 5, created_at: TS, ...over,
});

let calls: string[] = [];
function go(path: string, role: string, perms: string[], h: Record<string, () => Response>) {
  const handlers: Record<string, () => Response> = { "/api/v1/auth/me": json(me(role, perms)), "/api/v1/crm/stages": json(stages), ...h };
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    const key = init?.method && init.method !== "GET" ? `${init.method} ${url}` : url;
    calls.push(`${key} ${init?.body ?? ""}`);
    return Promise.resolve(handlers[key]?.() ?? new Response("{}", { status: 404 }));
  }));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><ToastProvider><MemoryRouter initialEntries={[path]}><App /></MemoryRouter></ToastProvider></QueryClientProvider>);
}
const choose = (opener: string, item: string) => {
  fireEvent.click(screen.getByRole("button", { name: opener }));
  fireEvent.click(screen.getByRole("menuitem", { name: item }));
};
const called = (prefix: string, part = "") => calls.some((c) => c.startsWith(prefix) && c.includes(part));
beforeEach(() => { calls = []; });
afterEach(() => vi.unstubAllGlobals());

describe("sales navigation", () => {
  it("shows the Sales heading and tabs for crm:read", async () => {
    go("/crm", "read_only", READ, { "/api/v1/crm/opportunities": json([]) });
    expect(await screen.findByRole("heading", { name: "Pipeline" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Forecast" })).toBeInTheDocument();
    expect(await screen.findByText(/No opportunities yet/)).toBeInTheDocument();
  });
});

describe("leads", () => {
  const leads = () => json([lead(), lead({ id: 10, name: "Old Lead", status: "converted", converted_organization_id: 3 })]);

  it("lists leads and converts one with a prefilled form", async () => {
    go("/crm/leads", "admin", WRITE, {
      "/api/v1/crm/leads": leads(), "/api/v1/users": json([]),
      "POST /api/v1/crm/leads/9/convert": json(opp({ id: 77 }), 201),
      "/api/v1/crm/opportunities/77": json(opp({ id: 77 })),
    });
    expect(await screen.findByText("Pat Smith")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View client" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Convert Pat Smith" }));
    expect(await screen.findByDisplayValue("Smith Co – new agreement")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Wants managed IT")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Monthly"), { target: { value: "1500.00" } });
    fireEvent.click(screen.getByRole("button", { name: /Convert lead/ }));
    await waitFor(() => expect(called("POST /api/v1/crm/leads/9/convert", '"monthly_cents":150000')).toBe(true));
    expect(called("POST /api/v1/crm/leads/9/convert", '"term_months":12')).toBe(true);
    expect(await screen.findByRole("heading", { name: "Acme managed IT" })).toBeInTheDocument();
  });

  it("shows an API 409 inline and rejects a bad amount client-side", async () => {
    go("/crm/leads", "admin", WRITE, {
      "/api/v1/crm/leads": leads(), "/api/v1/users": json([]),
      "POST /api/v1/crm/leads/9/convert": json({ detail: "Lead is already converted" }, 409),
    });
    fireEvent.click(await screen.findByRole("button", { name: "Convert Pat Smith" }));
    fireEvent.change(await screen.findByLabelText("Monthly"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: /Convert lead/ }));
    expect(await screen.findByText(/Enter the monthly amount/)).toBeInTheDocument();
    expect(called("POST")).toBe(false);
    fireEvent.change(screen.getByLabelText("Monthly"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: /Convert lead/ }));
    expect(await screen.findByText("Lead is already converted")).toBeInTheDocument();
  });

  it("shows an empty state", async () => {
    go("/crm/leads", "admin", WRITE, { "/api/v1/crm/leads": json([]), "/api/v1/users": json([]) });
    expect(await screen.findByText("No leads yet.")).toBeInTheDocument();
  });

  it("asks for a reason before disqualifying and appends it to the notes", async () => {
    go("/crm/leads", "admin", WRITE, {
      "/api/v1/crm/leads": leads(), "/api/v1/users": json([]),
      "PATCH /api/v1/crm/leads/9": json(lead({ status: "disqualified" })),
    });
    fireEvent.change(await screen.findByLabelText("Status of Pat Smith"), { target: { value: "disqualified" } });
    const confirm = await screen.findByRole("button", { name: "Disqualify" });
    expect(confirm).toBeDisabled();
    expect(called("PATCH")).toBe(false);
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "No budget" } });
    fireEvent.click(confirm);
    await waitFor(() => expect(called("PATCH /api/v1/crm/leads/9", "Wants managed IT\\nDisqualified: No budget")).toBe(true));
    expect(called("PATCH /api/v1/crm/leads/9", '"status":"disqualified"')).toBe(true);
  });
});

describe("pipeline", () => {
  const board = (extra: Record<string, () => Response> = {}) => ({ "/api/v1/crm/opportunities": json([opp(), opp({ id: 6, name: "Beta deal", stage_id: 2, stage_name: "Proposal" })]), ...extra });
  const MOVE = "Move to stage for Acme managed IT";

  it("renders open lanes with cards, a Won/Lost chip and moves a card", async () => {
    go("/crm/pipeline", "admin", WRITE, board({ "POST /api/v1/crm/opportunities/5/stage": json(opp({ stage_id: 2 })) }));
    const col = await screen.findByRole("region", { name: "Prospecting" });
    expect(within(col).getByText("Acme managed IT")).toBeInTheDocument();
    expect(within(col).getByText("$1,500.00/mo", { selector: "span:not(.block)" })).toBeInTheDocument();
    expect(within(col).getByText("Close Sun 15 Nov 2026")).toBeInTheDocument();
    expect(within(col).getByText("Dana")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Proposal" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Won" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Won: 0" })).toBeInTheDocument();
    choose(MOVE, "Proposal");
    await waitFor(() => expect(called("POST /api/v1/crm/opportunities/5/stage", '"stage_id":2')).toBe(true));
  });

  it("confirms a Won move, then offers Undo that moves the deal back", async () => {
    go("/crm/pipeline", "admin", WRITE, board({ "POST /api/v1/crm/opportunities/5/stage": json(opp({ stage_id: 3 })) }));
    await screen.findByRole("region", { name: "Prospecting" });
    choose(MOVE, "Won");
    expect(called("POST")).toBe(false);
    expect(screen.getByText(/Mark “Acme managed IT” as won\?/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark won" }));
    await waitFor(() => expect(called("POST /api/v1/crm/opportunities/5/stage", '"stage_id":3')).toBe(true));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(called("POST /api/v1/crm/opportunities/5/stage", '"stage_id":1')).toBe(true));
  });

  it("blocks lost without a reason, then sends it and shows API errors", async () => {
    go("/crm/pipeline", "admin", WRITE, board({ "POST /api/v1/crm/opportunities/5/stage": json({ detail: "Stage is inactive" }, 409) }));
    await screen.findByRole("region", { name: "Prospecting" });
    choose(MOVE, "Lost");
    const mark = await screen.findByRole("button", { name: "Mark lost" });
    expect(mark).toBeDisabled();
    expect(called("POST")).toBe(false);
    fireEvent.change(screen.getByLabelText("Lost reason"), { target: { value: "Went with competitor" } });
    fireEvent.click(mark);
    await waitFor(() => expect(called("POST /api/v1/crm/opportunities/5/stage", "Went with competitor")).toBe(true));
    expect(await screen.findByText("Stage is inactive")).toBeInTheDocument();
  });

  it("hides move controls from a read-only user", async () => {
    go("/crm/pipeline", "read_only", READ, board());
    await screen.findByText("Acme managed IT");
    expect(screen.queryByRole("button", { name: MOVE })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New opportunity" })).not.toBeInTheDocument();
  });

  it("shows an empty state with a New opportunity action", async () => {
    go("/crm/pipeline", "admin", WRITE, { "/api/v1/crm/opportunities": json([]) });
    expect(await screen.findByText(/No opportunities yet/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "New opportunity" }).length).toBe(2);
  });
});

describe("forecast", () => {
  it("shows only buckets with deals, a total and four tiles", async () => {
    go("/crm/forecast", "read_only", READ, {
      "/api/v1/crm/forecast": json({
        buckets: [bucket(), bucket({ key: "2026-12", label: "Dec 2026", count: 0 })], total: bucket({ key: "total", label: "Total" }),
        won_this_month: bucket({ key: "m", count: 1, monthly_cents: 50000, contract_value_cents: 600000 }),
        won_this_quarter: bucket({ key: "q", count: 3, monthly_cents: 120000, contract_value_cents: 1440000 }),
      }),
    });
    const row = (await screen.findByText("Nov 2026")).closest("tr")!;
    expect(within(row).getByText("$3,000.00")).toBeInTheDocument();
    expect(within(row).getByText("$1,500.50")).toBeInTheDocument();
    expect(within(row).getByText("$36,000.00")).toBeInTheDocument();
    expect(screen.queryByText("Dec 2026")).not.toBeInTheDocument();
    expect(screen.getByText("Total")).toBeInTheDocument();
    expect(screen.getByText("Won this month (monthly)").previousElementSibling).toHaveTextContent("$500.00");
    expect(screen.getByText("Won this month (monthly)").nextElementSibling).toHaveTextContent("1 deal · $6,000.00 contract");
    expect(screen.getByText("Won this quarter (monthly)").previousElementSibling).toHaveTextContent("$1,200.00");
    expect(screen.getByText("Open pipeline (weighted monthly)")).toBeInTheDocument();
    expect(screen.getByText("Open deals").previousElementSibling).toHaveTextContent("2");
  });

  it("shows the empty state with a Pipeline link when no bucket has deals", async () => {
    const zero = bucket({ count: 0, monthly_cents: 0, weighted_monthly_cents: 0, contract_value_cents: 0 });
    go("/crm/forecast", "read_only", READ, { "/api/v1/crm/forecast": json({ buckets: [zero], total: zero, won_this_month: zero, won_this_quarter: zero }) });
    expect(await screen.findByText("No open opportunities to forecast.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Pipeline" })).toHaveAttribute("href", "/crm/pipeline");
  });
});

describe("renewals", () => {
  const open = (rows: unknown[]) => ({ "/api/v1/crm/renewals?status=open": json(rows) });

  it("lists open reminders by end date with Ends in badges", async () => {
    go("/crm/renewals", "admin", WRITE, open([
      reminder({ id: 5, due_on: "2099-03-01", agreement_name: "Later" }),
      reminder({ id: 4, due_on: "2020-01-01", agreement_name: "Old one" }),
    ]));
    const row = (await screen.findByText("Old one")).closest("tr")!;
    expect(within(row).getByText("Ended")).toBeInTheDocument();
    expect(within(row).getByText(/^ended .* days ago$/)).toBeInTheDocument();
    expect(within(row).getByRole("link", { name: "Renewal opportunity" })).toHaveAttribute("href", "/crm/opportunities/5");
    const order = screen.getAllByRole("row").map((r) => r.textContent ?? "");
    expect(order.findIndex((t) => t.includes("Old one"))).toBeLessThan(order.findIndex((t) => t.includes("Later")));
    expect(within(screen.getAllByRole("row").find((r) => r.textContent?.includes("Later"))!).queryByText("Ended")).not.toBeInTheDocument();
  });

  it("dismisses from the menu and Undo calls reopen", async () => {
    go("/crm/renewals", "admin", WRITE, {
      ...open([reminder()]),
      "POST /api/v1/crm/renewals/4/dismiss": json(reminder({ status: "dismissed" })),
      "POST /api/v1/crm/renewals/4/reopen": json(reminder()),
    });
    await screen.findByText("Managed services");
    expect(screen.queryByRole("button", { name: "Dismiss" })).not.toBeInTheDocument();
    choose("Actions for Managed services", "Dismiss");
    await waitFor(() => expect(called("POST /api/v1/crm/renewals/4/dismiss")).toBe(true));
    expect(await screen.findByText("Renewal reminder for Acme dismissed")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(called("POST /api/v1/crm/renewals/4/reopen")).toBe(true));
  });

  it("shows an empty state", async () => {
    go("/crm/renewals", "read_only", READ, open([]));
    expect(await screen.findByText(/No renewals are due/)).toBeInTheDocument();
  });

  it("hides Dismiss from a read-only user", async () => {
    go("/crm/renewals", "read_only", READ, open([reminder()]));
    await screen.findByText("Managed services");
    expect(screen.queryByRole("button", { name: /Actions for/ })).not.toBeInTheDocument();
  });
});

describe("opportunity page", () => {
  it("hides controls for read-only and shows the kind label", async () => {
    go("/crm/opportunities/5", "read_only", READ, { "/api/v1/crm/opportunities/5": json(opp({ quote_id: 2, quote_number: "Q-2" })) });
    expect(await screen.findByRole("heading", { name: "Acme managed IT" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Q-2" })).toHaveAttribute("href", "/quotes/2");
    expect(screen.getByText("New business")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Move to stage/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  });

  it("autosaves a deal field with SaveStatus and Undo restores it", async () => {
    let n = 0;
    go("/crm/opportunities/5", "admin", WRITE, {
      "/api/v1/crm/opportunities/5": () => json(opp(n ? { notes: "Call Tuesday", updated_at: "2026-10-02T12:00:00Z" } : {}))(),
      "/api/v1/crm/stages": json(stages), "/api/v1/users": json([]), "/api/v1/quotes": json([]),
      "PATCH /api/v1/crm/opportunities/5": () => { n++; return json(opp({ notes: "Call Tuesday", updated_at: "2026-10-02T12:00:00Z" }))(); },
    });
    fireEvent.change(await screen.findByLabelText("Notes"), { target: { value: "Call Tuesday" } });
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    await waitFor(() => expect(called("PATCH /api/v1/crm/opportunities/5", "Call Tuesday")).toBe(true), { timeout: 3000 });
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(calls.filter((c) => c.startsWith("PATCH")).length).toBe(2));
    expect(calls.filter((c) => c.startsWith("PATCH"))[1]).toContain('"notes":null');
  });

  it("moves a deal from the header with a Won confirm", async () => {
    go("/crm/opportunities/5", "admin", WRITE, {
      "/api/v1/crm/opportunities/5": json(opp()), "/api/v1/users": json([]), "/api/v1/quotes": json([]),
      "POST /api/v1/crm/opportunities/5/stage": json(opp({ stage_id: 3, stage_name: "Won", stage_kind: "won" })),
    });
    await screen.findByRole("heading", { name: "Acme managed IT" });
    expect(screen.queryByRole("heading", { name: "Stage" })).not.toBeInTheDocument();
    choose("Move to stage for Acme managed IT", "Won");
    fireEvent.click(screen.getByRole("button", { name: "Mark won" }));
    await waitFor(() => expect(called("POST /api/v1/crm/opportunities/5/stage", '"stage_id":3')).toBe(true));
  });

  it("shows a withheld amount as a dash in a read-only field", async () => {
    go("/crm/opportunities/5", "admin", WRITE, {
      "/api/v1/crm/opportunities/5": json(opp({ kind: "renewal", monthly_cents: null })), "/api/v1/users": json([]), "/api/v1/quotes": json([]),
    });
    await screen.findByRole("heading", { name: "Acme managed IT" });
    const monthly = screen.getByLabelText("Monthly");
    expect(monthly).toHaveValue("\u2014");
    expect(monthly).toHaveAttribute("readonly");
    expect(screen.getByText("Renewal")).toBeInTheDocument();
    expect(screen.getByText(/Contract value/)).toHaveTextContent("Contract value \u2014");
  });
});

describe("sales settings stages", () => {
  it("Move down swaps the positions of two stages", async () => {
    calls = [];
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${url} ${init?.body ?? ""}`);
      const body = url === "/api/v1/crm/stages" ? stages : url === "/api/v1/settings" ? { renewal_reminder_days: [90, 30], renewal_email: "" } : {};
      return Promise.resolve(new Response(JSON.stringify(body)));
    }));
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ToastProvider><SalesSettings /></ToastProvider></QueryClientProvider>);
    expect(await screen.findByText("90 days")).toBeInTheDocument();
    expect(await screen.findByText("10 %")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Actions for Prospecting" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Move down" }));
    await waitFor(() => expect(called("PATCH /api/v1/crm/stages/1", '"position":2')).toBe(true));
    expect(called("PATCH /api/v1/crm/stages/2", '"position":1')).toBe(true);
  });
});
