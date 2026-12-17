import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { HuduArticles, api } from "../api";
import { Skeleton } from "../components/States";
import { fmtDate } from "../format";
import { Card, ErrorMsg } from "../ui";

const muted = "text-sm text-slate-500";

const ext = "text-blue-700 hover:underline";

/** Related Hudu articles for a ticket or a client (pass one of ticketId / organizationId). */
export default function HuduArticlesCard({ ticketId, organizationId, isAdmin }: { ticketId?: number; organizationId?: number; isAdmin: boolean }) {
  const path = ticketId !== undefined ? `/tickets/${ticketId}/hudu-articles` : `/organizations/${organizationId}/hudu-articles`;
  const q = useQuery({ queryKey: ["hudu-articles", path], queryFn: () => api<HuduArticles>(path) });
  const d = q.data;
  // Not connected: techs cannot act on it, so they see nothing; admins get one line.
  if (d && !d.configured && !isAdmin) return null;
  const search = d?.hudu_url ? (
    <a className={ext} href={d.hudu_url} target="_blank" rel="noopener noreferrer">{organizationId !== undefined ? "Open in Hudu ↗" : "Search Hudu ↗"}</a>
  ) : null;
  return (
    <Card title="Hudu articles" actions={organizationId !== undefined && d?.configured ? search : undefined}>
      <ErrorMsg error={q.error ?? (d?.error ? `Could not reach Hudu: ${d.error}` : null)} />
      {q.isLoading && <Skeleton lines={2} />}
      {d && !d.configured && (
        <p className={muted}>
          <Link className={ext} to="/admin/integrations">Connect Hudu on the Integrations page</Link> to see related articles
        </p>
      )}
      {d?.configured && !d.error && d.articles.length === 0 && (
        <p className={muted}>No related articles.{d.hudu_url && <> <a className={ext} href={d.hudu_url} target="_blank" rel="noopener noreferrer">Search Hudu ↗</a></>}</p>
      )}
      <ul className="divide-y divide-slate-100 text-sm">
        {d?.articles.slice(0, 5).map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-2 py-2">
            <a className="font-medium text-blue-700 hover:underline" href={a.url} target="_blank" rel="noopener noreferrer">{a.title}</a>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${a.scope === "client" ? "bg-blue-100 text-blue-800" : "bg-slate-100 text-slate-600"}`}>
              {a.scope === "client" ? "Client" : "Global"}
            </span>
            {a.updated_at && <span className="text-slate-500">Updated {fmtDate(a.updated_at)}</span>}
          </li>
        ))}
      </ul>
    </Card>
  );
}
