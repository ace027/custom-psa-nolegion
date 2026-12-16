import { useQuery } from "@tanstack/react-query";
import { procurement } from "../api";
import { Skeleton } from "../components/States";
import { fmtDate } from "../format";
import { ErrorMsg, Card } from "../ui";
import { useClientScope } from "../clientScope";
import { ITEM_STATUS_LABEL } from "./procurement/Inventory";


export default function OrgInventoryCard() {
  const { orgId } = useClientScope();
  const q = useQuery({ queryKey: ["procurement", "org-inventory", orgId], enabled: orgId !== null, queryFn: () => procurement.orgInventory(orgId!) });
  const rows = q.data ?? [];
  return (
    <Card title="Hardware and inventory">
      <ErrorMsg error={q.error} />
      {q.isLoading && <Skeleton />}
      {q.data && rows.length === 0 && <p className="text-sm text-slate-500">No hardware delivered or reserved for this client.</p>}
      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Client inventory</caption>
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th scope="col" className="py-1.5">Item</th><th scope="col">Serial</th><th scope="col">Status</th>
                <th scope="col">Delivered</th><th scope="col">Asset</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((i) => (
                <tr key={i.id} className="border-b border-slate-100">
                  <td className="py-1.5">{i.description}{i.quantity > 1 ? ` × ${i.quantity}` : ""}</td>
                  <td className="break-all">{i.serial_number ?? "—"}</td>
                  <td>{ITEM_STATUS_LABEL[i.status]}</td>
                  <td>{i.delivered_on ? fmtDate(`${i.delivered_on}T12:00:00`) : "—"}</td>
                  <td>{i.asset_id ? `Asset record #${i.asset_id}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
