import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AgingRow, reportsApi } from "../../api";
import { can, useMe } from "../../auth";
import DataTable, { Column } from "../../components/DataTable";
import Money from "../../components/Money";
import { fmtDate } from "../../format";
import ReportLayout, { STICKY } from "./ReportLayout";

type Row = AgingRow & { isTotal?: boolean };

export default function AgingReport() {
  const q = useQuery({ queryKey: ["report", "aging"], queryFn: reportsApi.aging, placeholderData: keepPreviousData });
  const d = q.data;
  const { data: me } = useMe();
  const bold = (x: Row) => (x.isTotal ? "font-semibold" : "");
  const money = (key: keyof AgingRow, header: string): Column<Row> => ({ key, header, numeric: true, cell: (x) => <Money cents={x[key] as number} className={bold(x)} /> });
  const cols: Column<Row>[] = [
    { key: "client", header: "Client", className: STICKY, cell: (x) => <span className={bold(x)}>{x.organization_name}</span> },
    money("current_cents", "Current"),
    money("d1_30_cents", "1–30 days"),
    money("d31_60_cents", "31–60 days"),
    money("d61_90_cents", "61–90 days"),
    money("d90_plus_cents", "90+ days"),
    { key: "total", header: "Total open", numeric: true, cell: (x) => <Money cents={x.total_open_cents} className="font-semibold" /> },
    money("credit_cents", "Credit"),
    { key: "invoices", header: "Invoices", numeric: true, cell: (x) => x.open_invoice_count },
    { key: "overdue", header: "Overdue", numeric: true, cell: (x) => x.overdue_invoice_count },
  ];
  const rows: Row[] = d && d.rows.length > 0 ? [...d.rows, { ...d.totals, organization_name: "Total", isTotal: true }] : [];
  return (
    <ReportLayout
      title="Aging report"
      subtitle={
        <>
          {d ? `As of ${fmtDate(`${d.as_of}T00:00:00`)}` : "As of today"}
          {can(me, "invoice:read") && (
            <>
              {" · "}
              <Link className="text-blue-700 underline hover:text-blue-900" to="/billing/receivables">Work these on Receivables</Link>
            </>
          )}
        </>
      }
      csv={reportsApi.csv("aging")}
      q={q}
      note="Always as of today; there is no date range. Buckets are days past due. Invoices counts open invoices; Overdue counts those past due."
    >
      {d && <DataTable columns={cols} rows={rows} rowKey={(x) => x.isTotal ? "total" : x.organization_id} caption="Receivables aging by client" empty="Nothing is owed." />}
    </ReportLayout>
  );
}
