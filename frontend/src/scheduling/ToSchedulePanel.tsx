import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api, type Page, type Ticket } from "../api";
import { EmptyState, ErrorState, Skeleton } from "../components/States";
import { Button, SlaBadge } from "../ui";

const LIMIT = 50;
const STORE_KEY = "dispatch.toSchedule.collapsed";
const PARAMS = new URLSearchParams({ unscheduled: "true", sort: "due", descending: "false", limit: String(LIMIT), offset: "0" });

const dueTime = (t: Ticket): number => (t.sla_resolution_due ? Date.parse(t.sla_resolution_due) : Infinity);
/** SLA due first (none last), then priority (rank 1 = most urgent). */
const bySlaThenPriority = (a: Ticket, b: Ticket): number => dueTime(a) - dueTime(b) || a.priority_rank - b.priority_rank;

function readCollapsed(): boolean {
  try { return localStorage.getItem(STORE_KEY) === "1"; } catch { return false; }
}

/** Open tickets still to schedule (unassigned, or no upcoming visit), beside the dispatch board on wide screens. */
export function ToSchedulePanel({ onBook }: { onBook(ticket: Ticket): void }) {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try { localStorage.setItem(STORE_KEY, next ? "1" : "0"); } catch { /* private mode: not remembered */ }
  };
  const list = useQuery({
    queryKey: ["tickets", "unscheduled"],
    queryFn: () => api<Page<Ticket>>(`/tickets?${PARAMS}`),
  });
  const items = list.data ? [...list.data.items].sort(bySlaThenPriority) : [];

  return (
    <aside aria-label="To schedule" className={`hidden shrink-0 rounded-xl border border-slate-200 bg-surface lg:block ${collapsed ? "" : "lg:w-80"}`}>
      <button type="button" aria-expanded={!collapsed} aria-controls="to-schedule-list" onClick={toggle}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-semibold">
        <span>To schedule{list.data ? ` (${list.data.total})` : ""}</span>
        <span aria-hidden>{collapsed ? "‹" : "›"}</span>
      </button>
      {!collapsed && (
        <div id="to-schedule-list" className="max-h-[70vh] overflow-y-auto border-t border-slate-200 px-3 py-2">
          {list.isLoading ? (
            <Skeleton />
          ) : list.error ? (
            <ErrorState error={list.error} onRetry={() => list.refetch()} />
          ) : items.length === 0 ? (
            <EmptyState message="Nothing to schedule" />
          ) : (
            <>
              <ul className="divide-y divide-slate-100">
                {items.map((t) => (
                  <li key={t.id} className="flex items-start justify-between gap-2 py-2 text-sm">
                    <div className="min-w-0 space-y-0.5">
                      <Link to={`/tickets/${t.id}`} className="block font-medium text-blue-700 hover:underline">#{t.number} {t.subject}</Link>
                      <p className="truncate text-xs text-slate-500">{t.organization_name ?? "No client"}</p>
                      <SlaBadge state={t.sla_state} />
                    </div>
                    <Button variant="secondary" aria-label={`Book #${t.number}`} onClick={() => onBook(t)}>Book</Button>
                  </li>
                ))}
              </ul>
              {list.data && list.data.total > items.length && (
                <Link to="/tickets?unscheduled=true" className="mt-2 block text-sm font-medium text-blue-700 hover:underline">
                  Showing {items.length} of {list.data.total}: see all in Tickets
                </Link>
              )}
            </>
          )}
        </div>
      )}
    </aside>
  );
}
