import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "./components/Toast";
import BankImport from "./pages/billing/BankImport";

const deposit = (over = {}) => ({
  line: 2, received_on: "2026-11-03", amount_cents: 10000, method: "ach", reference: "ACME INV-1", description: "ACME INV-1", match: "invoice_number",
  organization_id: 1, invoice_id: 9, already_recorded: false, similar_payment: null, same_recorded: 0, ...over,
});
const preview = {
  deposits: [
    deposit(),
    deposit({ line: 3, amount_cents: 2500, description: "Mystery", match: "none", organization_id: null, invoice_id: null }),
    deposit({ line: 4, description: "Old one", already_recorded: true, match: "none", organization_id: null, invoice_id: null, same_recorded: 1 }),
    deposit({ line: 5, description: "By hand", similar_payment: "$100.00 from Acme on 2026-11-02" }),
  ],
  skipped: [{ line: 6, reason: "Amount not understood: lots" }],
  withdrawals: 1,
  clients: [{ id: 1, name: "Acme" }, { id: 2, name: "Globex" }],
  invoices: [{ id: 9, number: "INV-1", organization_id: 1, due_date: "2026-11-01", balance_cents: 10000 }],
};

function mount(importReply: () => Response) {
  const sent: unknown[] = [];
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    if (url.endsWith("/preview")) return Promise.resolve(new Response(JSON.stringify(preview)));
    sent.push(JSON.parse(String(init?.body)));
    return Promise.resolve(importReply());
  }));
  const onClose = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}><ToastProvider><BankImport onClose={onClose} /></ToastProvider></QueryClientProvider>);
  fireEvent.change(screen.getByTestId("file-input"), { target: { files: [new File(["Date,Amount"], "bank.csv", { type: "text/csv" })] } });
  return { sent, onClose };
}
afterEach(() => vi.unstubAllGlobals());

describe("bank import", () => {
  it("ticks only sure matches, and records the ticked rows after a confirmation", async () => {
    const { sent, onClose } = mount(() => new Response(JSON.stringify({ payment_ids: [1, 2], total_cents: 12500, applied_cents: 10000 }), { status: 201 }));
    expect(await screen.findByLabelText("Record line 2")).toBeChecked();
    expect(screen.getByLabelText("Record line 3")).not.toBeChecked();
    expect(screen.getByLabelText("Record line 4")).toBeDisabled();
    expect(screen.getByLabelText("Record line 5")).not.toBeChecked(); // maybe typed in by hand already
    expect(screen.getByText("Line 6: Amount not understood: lots")).toBeInTheDocument();
    expect(screen.getByText("1 withdrawal ignored.")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Record line 3"));
    expect(screen.getByRole("button", { name: "Record 2 payments" })).toBeDisabled(); // no client yet
    fireEvent.change(screen.getByLabelText("Client for line 3"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Record 2 payments" }));
    const confirm = screen.getByRole("group", { name: "Confirm" });
    expect(confirm).toHaveTextContent("Record 2 payments for $125.00?");
    expect(sent).toHaveLength(0);
    fireEvent.click(within(confirm).getByRole("button", { name: "Record payments" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const rows = (sent[0] as { rows: Record<string, unknown>[] }).rows;
    expect(rows.map((r) => [r.organization_id, r.apply_to, r.invoice_id, r.amount_cents])).toEqual([[1, "invoice", 9, 10000], [2, "oldest", null, 2500]]);
  });

  it("keeps the list and shows why when the server refuses", async () => {
    const { onClose } = mount(() => new Response(JSON.stringify({ detail: "Load it again to see what is left." }), { status: 409 }));
    fireEvent.click(await screen.findByRole("button", { name: "Record 1 payment" }));
    fireEvent.click(screen.getByRole("button", { name: "Record payments" }));
    expect(await screen.findByText(/Load it again/)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
