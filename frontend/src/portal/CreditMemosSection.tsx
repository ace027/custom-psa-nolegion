import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { PortalCreditMemo, api } from "../api";
import Money from "../components/Money";
import { ErrorState } from "../components/States";
import { money } from "../money";
import DownloadButton from "./DownloadButton";
import { pDate } from "./portalFormat";

/** The client's credit memos, under the invoices. Hidden for the many clients that have none. */
export default function CreditMemosSection() {
  const q = useQuery({ queryKey: ["portal", "credit-memos"], queryFn: () => api<PortalCreditMemo[]>("/portal/credit-memos") });
  if (!q.error && !q.data?.length) return null;
  return (
    <section aria-labelledby="credit-memos-h" className="mt-6">
      <h2 id="credit-memos-h" className="mb-2 font-semibold">Credit memos</h2>
      {q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <ul className="space-y-2">
          {q.data?.map((m) => (
            <li key={m.id} className="rounded-xl border border-slate-200 bg-surface p-3 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p><b>{m.number}</b> <span className="text-slate-500">{pDate(m.memo_date)}</span></p>
                  <p>{m.reason}</p>
                </div>
                <Money cents={m.total_cents} className="font-semibold" />
              </div>
              <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
                <ul className="text-slate-600">
                  {m.applied_to.map((a, n) => (
                    <li key={n}>{money(a.amount_cents)} applied to <Link className="text-blue-700 hover:underline" to={`/portal/invoices/${a.invoice_id}`}>{a.invoice_number}</Link></li>
                  ))}
                  {m.remaining_cents > 0 && <li>{money(m.remaining_cents)} credit remaining</li>}
                </ul>
                <DownloadButton url={`/api/v1/portal/credit-memos/${m.id}/pdf`} filename={`${m.number}.pdf`} label={`Download ${m.number}`} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
