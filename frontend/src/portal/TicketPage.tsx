import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormEvent, Fragment, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PortalTicketDetail, api } from "../api";
import PageHeader from "../components/PageHeader";
import { ErrorState, Skeleton } from "../components/States";
import StatusBadge from "../components/StatusBadge";
import { useToast } from "../components/Toast";
import { Button, Card, Field, inputCls } from "../ui";
import { AttachControl, AttachmentList } from "./PortalAttachments";
import { pDateTime, pRelative } from "./portalFormat";
import { clientStatus, isDone } from "./TicketsPage";

type Note = PortalTicketDetail["notes"][number];
const authorLabel = (n: Note) => (n.from_you ? "You" : n.from_support ? `${n.author.split(" ")[0]} (Support team)` : "A colleague");
const hasValue = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== "";

export default function TicketPage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const showToast = useToast();
  const q = useQuery({ queryKey: ["portal", "ticket", id], queryFn: () => api<PortalTicketDetail>(`/portal/tickets/${id}`) });
  const [body, setBody] = useState("");
  const [empty, setEmpty] = useState(false);
  const [fresh, setFresh] = useState<number | null>(null);
  const reply = useMutation({
    mutationFn: () => api<PortalTicketDetail>(`/portal/tickets/${id}/reply`, { method: "POST", json: { body } }),
    onSuccess: (d) => {
      setBody("");
      setFresh(d.notes.at(-1)?.id ?? null);
      showToast({ message: "Reply sent" });
      qc.setQueryData(["portal", "ticket", id], d);
      qc.invalidateQueries({ queryKey: ["portal", "tickets"] });
    },
  });
  const t = q.data;
  const s = t && clientStatus(t);
  const fields = t?.custom_fields?.filter((f) => hasValue(f.value)) ?? [];
  return (
    <div className="space-y-4">
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.isLoading && <Skeleton lines={4} />}
      {t && s && (
        <>
          <PageHeader
            breadcrumb={<Link className="text-blue-700 hover:underline" to="/portal/tickets">← All tickets</Link>}
            title={<>#{t.number} {t.subject} <StatusBadge tone={s.tone}>{s.label}</StatusBadge></>}
            subtitle={<span title={pDateTime(t.updated_at)}>Updated {pRelative(t.updated_at)}</span>}
          />
          {fields.length > 0 && (
            <Card title="Details">
              <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
                {fields.map((f) => (
                  <Fragment key={f.name}>
                    <dt className="text-slate-500">{f.name}</dt>
                    <dd>{typeof f.value === "boolean" ? (f.value ? "Yes" : "No") : String(f.value)}</dd>
                  </Fragment>
                ))}
              </dl>
            </Card>
          )}
          {t.description && <Card title="Original request"><p className="whitespace-pre-wrap text-sm">{t.description}</p></Card>}
          {t.notes.map((n) => (
            <div key={n.id} className={`rounded-lg border p-3 text-sm ${n.from_support ? "border-blue-200 bg-blue-50" : "border-slate-200 bg-surface"} ${n.id === fresh ? "ring-2 ring-blue-400" : ""}`}>
              <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-semibold text-slate-700">{authorLabel(n)}</span>
                {n.from_support && <StatusBadge tone="info">from support</StatusBadge>}
                <span>{pDateTime(n.created_at)}</span>
              </div>
              <p className="whitespace-pre-wrap">{n.body}</p>
            </div>
          ))}
          <form
            noValidate
            className="space-y-3 rounded-lg border border-slate-200 bg-surface p-3"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (!body.trim()) return setEmpty(true);
              reply.mutate();
            }}
          >
            <Field label="Add a reply" error={empty && !body.trim() ? "Write a message before sending." : undefined} hint={isDone(t.status) ? "Replying reopens this ticket." : undefined}>
              <textarea className={inputCls} rows={4} maxLength={10000} value={body} onChange={(e) => { setBody(e.target.value); setEmpty(false); }} />
            </Field>
            <AttachControl ticketId={t.id} />
            <Button type="submit" disabled={reply.isPending}>{reply.isPending ? "Sending…" : "Send reply"}</Button>
            {reply.isError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">We could not send your request. Check your connection and try again.</p>}
          </form>
          <AttachmentList ticketId={t.id} />
        </>
      )}
    </div>
  );
}
