import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { RenewalReminder, crmApi } from "../../api";
import { can, useMe } from "../../auth";
import DataTable, { Column } from "../../components/DataTable";
import PageHeader from "../../components/PageHeader";
import { EmptyState } from "../../components/States";
import StatusBadge from "../../components/StatusBadge";
import { useToast } from "../../components/Toast";
import { ErrorMsg } from "../../ui";
import { clientRoute } from "../../clientScope";
import { DropMenu, SALES_TABS, fmtDay } from "./Sales";

/** Whole days from today (local) to an ISO date; negative when past. */
export function daysLeft(iso: string, now = new Date()): number {
  const [y, m, d] = iso.split("-").map(Number);
  const end = Date.UTC(y, m - 1, d);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((end - today) / 86_400_000);
}

export const useOpenRenewals = (enabled = true) =>
  useQuery({
    queryKey: ["crm", "renewals", "open"],
    enabled,
    queryFn: async () => (await crmApi.renewals("open")).sort((a, b) => a.due_on.localeCompare(b.due_on)),
  });

const plural = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
/** "in 12 days", "today", "ended 3 days ago". */
const endsIn = (d: number) => (d < 0 ? `ended ${plural(-d)} ago` : d === 0 ? "today" : `in ${plural(d)}`);

export default function Renewals() {
  const { data: me } = useMe();
  const write = can(me, "crm:write");
  const qc = useQueryClient();
  const toast = useToast();
  const q = useOpenRenewals();
  const refresh = () => qc.invalidateQueries({ queryKey: ["crm"] });
  const dismiss = useMutation({
    mutationFn: (r: RenewalReminder) => crmApi.dismissRenewal(r.id),
    onSuccess: async (_x, r) => {
      await refresh();
      toast({
        message: `Renewal reminder for ${r.organization_name} dismissed`,
        undo: () => crmApi.reopenRenewal(r.id).then(refresh, (e: Error) => toast({ message: `Could not undo: ${e.message}` })),
      });
    },
  });
  const cols: Column<RenewalReminder>[] = [
    { key: "client", header: "Client", cell: (r) => <Link className="text-blue-700 hover:underline" to={clientRoute(r.organization_id)}>{r.organization_name}</Link> },
    { key: "agreement", header: "Agreement", cell: (r) => r.agreement_name },
    { key: "ends", header: "Ends", cell: (r) => fmtDay(r.due_on) },
    {
      key: "endsin",
      header: "Ends in",
      cell: (r) => {
        const d = daysLeft(r.due_on);
        return (
          <span className="inline-flex items-center gap-2">
            {endsIn(d)}
            {d < 0 ? <StatusBadge tone="danger">Ended</StatusBadge> : d <= 30 ? <StatusBadge tone="warning">Within 30 days</StatusBadge> : null}
          </span>
        );
      },
    },
    {
      key: "opp",
      header: "Opportunity",
      cell: (r) => r.opportunity_id ? <Link className="text-blue-700 hover:underline" to={`/crm/opportunities/${r.opportunity_id}`}>Renewal opportunity</Link> : <span className="text-slate-500">None</span>,
    },
  ];
  if (write)
    cols.push({
      key: "actions",
      header: "Actions",
      numeric: true,
      cell: (r) => (
        <DropMenu ariaLabel={`Actions for ${r.agreement_name}`} disabled={dismiss.isPending} items={[{ label: "Dismiss", onSelect: () => dismiss.mutate(r) }]}>
          <span aria-hidden="true">⋯</span>
        </DropMenu>
      ),
    });
  return (
    <div className="space-y-3">
      <PageHeader title="Renewals" tabs={SALES_TABS} />
      <ErrorMsg error={q.error ?? dismiss.error} />
      {!q.error && <DataTable
        caption="Open renewal reminders"
        columns={cols}
        rows={q.data ?? []}
        rowKey={(r) => r.id}
        loading={q.isLoading}
        empty={<EmptyState message="No renewals are due. Reminders appear before an agreement ends." />}
      />}
    </div>
  );
}
