import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fmtPeriod, fmtPeriodLong } from "../format";
import { money, parseMoney } from "../money";
import ConfirmInline from "./ConfirmInline";
import Money from "./Money";
import MoneyInput from "./MoneyInput";
import Panel from "./Panel";
import { invoiceBadge } from "./StatusBadge";

describe("money and periods", () => {
  it("uses U+2212 for negatives and parses both minus signs", () => {
    expect(money(-5)).toBe("−$0.05");
    expect(money(0)).toBe("$0.00");
    expect(money(123456)).toBe("$1,234.56");
    expect(parseMoney(money(-5000))).toBe(-5000);
    expect(parseMoney("-50.00")).toBe(-5000);
  });
  it("formats periods without a time-zone shift", () => {
    expect(fmtPeriod("2026-12-01")).toBe("Dec 2026");
    expect(fmtPeriodLong("2026-12-01")).toBe("December 2026");
    expect(fmtPeriod("2026-01-01")).toBe("Jan 2026");
    expect(fmtPeriodLong("2026-01-01")).toBe("January 2026");
  });
});

describe("Money", () => {
  it("renders null, zero and credit", () => {
    const { rerender } = render(<Money cents={null} />);
    expect(screen.getByText("—")).toBeInTheDocument();
    rerender(<Money cents={0} />);
    expect(screen.getByText("$0.00")).toHaveClass("text-slate-500");
    rerender(<Money cents={-2500} credit />);
    expect(screen.getByText("Credit $25.00")).toBeInTheDocument();
  });
});

describe("invoiceBadge", () => {
  const today = new Date(2026, 11, 15);
  const final = { status: "final", due_date: "2026-12-30", balance_cents: 100 };
  it("maps each state", () => {
    expect(invoiceBadge({ status: "draft" }, today).label).toBe("Draft");
    expect(invoiceBadge({ status: "void" }, today).label).toBe("Void");
    expect(invoiceBadge({ ...final, payment_status: "paid", balance_cents: 0 }, today)).toMatchObject({ label: "Paid", tone: "success", overdueDays: null });
    expect(invoiceBadge({ ...final, payment_status: "partial" }, today).label).toBe("Partly paid");
    expect(invoiceBadge({ ...final, payment_status: "written_off" }, today).label).toBe("Written off");
    expect(invoiceBadge(final, today)).toMatchObject({ label: "Unpaid", overdueDays: null });
  });
  it("counts overdue days only with a balance", () => {
    expect(invoiceBadge({ ...final, due_date: "2026-12-03" }, today).overdueDays).toBe(12);
    expect(invoiceBadge({ ...final, due_date: "2026-12-03", balance_cents: 0 }, today).overdueDays).toBeNull();
  });
});

describe("ConfirmInline extras", () => {
  it("renders a summary and requires a reason", () => {
    const onConfirm = vi.fn();
    function Host() {
      const [v, setV] = useState("");
      return <ConfirmInline prompt="Void?" confirmLabel="Void" onConfirm={onConfirm} onCancel={() => {}} summary={<ul><li>Line one</li></ul>} reason={{ label: "Reason", value: v, onChange: setV, required: true }} />;
    }
    render(<Host />);
    expect(screen.getByText("Line one")).toBeInTheDocument();
    const btn = screen.getByRole("button", { name: "Void" });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("title");
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Duplicate" } });
    expect(btn).toBeEnabled();
  });
});

describe("Panel", () => {
  it("closes on Escape and focuses the first field", () => {
    const onClose = vi.fn();
    render(<Panel title="Record payment" onClose={onClose}><input aria-label="Amount" /></Panel>);
    expect(screen.getByLabelText("Amount")).toHaveFocus();
    fireEvent.keyDown(screen.getByLabelText("Amount"), { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
});

describe("MoneyInput", () => {
  it("links its error by aria-describedby", () => {
    render(<MoneyInput label="Amount" value="" onChange={() => {}} error="Enter an amount" />);
    const input = screen.getByLabelText("Amount");
    expect(input).toHaveAttribute("inputmode", "decimal");
    expect(input).toHaveAccessibleDescription("Enter an amount");
  });
});
