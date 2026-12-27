import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Reimbursements from "./pages/Reimbursements";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const row = (id: number, user_id: number, user_name: string, description: string, amount_cents: number, extra = {}) => ({
  id, user_id, user_name, expense_date: "2026-12-14", kind: "expense", category_id: 1, category_name: "Travel", description, miles: null,
  mileage_rate_cents: null, amount_cents, reimbursable: true, billable: false, taxable: false, markup_bp: 0, client_price_cents: 0,
  organization_id: null, organization_name: null, ticket_id: null, invoiced: false, voided_at: null, receipts: [], ...extra,
});
const owed = [row(1, 5, "Ana", "Parking", 1250), row(2, 5, "Ana", "Cable", 2000), row(3, 6, "Bo", "Toll", 300)];
const paid = [row(4, 6, "Bo", "Lunch", 1800, { reimbursed_on: "2026-12-20", reimbursement_reference: "Payroll 12" })];

function setup(post: () => Response = () => json({ count: 1, total_cents: 1 })) {
  const posts: { path: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (raw: string, init: RequestInit = {}) => {
    const url = new URL(raw, "http://test");
    if (init.method === "POST") {
      posts.push({ path: url.pathname, body: JSON.parse(String(init.body)) });
      return post();
    }
    const items = url.searchParams.get("reimbursed") === "true" ? paid : owed;
    return json({ items, count: items.length, total_cents: 0 });
  }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Reimbursements today="2026-12-27" />
    </QueryClientProvider>,
  );
  return posts;
}

afterEach(() => vi.unstubAllGlobals());

describe("expense reimbursements", () => {
  it("records only the ticked expenses, after a confirmation naming the amount", async () => {
    const posts = setup();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Include Bo, Toll" }));
    fireEvent.change(screen.getByLabelText("Reference (optional)"), { target: { value: "Check 7" } });
    fireEvent.click(screen.getByRole("button", { name: "Mark 2 expenses reimbursed" }));
    const ask = screen.getByRole("group", { name: "Confirm" });
    expect(ask).toHaveTextContent("Record $32.50 as paid to Ana for 2 expenses?");
    expect(ask).toHaveTextContent("It does not send any money.");
    expect(posts).toEqual([]);
    fireEvent.click(within(ask).getByRole("button", { name: "Record as paid" }));
    await waitFor(() => expect(posts).toEqual([{ path: "/api/v1/reimbursements", body: { expense_ids: [1, 2], reimbursed_on: "2026-12-27", reference: "Check 7" } }]));
  });

  it("never includes people hidden by the filter", async () => {
    const posts = setup();
    await screen.findByText("Travel: Toll");
    fireEvent.change(screen.getByLabelText("Person"), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: "Mark 1 expense reimbursed" }));
    fireEvent.click(screen.getByRole("button", { name: "Record as paid" }));
    await waitFor(() => expect(posts[0]?.body).toMatchObject({ expense_ids: [3] }));
  });

  it("lists reimbursed expenses and undoes one after asking", async () => {
    const posts = setup();
    fireEvent.change(screen.getByLabelText("Show"), { target: { value: "paid" } });
    expect(await screen.findByText("Payroll 12")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Undo Lunch" }));
    expect(screen.getByRole("group", { name: "Confirm" })).toHaveTextContent("Mark Lunch ($18.00, Bo) as not reimbursed?");
    fireEvent.click(screen.getByRole("button", { name: "Undo reimbursement" }));
    await waitFor(() => expect(posts).toEqual([{ path: "/api/v1/reimbursements/undo", body: { expense_ids: [4] } }]));
  });

  it("shows why a save was refused", async () => {
    setup(() => json({ detail: "Parking (2026-12-14) was already reimbursed on 2026-12-20" }, 409));
    fireEvent.click(await screen.findByRole("button", { name: "Mark 3 expenses reimbursed" }));
    fireEvent.click(screen.getByRole("button", { name: "Record as paid" }));
    expect(await screen.findByText(/was already reimbursed/)).toBeInTheDocument();
  });
});
