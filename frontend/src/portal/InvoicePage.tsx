import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { PortalInvoiceDetail, api } from "../api";
import DataTable from "../components/DataTable";
import Money from "../components/Money";
import PageHeader from "../components/PageHeader";
import { ErrorState, Skeleton } from "../components/States";
import { qty } from "../money";
import DownloadButton from "./DownloadButton";
import { InvoiceStatus, SupportLine } from "./InvoicesPage";
import { pDate } from "./portalFormat";

type Line = PortalInvoiceDetail["lines"][number];

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

export default function InvoicePage() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ["portal", "invoice", id], queryFn: () => api<PortalInvoiceDetail>(`/portal/invoices/${id}`) });
  const i = q.data;
  const back = <Link className="text-blue-700 hover:underline" to="/portal/invoices">← Invoices</Link>;
  if (q.error) return <><PageHeader title="Invoice" breadcrumb={back} /><ErrorState error={q.error} onRetry={() => q.refetch()} /></>;
  if (!i) return <><PageHeader title="Invoice" breadcrumb={back} /><Skeleton lines={5} /></>;
  const lines: Line[] = i.lines;
  return (
    <div className="space-y-4">
      <PageHeader
        title={`Invoice ${i.number}`}
        breadcrumb={back}
        actions={<DownloadButton url={`/api/v1/portal/invoices/${i.id}/pdf`} filename={`${i.number}.pdf`} label="Download PDF" />}
      />
      <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-surface p-4 text-sm sm:grid-cols-4">
        <Fact label="Status"><InvoiceStatus i={i} /></Fact>
        <Fact label="Date">{pDate(i.invoice_date)}</Fact>
        <Fact label="Due">{pDate(i.due_date)}</Fact>
        <Fact label="Balance due"><Money cents={i.balance_cents} className="text-left" /></Fact>
      </dl>
      {i.payments.length > 0 && (
        <section aria-labelledby="payments-h">
          <h2 id="payments-h" className="mb-1 text-sm font-semibold">Payments received</h2>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-surface text-sm">
            {i.payments.map((p, n) => (
              <li key={n} className="flex items-center justify-between px-3 py-2">
                <span>{pDate(p.received_on)}</span>
                <Money cents={p.amount_cents} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <DataTable
        caption="Invoice lines"
        rows={lines}
        rowKey={(l) => `${l.description}-${l.unit_price_cents}-${l.quantity}`}
        columns={[
          { key: "description", header: "Description", cell: (l) => l.description },
          { key: "quantity", header: "Quantity", numeric: true, cell: (l) => qty(l.quantity) },
          { key: "unit", header: "Unit price", numeric: true, cell: (l) => <Money cents={l.unit_price_cents} /> },
          { key: "amount", header: "Amount", numeric: true, cell: (l) => <Money cents={l.amount_cents} /> },
        ]}
      />
      <dl className="ml-auto w-full max-w-xs text-sm">
        <div className="flex justify-between px-3 py-1"><dt className="text-slate-500">Tax</dt><dd><Money cents={i.tax_cents} /></dd></div>
        <div className="flex justify-between border-t border-slate-300 px-3 py-1 font-semibold"><dt>Total</dt><dd><Money cents={i.total_cents} /></dd></div>
      </dl>
      <SupportLine lead="Questions about this invoice?" />
    </div>
  );
}
