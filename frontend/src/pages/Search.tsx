import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { SearchHit, api } from "../api";
import { clientRoute } from "../clientScope";
import PageHeader from "../components/PageHeader";
import { EmptyState, ErrorState, Skeleton } from "../components/States";
import StatusBadge, { Tone } from "../components/StatusBadge";
import useUrlState from "../components/useUrlState";
import { Field, inputCls } from "../ui";

type Hit = SearchHit & { status?: string | null; client_name?: string | null; assignee_name?: string | null; detail?: string | null };
type Result = { q: string; hits: Hit[]; capped?: Record<string, boolean> };

const GROUPS: { kind: SearchHit["kind"]; label: string }[] = [
  { kind: "ticket", label: "Tickets" },
  { kind: "organization", label: "Clients" },
  { kind: "contact", label: "Contacts" },
  { kind: "asset", label: "Devices" },
];
const PAUSE_MS = 600;

function href(h: Hit): string {
  if (h.kind === "ticket") return `/tickets/${h.id}`;
  return clientRoute(h.organization_id ?? h.id);
}

// Open statuses are info, waiting is warning, resolved and closed are neutral.
function tone(status: string): Tone {
  if (status === "resolved" || status === "closed") return "neutral";
  return status.includes("waiting") ? "warning" : "info";
}

function context(h: Hit): string {
  const parts = h.kind === "ticket" ? [h.client_name, h.assignee_name] : [h.client_name, h.detail, h.subtitle];
  return parts.filter(Boolean).join(" · ");
}

export default function Search() {
  const [{ q: urlQ }, set] = useUrlState({ q: "" });
  const [text, setText] = useState(urlQ);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pushed = useRef(urlQ);
  const q = urlQ.trim();
  // The request waits for a pause in typing; Enter sends it at once.
  const [term, setTerm] = useState(q);
  useEffect(() => {
    const id = setTimeout(() => setTerm(q), 300);
    return () => clearTimeout(id);
  }, [q]);

  // History is replaced while typing; one entry is pushed on a pause or Enter.
  const push = (value: string) => {
    clearTimeout(timer.current);
    if (value.trim() === "" || value === pushed.current) return;
    pushed.current = value;
    set({ q: value }, { replace: false });
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  // Back/forward or a link changes the URL under us: show it in the box and let Enter push it again.
  useEffect(() => {
    if (urlQ === text) return; // our own typing
    pushed.current = urlQ;
    setText(urlQ);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlQ]);

  const res = useQuery({
    queryKey: ["search", term],
    enabled: term.length >= 2,
    queryFn: () => api<Result>(`/search?q=${encodeURIComponent(term)}`),
  });
  const hits = res.data?.hits ?? [];
  return (
    <div className="space-y-4">
      <PageHeader title="Search" breadcrumb={<Link to="/" className="hover:underline">Service desk</Link>} />
      <div className="max-w-md">
        <Field label="Tickets, clients, contacts and devices">
          <input
            className={inputCls}
            autoFocus
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              set({ q: e.target.value });
              clearTimeout(timer.current);
              timer.current = setTimeout(() => push(e.target.value), PAUSE_MS);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              setTerm(text.trim());
              push(text);
            }}
          />
        </Field>
      </div>
      {q.length > 0 && q.length < 2 && <p className="text-sm text-slate-500">Type at least 2 characters.</p>}
      {res.isLoading && <Skeleton />}
      <ErrorState error={res.error} onRetry={() => res.refetch()} />
      {res.data && hits.length === 0 && <EmptyState message={`Nothing found for “${q}”.`} />}
      {GROUPS.map(({ kind, label }) => {
        const rows = hits.filter((h) => h.kind === kind);
        if (rows.length === 0) return null;
        return (
          <section key={kind} className="rounded-lg border border-slate-200 bg-surface p-4">
            <h2 className="mb-2 font-semibold">
              {label} ({rows.length})
            </h2>
            <ul className="divide-y divide-slate-100 text-sm">
              {rows.map((h) => (
                <li key={h.id} className="py-1.5">
                  <div className="flex items-center gap-2">
                    <Link to={href(h)} className="font-medium text-blue-700 hover:underline">{h.title}</Link>
                    {h.kind === "ticket" && h.status && <StatusBadge tone={tone(h.status)}>{h.status.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}</StatusBadge>}
                  </div>
                  {context(h) && <p className="text-slate-500">{context(h)}</p>}
                </li>
              ))}
            </ul>
            {res.data?.capped?.[kind] && <p className="mt-2 text-xs text-slate-500">Showing the first {rows.length}. Refine your search to narrow it down.</p>}
          </section>
        );
      })}
    </div>
  );
}
