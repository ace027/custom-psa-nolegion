import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ReactNode, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { PortalInvoice, PortalMe, api } from "../api";
import DataTable from "../components/DataTable";
import Money from "../components/Money";
import PageHeader from "../components/PageHeader";
import { EmptyState, ErrorState } from "../components/States";
import StatusBadge, { Tone } from "../components/StatusBadge";
import usePhone from "../components/usePhone";
import { money } from "../money";
import CreditMemosSection from "./CreditMemosSection";
import DownloadButton from "./DownloadButton";
import { pDate } from "./portalFormat";

export const STATUS: Record<PortalInvoice["status"], string> = { paid: "Paid", partial: "Partly paid", unpaid: "Unpaid", written_off: "Closed" };
const TONE: Record<PortalInvoice["status"], Tone> = { paid: "success", partial: "info", unpaid: "warning", written_off: "neutral" };

/** Status badge with the danger 'Overdue n d' flag beside it, never instead of it. */
export function InvoiceStatus({ i }: { i: Pick<PortalInvoice, "status" | "is_overdue" | "days_past_due"> }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <StatusBadge tone={TONE[i.status]}>{STATUS[i.status]}</StatusBadge>
      {i.is_overdue && <StatusBadge tone="danger">{`Overdue ${i.days_past_due} d`}</StatusBadge>}
    </span>
  );
}

/** The '⋯' menu holding a page's CSV export. The menu stays open after a click so a failure message stays visible. */
export function ExportMenu({ kind, label }: { kind: "invoices" | "devices"; label: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label="More" aria-haspopup="menu" aria-expanded={open} className="min-h-11 rounded-lg border border-slate-300 px-2.5 py-1 text-slate-600 hover:bg-slate-100 sm:min-h-0" onClick={() => setOpen(!open)}>
        <span aria-hidden>⋯</span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-20 mt-1 w-56 rounded-lg border border-slate-200 bg-surface py-1 shadow-lg">
          <DownloadButton url={`/api/v1/portal/export/${kind}.csv`} filename={`${kind}.csv`} label={label} variant="menuitem" />
        </div>
      )}
    </div>
  );
}

/** 'Contact us' plus the provider's email and phone as links when set. `lead` is the sentence before it. */
export function SupportLine({ lead, tail = "" }: { lead: string; tail?: string }) {
  const me = useQueryClient().getQueryData<PortalMe | null>(["portal", "me"]);
  const bits: ReactNode[] = [];
  if (me?.support_email) bits.push(<a key="e" className="text-blue-700 hover:underline" href={`mailto:${me.support_email}`}>{me.support_email}</a>);
  if (me?.support_phone) bits.push(<a key="p" className="text-blue-700 hover:underline" href={`tel:${me.support_phone}`}>{me.support_phone}</a>);
  return (
    <p className="text-sm text-slate-600">
      {lead} Contact us
      {bits.length > 0 && <> at {bits[0]}{bits[1] && <> or {bits[1]}</>}</>}
      {tail}.
    </p>
  );
}

export default function Invoices() {
  const q = useQuery({ queryKey: ["portal", "invoices"], queryFn: () => api<PortalInvoice[]>("/portal/invoices") });
  const phone = usePhone();
  const rows = q.data ?? [];
  const due = rows.filter((i) => i.balance_cents > 0);
  const owed = due.reduce((s, i) => s + i.balance_cents, 0);
  const empty = <EmptyState message="No invoices yet. Your invoices appear here when we bill you." />;
  return (
    <>
      <PageHeader
        title="Invoices"
        actions={
          <>
            <DownloadButton url="/api/v1/portal/statement/pdf" filename="statement.pdf" label="Download account statement" />
            <ExportMenu kind="invoices" label="Export invoices (CSV)" />
          </>
        }
      />
      {q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <div className="space-y-3">
          {due.length > 0 && <p className="text-sm font-medium">{money(owed)} due on {due.length} {due.length === 1 ? "invoice" : "invoices"}</p>}
          {phone && !q.isLoading ? (
            rows.length === 0 ? empty : (
              <ul className="space-y-2">
                {rows.map((i) => (
                  <li key={i.id} className="rounded-xl border border-slate-200 bg-surface p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link className="font-semibold text-blue-700 hover:underline" to={`/portal/invoices/${i.id}`}>{i.number}</Link>
                      <InvoiceStatus i={i} />
                    </div>
                    <dl className="mt-2 grid grid-cols-2 gap-2">
                      <div><dt className="text-slate-500">Total</dt><dd><Money cents={i.total_cents} className="text-left" /></dd></div>
                      <div><dt className="text-slate-500">Balance</dt><dd><Money cents={i.balance_cents} className="text-left" /></dd></div>
                    </dl>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <DataTable
              caption="Invoices"
              loading={q.isLoading}
              rows={rows}
              rowKey={(i) => i.id}
              empty={empty}
              columns={[
                { key: "number", header: "Invoice", cell: (i) => <Link className="text-blue-700 hover:underline" to={`/portal/invoices/${i.id}`}>{i.number}</Link> },
                { key: "date", header: "Date", cell: (i) => pDate(i.invoice_date) },
                { key: "due", header: "Due", cell: (i) => pDate(i.due_date) },
                { key: "total", header: "Total", numeric: true, cell: (i) => <Money cents={i.total_cents} /> },
                { key: "balance", header: "Balance", numeric: true, cell: (i) => <Money cents={i.balance_cents} /> },
                { key: "status", header: "Status", cell: (i) => <InvoiceStatus i={i} /> },
              ]}
            />
          )}
        </div>
      )}
      <CreditMemosSection />
    </>
  );
}
