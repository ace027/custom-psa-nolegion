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

export default function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[tone]}`}>
      {children}
    </span>
  );
}
