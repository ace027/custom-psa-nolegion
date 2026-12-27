import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import DataTable, { Column } from "../../components/DataTable";
import FilterBar from "../../components/FilterBar";
import PageHeader from "../../components/PageHeader";
import { EmptyState, ErrorState } from "../../components/States";
import StatusBadge from "../../components/StatusBadge";
import useUrlState from "../../components/useUrlState";
import { fmtDateTime, fmtRelative } from "../../format";
import { getTechnicians, rmmGet } from "../../rmm/api";
import { DRAFT_STATE } from "../../rmm/definition";
import RmmErrorBanner, { isRmmError } from "../../rmm/RmmErrorBanner";
import type { ActionDraftItem, DraftState } from "../../rmm/types";
import { inputCls } from "../../ui";
import { CATALOG_TABS, NewActionLink } from "./RmmCatalog";

export default function RmmDrafts() {
  const [filters, setFilters, reset] = useUrlState({ state: "" });
  const q = useQuery({ queryKey: ["rmm", "drafts"], queryFn: () => rmmGet<ActionDraftItem[]>("catalog/drafts") });
  const people = useQuery({ queryKey: ["rmm", "technicians"], queryFn: getTechnicians, staleTime: 300_000 });
  const name = (id: string) => people.data?.find((p) => p.id === id)?.name ?? id;
  const rows = (q.data ?? []).filter((d) => !filters.state || d.state === filters.state);
  const columns: Column<ActionDraftItem>[] = [
    { key: "title", header: "Action", cell: (d) => <Link className="font-medium text-blue-700 hover:underline" title={d.title} to={`/rmm/admin/catalog/drafts/${d.id}`}>{d.title || "Untitled"}</Link> },
    { key: "id", header: "Id", cell: (d) => d.action_id || "—" },
    { key: "state", header: "State", cell: (d) => <StatusBadge tone={DRAFT_STATE[d.state].tone}>{DRAFT_STATE[d.state].label}</StatusBadge> },
    { key: "version", header: "Version", numeric: true, cell: (d) => d.version ?? "—" },
    { key: "author", header: "Author", cell: (d) => name(d.author) },
    { key: "updated", header: "Changed", cell: (d) => <span title={`${fmtDateTime(d.updated_at)} by ${name(d.updated_by)}`}>{fmtRelative(d.updated_at)}</span> },
    { key: "reason", header: "Rejected because", cell: (d) => d.reject_reason ?? "—" },
  ];
  return (
    <div className="space-y-3">
      <PageHeader title="Action catalog" subtitle="Actions being written or waiting for a signature" tabs={CATALOG_TABS} actions={<NewActionLink />} />
      <RmmErrorBanner error={q.error} />
      <FilterBar activeCount={filters.state ? 1 : 0} onReset={reset}>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">State</span>
          <select className={inputCls} value={filters.state} onChange={(e) => setFilters({ state: e.target.value })}>
            <option value="">All</option>
            {(Object.keys(DRAFT_STATE) as DraftState[]).map((s) => <option key={s} value={s}>{DRAFT_STATE[s].label}</option>)}
          </select>
        </label>
      </FilterBar>
      {q.error ? (
        isRmmError(q.error) ? null : <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <DataTable
          caption="Action drafts"
          columns={columns}
          rows={rows}
          rowKey={(d) => d.id}
          loading={q.isLoading}
          empty={filters.state ? "No drafts in this state." : <EmptyState message="No drafts yet." action={<NewActionLink />} />}
        />
      )}
    </div>
  );
}
