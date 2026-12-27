import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { PortalQuote, api } from "../api";
import DataTable from "../components/DataTable";
import Money from "../components/Money";
import PageHeader from "../components/PageHeader";
import { EmptyState, ErrorState } from "../components/States";
import StatusBadge, { Tone } from "../components/StatusBadge";
import { pDate } from "./portalFormat";

const LABEL: Record<PortalQuote["status"], string> = { open: "Waiting for you", expired: "Expired", signed: "Signed", accepted: "Accepted", declined: "Declined", withdrawn: "Withdrawn" };
const TONE: Record<PortalQuote["status"], Tone> = { open: "warning", expired: "neutral", signed: "success", accepted: "success", declined: "neutral", withdrawn: "neutral" };

export const ProposalStatus = ({ status }: { status: PortalQuote["status"] }) => <StatusBadge tone={TONE[status]}>{LABEL[status]}</StatusBadge>;

export default function ProposalsPage() {
  const q = useQuery({ queryKey: ["portal", "quotes"], queryFn: () => api<PortalQuote[]>("/portal/quotes") });
  return (
    <>
      <PageHeader title="Proposals" />
      {q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <DataTable
          caption="Proposals"
          loading={q.isLoading}
          rows={q.data ?? []}
          rowKey={(p) => p.id}
          empty={<EmptyState message="No proposals yet. Ones we send you appear here to read and sign." />}
          columns={[
            { key: "number", header: "Proposal", cell: (p) => <Link className="text-blue-700 hover:underline" to={`/portal/quotes/${p.id}`}>{p.number}</Link> },
            { key: "status", header: "Status", cell: (p) => <ProposalStatus status={p.status} /> },
            { key: "price", header: "Per month", numeric: true, cell: (p) => <Money cents={p.price_cents} /> },
            { key: "valid", header: "Valid until", cell: (p) => (p.valid_until ? pDate(p.valid_until) : "—") },
          ]}
        />
      )}
    </>
  );
}
