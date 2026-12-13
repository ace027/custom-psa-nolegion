import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Expenses from "./pages/Expenses";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const expense = {
  id: 3, user_id: 1, user_name: "Una User", expense_date: "2026-12-12", kind: "mileage", category_id: null, category_name: null,
  description: "Site visit", miles: "42", mileage_rate_cents: 65, amount_cents: 2730, reimbursable: true, billable: false, taxable: false,
  markup_bp: 0, client_price_cents: 0, organization_id: null, organization_name: null, ticket_id: null, invoiced: false, voided_at: null, receipts: [],
};

function setup(list: unknown[]) {
  const calls: { path: string; method: string; body?: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (raw: string, init: RequestInit = {}) => {
    const url = new URL(raw, "http://test");
    calls.push({ path: url.pathname, method: init.method ?? "GET", body: init.body });
    if (url.pathname === "/api/v1/expenses" && !init.method) return json(list);
    if (url.pathname === "/api/v1/expense-categories") return json([{ id: 1, name: "Travel", archived_at: null, is_default: false }]);
    if (url.pathname === "/api/v1/organizations") return json([{ id: 1, name: "Acme" }]);
    if (url.pathname === "/api/v1/expenses" && init.method === "POST") return json({ ...expense, id: 9 }, 201);
    return json({});
  }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Expenses />
    </QueryClientProvider>,
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("expenses", () => {
  it("hints why Bill to client is disabled until a client is chosen", async () => {
    setup([]);
    await screen.findByRole("option", { name: "Acme" });
    expect(screen.getByLabelText("Bill to client")).toBeDisabled();
    expect(screen.getByText("Choose a client to bill this expense")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Client (optional)"), { target: { value: "1" } });
    expect(screen.getByLabelText("Bill to client")).toBeEnabled();
    expect(screen.queryByText("Choose a client to bill this expense")).not.toBeInTheDocument();
  });

  it("shows My recent expenses with an empty state and no table", async () => {
    setup([]);
    expect(await screen.findByText("No expenses yet.")).toBeInTheDocument();
    expect(screen.getByText("My recent expenses")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows miles and right-aligned money, and confirms Void naming the expense and amount", async () => {
    const calls = setup([expense]);
    expect(await screen.findByText(/Mileage: 42 mi/)).toBeInTheDocument();
    expect(screen.getByText("$27.30")).toHaveClass("text-right");
    fireEvent.click(screen.getByRole("button", { name: "Void" }));
    const ask = screen.getByRole("group", { name: "Confirm" });
    expect(ask).toHaveTextContent("Void 42 mi mileage ($27.30)? This cannot be undone.");
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    fireEvent.click(within(ask).getByRole("button", { name: "Void" }));
    await waitFor(() => expect(calls.some((c) => c.path === "/api/v1/expenses/3/void" && c.method === "POST")).toBe(true));
  });

  it("wires the receipt picker, refuses a wrong type, and uploads the chosen file", async () => {
    const calls = setup([]);
    await screen.findByRole("option", { name: "Travel" });
    const input = screen.getByTestId("file-input");
    fireEvent.change(input, { target: { files: [new File(["x"], "notes.txt", { type: "text/plain" })] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("notes.txt is not an accepted file type");
    fireEvent.change(input, { target: { files: [new File(["x"], "r.png", { type: "image/png" })] } });
    expect(await screen.findByText("r.png")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Amount ($)"), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Parking" } });
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    await waitFor(() => expect(calls.some((c) => c.path === "/api/v1/expenses/9/receipts")).toBe(true));
  });
});
