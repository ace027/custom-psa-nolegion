import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { PortalMe } from "../api";
import PageHeader from "../components/PageHeader";
import { EmptyState, ErrorState, Skeleton } from "../components/States";
import { Card } from "../ui";
import { PortalAppointment, fetchPortalAppointments, splitAppointments } from "./appointments";
import { pTimeRange, zoneNote } from "./portalFormat";

function Group({ title, rows, zone }: { title: string; rows: PortalAppointment[]; zone: string }) {
  return (
    <Card title={title}>
      <ul className="divide-y divide-slate-100 text-sm">
        {rows.map((a) => (
          <li key={a.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-x-4">
            <div>
              <div className="font-medium">{pTimeRange(a.starts_at, a.ends_at, zone)}{zoneNote(zone)}</div>
              {a.tech_first_name && <div className="text-slate-500">Technician: {a.tech_first_name}</div>}
            </div>
            <Link className="min-h-11 py-2 text-blue-700 hover:underline sm:min-h-0 sm:py-0" to={`/portal/tickets/${a.ticket_id}`}>
              {a.ticket_number != null ? `#${a.ticket_number} ` : ""}{a.ticket_subject ?? "Ticket"}
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function AppointmentsPage({ me }: { me: PortalMe }) {
  const q = useQuery({ queryKey: ["portal", "appointments"], queryFn: fetchPortalAppointments });
  const { upcoming, past } = splitAppointments(q.data ?? []);
  return (
    <div className="space-y-4">
      <PageHeader title="Appointments" />
      {q.isLoading && <Skeleton />}
      <ErrorState error={q.error} onRetry={() => q.refetch()} />
      {q.data && q.data.length === 0 && (
        <EmptyState
          message="No visits are booked. When a technician is scheduled for one of your tickets, it appears here."
          action={<Link className="text-blue-700 underline" to="/portal/tickets">Open a ticket</Link>}
        />
      )}
      {upcoming.length > 0 && <Group title="Upcoming" rows={upcoming} zone={me.timezone} />}
      {past.length > 0 && <Group title="Past 30 days" rows={past} zone={me.timezone} />}
    </div>
  );
}
