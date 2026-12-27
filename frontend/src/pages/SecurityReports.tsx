import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SecurityReport, api } from "../api";
import { can, useMe } from "../auth";
import DataTable, { Column } from "../components/DataTable";
import { ErrorState } from "../components/States";
import { useToast } from "../components/Toast";
import { fmtDateTime } from "../format";
import { Button, Card, ErrorMsg } from "../ui";

const columns: Column<SecurityReport>[] = [
  { key: "made", header: "Made", cell: (r) => fmtDateTime(r.created_at) },
  { key: "by", header: "Made by", cell: (r) => r.created_by_name ?? "Quarterly report" },
  { key: "score", header: "Score", numeric: true, cell: (r) => r.score ?? "—" },
  { key: "pdf", header: "File", cell: (r) => <a className="text-blue-700 hover:underline" aria-label={`Download the report of ${fmtDateTime(r.created_at)}`} href={`/api/v1/security/reports/${r.id}/pdf`}>Download PDF</a> },
];

/** The PDF reports made for one client. Each file stays as it was made. */
export default function SecurityReports({ orgId }: { orgId: number }) {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const key = ["security", "reports", orgId];
  const q = useQuery({ queryKey: key, queryFn: () => api<SecurityReport[]>(`/security/reports?organization_id=${orgId}`) });
  const make = useMutation({
    mutationFn: () => api<SecurityReport>("/security/reports", { method: "POST", json: { organization_id: orgId } }),
    onSuccess: () => {
      toast({ message: "Security report made" });
      return qc.invalidateQueries({ queryKey: key });
    },
  });
  return (
    <Card title="Reports" actions={can(me, "org:write") && <Button variant="secondary" disabled={make.isPending} onClick={() => make.mutate()}>{make.isPending ? "Making…" : "Make report"}</Button>}>
      <ErrorMsg error={make.error} />
      <p className="mb-2 text-sm text-slate-500">Clients whose security summary is published get one every quarter, and their allowed contacts see all reports listed here.</p>
      {q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <DataTable caption="Security reports" columns={columns} rows={q.data ?? []} rowKey={(r) => r.id} loading={q.isLoading} empty="No reports yet." />
      )}
    </Card>
  );
}
