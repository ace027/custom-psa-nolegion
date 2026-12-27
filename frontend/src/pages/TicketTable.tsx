import { useState } from "react";
import { Link } from "react-router-dom";
import { STATUS_LABEL, Ticket, TicketListLink } from "../api";
import DataTable, { Column, Sort } from "../components/DataTable";
import { EmptyState, Skeleton } from "../components/States";
import StatusBadge, { ticketStatusTone } from "../components/StatusBadge";
import { SlaBadge } from "../ui";
import usePhone from "../components/usePhone";

interface Props {
  tickets: Ticket[];
  empty?: string;
  loading?: boolean;
  /** Sorting and selection are opt-in; the dashboard uses the plain table. */
  sort?: Sort;
  onSort?: (next: Sort) => void;
  selected?: Set<number>;
  onToggle?: (id: number) => void;
  onToggleAll?: (on: boolean) => void;
  /** Defaults to on when `selected` and `onToggle` are given. */
  selectable?: boolean;
  hideAssignee?: boolean;
}

const statusBadge = (t: Ticket) => <StatusBadge tone={ticketStatusTone(t.status)}>{t.status_name ?? STATUS_LABEL[t.status]}</StatusBadge>;

function Client({ t }: { t: Ticket }) {
  if (!t.needs_triage) return <>{t.organization_name}</>;
  return (
    <span className="inline-flex items-center gap-2">
      {t.requester_email ?? "Unmatched sender"}
      <StatusBadge tone="warning">Needs triage</StatusBadge>
    </span>
  );
}

const isOpen = (l: TicketListLink) => l.status !== "resolved" && l.status !== "closed";
const LINK_LABEL: Record<Exclude<TicketListLink["relation"], "child">, string> = {
  parent: "Child of", duplicate_of: "Duplicate of", has_duplicate: "Has duplicate", related: "Related to",
};

/** The ticket's links in one line: each other ticket by number, and children rolled up to a count.
 * `plain` leaves out the links, which are too small to tap on a phone. */
function Links({ t, plain }: { t: Ticket; plain?: boolean }) {
  const links = t.links ?? [];
  if (links.length === 0) return null;
  const children = links.filter((l) => l.relation === "child");
  const open = children.filter(isOpen).length;
  const groups = (Object.keys(LINK_LABEL) as (keyof typeof LINK_LABEL)[])
    .map((relation) => ({ relation, items: links.filter((l) => l.relation === relation) }))
    .filter((g) => g.items.length > 0);
  return (
    <span className={`flex gap-x-3 text-slate-500 ${plain ? "flex-wrap text-xs" : "whitespace-nowrap"}`}>
      {groups.map((g) => (
        <span key={g.relation}>
          {LINK_LABEL[g.relation]}{" "}
          {g.items.map((l, i) => (
            <span key={l.ticket_id}>
              {i > 0 && ", "}
              {plain ? `#${l.number}` : <Link to={`/tickets/${l.ticket_id}`} title={`${l.subject} (${l.status_name})`} className="text-blue-700 hover:underline">#{l.number}</Link>}
            </span>
          ))}
        </span>
      ))}
      {children.length > 0 && (
        <span title={children.map((l) => `#${l.number} ${l.subject} (${l.status_name})`).join("\n")}>
          {children.length} {children.length === 1 ? "child ticket" : "child tickets"}, {open === 0 ? "all done" : `${open} open`}
        </span>
      )}
    </span>
  );
}

export default function TicketTable({
  tickets, empty = "No tickets.", loading, sort, onSort, selected, onToggle, onToggleAll, selectable, hideAssignee,
}: Props) {
  const phone = usePhone();
  const [selecting, setSelecting] = useState(false);
  const canSelect = (selectable ?? (!!selected && !!onToggle)) && !!selected && !!onToggle;
  const showBoxes = canSelect && (!phone || selecting);
  const allOn = canSelect && tickets.length > 0 && tickets.every((t) => selected.has(t.id));
  const box = (t: Ticket) => (
    <input
      type="checkbox"
      className={phone ? "h-11 w-11" : ""}
      aria-label={`Select ticket ${t.number}`}
      checked={selected!.has(t.id)}
      onChange={() => onToggle!(t.id)}
    />
  );

  const columns: Column<Ticket>[] = [
    ...(showBoxes && !phone ? [{ key: "select", header: "Select", cell: box } as Column<Ticket>] : []),
    { key: "number", header: "#", sortable: true, cell: (t) => t.number },
    { key: "subject", header: "Subject", cell: (t) => <Link to={`/tickets/${t.id}`} className="font-medium text-blue-700 hover:underline">{t.subject}</Link> },
    { key: "client", header: "Client", cell: (t) => <Client t={t} /> },
    { key: "priority", header: "Priority", sortable: true, cell: (t) => t.priority_name },
    { key: "status", header: "Status", cell: statusBadge },
    ...(hideAssignee ? [] : [{ key: "assignee", header: "Assignee", cell: (t: Ticket) => t.assignee_name ?? <span className="text-slate-500">unassigned</span> }]),
    ...(tickets.some((t) => t.links?.length) ? [{ key: "links", header: "Linked tickets", cell: (t: Ticket) => <Links t={t} /> }] : []),
    { key: "due", header: "SLA due", sortable: true, cell: (t) => <SlaBadge state={t.sla_state} /> },
  ];

  const selectAll = canSelect && showBoxes && tickets.length > 0 && (
    <label className={`flex items-center gap-2 pb-2 text-sm ${phone ? "min-h-11" : ""}`}>
      <input type="checkbox" className={phone ? "h-11 w-11" : ""} aria-label="Select all tickets" checked={allOn} onChange={(e) => onToggleAll?.(e.target.checked)} />
      Select all
    </label>
  );

  if (!phone) {
    return (
      <>
        {selectAll}
        <DataTable columns={columns} rows={tickets} sort={sort} onSort={onSort} loading={loading} empty={empty} rowKey={(t) => t.id} caption="Tickets" />
      </>
    );
  }
  if (loading) return <Skeleton lines={5} />;
  if (tickets.length === 0) return <EmptyState message={empty} />;
  return (
    <div>
      {canSelect && (
        <div className="flex items-center justify-between pb-2">
          <button type="button" className="min-h-11 rounded-lg border border-slate-300 bg-surface px-3 text-sm font-medium" onClick={() => setSelecting(!selecting)}>
            {selecting ? "Done" : "Select"}
          </button>
          {selectAll}
        </div>
      )}
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-surface">
        {tickets.map((t) => (
          <li key={t.id} className="flex items-center gap-3 p-3">
            {showBoxes && box(t)}
            <div className="min-w-0 flex-1">
              <Link to={`/tickets/${t.id}`} className="block truncate font-medium text-blue-700 hover:underline">
                #{t.number} · {t.subject}
              </Link>
              <p className="flex flex-wrap items-center gap-x-1 text-sm text-slate-500">
                <Client t={t} /> · {t.priority_name} · {statusBadge(t)}
              </p>
              <Links t={t} plain />
            </div>
            <SlaBadge state={t.sla_state} />
          </li>
        ))}
      </ul>
    </div>
  );
}
