import { ReactNode } from "react";

// C8: one badge, five tones. Text is sentence case and the same word wherever the status appears.
export type Tone = "neutral" | "info" | "warning" | "danger" | "success";

const TONE: Record<Tone, string> = {
  neutral: "bg-slate-100 text-slate-700",
  info: "bg-blue-100 text-blue-800",
  warning: "bg-amber-100 text-amber-800",
  danger: "bg-red-100 text-red-800",
  success: "bg-green-100 text-green-800",
};

const TICKET_TONE: Record<string, Tone> = { new: "info", open: "info", waiting_on_customer: "warning", resolved: "success", closed: "neutral" };

/** One tone per ticket status key, wherever a ticket status is shown. */
export const ticketStatusTone = (status: string): Tone => TICKET_TONE[status] ?? "neutral";

type Badge = { label: string; tone: Tone };

export type InvoiceLike = { status: string; payment_status?: string | null; due_date?: string | null; balance_cents?: number };

const DAY = 86_400_000;
// Whole days from a YYYY-MM-DD date to today's calendar date, no time-zone shift.
const dayNumber = (y: number, m: number, d: number) => Date.UTC(y, m, d) / DAY;

/** One badge per invoice: draft/void, else payment state; overdueDays is set for unpaid final invoices past due. */
export function invoiceBadge(inv: InvoiceLike, today: Date = new Date()): Badge & { overdueDays: number | null } {
  const out = (label: string, tone: Tone, overdueDays: number | null = null) => ({ label, tone, overdueDays });
  if (inv.status === "draft") return out("Draft", "neutral");
  if (inv.status === "void") return out("Void", "neutral");
  if (inv.payment_status === "paid") return out("Paid", "success");
  if (inv.payment_status === "written_off") return out("Written off", "neutral");
  let overdueDays: number | null = null;
  const m = inv.due_date ? /^(\d{4})-(\d{2})-(\d{2})/.exec(inv.due_date) : null;
  if (m && (inv.balance_cents ?? 0) > 0) {
    const days = dayNumber(today.getFullYear(), today.getMonth(), today.getDate()) - dayNumber(+m[1], +m[2] - 1, +m[3]);
    if (days > 0) overdueDays = days;
  }
  return out(inv.payment_status === "partial" ? "Partly paid" : "Unpaid", "info", overdueDays);
}

const RUN: Record<string, Badge> = {
  draft: { label: "Draft", tone: "neutral" },
  reviewed: { label: "Reviewed", tone: "info" },
  finalized: { label: "Finalized", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};
export const runBadge = (status: string): Badge => RUN[status] ?? { label: status, tone: "neutral" };

const NOTICE: Record<string, Badge> = {
  pending: { label: "Pending review", tone: "warning" },
  sent: { label: "Sent", tone: "success" },
  dismissed: { label: "Dismissed", tone: "neutral" },
  expired: { label: "Expired", tone: "neutral" },
};
export const noticeBadge = (status: string): Badge => NOTICE[status] ?? { label: status, tone: "neutral" };

export default function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[tone]}`}>
      {children}
    </span>
  );
}
