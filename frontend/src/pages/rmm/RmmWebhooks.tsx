import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import ConfirmInline from "../../components/ConfirmInline";
import PageHeader from "../../components/PageHeader";
import { EmptyState, ErrorState, Skeleton } from "../../components/States";
import StatusBadge from "../../components/StatusBadge";
import { rmmDelete, rmmGet, rmmPost } from "../../rmm/api";
import RmmErrorBanner, { isRmmError } from "../../rmm/RmmErrorBanner";
import { RMM_WEBHOOK_EVENTS } from "../../rmm/types";
import type { RmmDeadLetter, RmmDeadLetterPage, RmmWebhook, RmmWebhookCreated } from "../../rmm/types";
import { Button, ErrorMsg, Field, fmt, inputCls } from "../../ui";

const LIMIT = "50";
const KEY = ["rmm", "webhooks"];

/** Banner for RMM codes, plain message for everything else (e.g. replaying an already replayed delivery). */
function Problem({ error }: { error: unknown }) {
  return (
    <>
      <RmmErrorBanner error={error} />
      {!!error && !isRmmError(error) && <ErrorMsg error={error} />}
    </>
  );
}

function SecretPanel({ title, secret, onDismiss }: { title: string; secret: string; onDismiss: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <section aria-label="Webhook secret" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
      <p className="text-sm font-medium text-amber-900">{title}</p>
      <p role="alert" className="text-sm text-amber-900">Shown once. Store it now.</p>
      <input readOnly aria-label="Signing secret" className={`${inputCls} font-mono`} value={secret} onFocus={(e) => e.currentTarget.select()} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => navigator.clipboard?.writeText(secret).then(() => setCopied(true), () => setCopied(false))}>{copied ? "Copied" : "Copy"}</Button>
        <Button type="button" variant="secondary" onClick={onDismiss}>Dismiss</Button>
      </div>
    </section>
  );
}

function CreateForm({ onCreated }: { onCreated: (r: RmmWebhookCreated) => void }) {
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const create = useMutation({
    gcTime: 0,
    mutationFn: () => rmmPost<RmmWebhookCreated>("webhooks", { url: url.trim(), event_types: events }),
    onSuccess: (r) => { setUrl(""); setEvents([]); setSubmitted(false); onCreated(r); },
  });
  const errors = {
    url: url.trim().startsWith("https://") ? undefined : "The URL must start with https://.",
    events: events.length > 0 ? undefined : "Choose at least one event type.",
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!errors.url && !errors.events) create.mutate();
  };
  return (
    <form noValidate onSubmit={submit} className="space-y-3 rounded-lg border border-slate-200 bg-surface p-3" aria-label="New webhook">
      <h2 className="text-base font-semibold">New webhook</h2>
      <Field label="URL" required error={submitted && errors.url} hint="Deliveries are signed with a secret shown once after creation.">
        <input className={inputCls} type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/hook" />
      </Field>
      <fieldset className="text-sm">
        <legend className="mb-1 font-medium text-slate-700">Event types <span aria-hidden="true">*</span></legend>
        <div className="grid gap-1 sm:grid-cols-2">
          {RMM_WEBHOOK_EVENTS.map((ev) => (
            <label key={ev} className="flex items-center gap-2">
              <input type="checkbox" checked={events.includes(ev)} onChange={(e) => setEvents(e.target.checked ? [...events, ev] : events.filter((x) => x !== ev))} />
              {ev}
            </label>
          ))}
        </div>
        {submitted && errors.events && <p role="alert" className="mt-1 text-xs text-red-700">{errors.events}</p>}
      </fieldset>
      <Problem error={create.error} />
      <Button type="submit" disabled={create.isPending}>Create webhook</Button>
    </form>
  );
}

function DeadLetters({ id }: { id: string }) {
  const qc = useQueryClient();
  const q = useInfiniteQuery({
    queryKey: [...KEY, id, "dead-letters"],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => rmmGet<RmmDeadLetterPage>(`webhooks/${id}/dead-letters`, { limit: LIMIT, before: pageParam }),
    getNextPageParam: (last) => last.next_before ?? undefined,
  });
  const replay = useMutation({
    mutationFn: (d: RmmDeadLetter) => rmmPost<void>(`webhooks/deliveries/${d.delivery_id}/replay`),
    onSuccess: () => qc.invalidateQueries({ queryKey: [...KEY, id, "dead-letters"] }),
  });
  const rows = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <div className="mt-2 space-y-2">
      <Problem error={q.error ?? replay.error} />
      {q.isLoading ? <p className="text-sm text-slate-500">Loading…</p> : rows.length === 0 && !q.error ? <p className="text-sm text-slate-600">No failed deliveries</p> : (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 text-sm">
          {rows.map((d) => (
            <li key={d.delivery_id} className="flex flex-wrap items-start gap-2 p-2">
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="font-medium">{d.event_type} <span className="font-normal text-slate-600">{d.resource_type} {d.resource_id}</span></p>
                <p className="text-xs text-slate-600">{d.attempts} attempts · last status {d.last_status ?? "none"} · {fmt(d.created_at)}</p>
                {d.last_error && <p className="break-words text-xs text-red-700">{d.last_error}</p>}
              </div>
              <Button type="button" variant="secondary" aria-label={`Replay ${d.event_type} ${d.resource_id}`} disabled={replay.isPending} onClick={() => replay.mutate(d)}>Replay</Button>
            </li>
          ))}
        </ul>
      )}
      {q.hasNextPage && (
        <Button type="button" variant="secondary" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>
          {q.isFetchingNextPage ? "Loading…" : "Load more"}
        </Button>
      )}
    </div>
  );
}

function WebhookCard({ w, secretOpen, onSecret }: { w: RmmWebhook; secretOpen: boolean; onSecret: (title: string, secret: string) => void }) {
  const qc = useQueryClient();
  const [showDead, setShowDead] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const rotate = useMutation({
    gcTime: 0,
    mutationFn: () => rmmPost<{ secret: string }>(`webhooks/${w.id}/rotate`),
    onSuccess: (r) => { onSecret(`New secret for ${w.url}`, r.secret); qc.invalidateQueries({ queryKey: KEY }); },
  });
  const del = useMutation({
    mutationFn: () => rmmDelete<void>(`webhooks/${w.id}`),
    onSuccess: () => { setConfirm(false); qc.invalidateQueries({ queryKey: KEY }); },
  });
  return (
    <li className="space-y-2 rounded-lg border border-slate-200 bg-surface p-3">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="break-all font-medium">{w.url}</p>
          <p className="text-sm text-slate-700">{w.event_types.join(", ")}</p>
          <p className="text-xs text-slate-600">
            {w.client_ids ? `${w.client_ids.length} linked ${w.client_ids.length === 1 ? "client" : "clients"}` : "All linked clients"}
            {" · "}Created {fmt(w.created_at)} by {w.created_by ?? "—"}
          </p>
          {w.has_prev_secret && <p className="text-xs text-slate-600">Old secret valid until {fmt(w.prev_expires_at)}</p>}
        </div>
        <StatusBadge tone={w.status === "active" ? "success" : "neutral"}>{w.status}</StatusBadge>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" aria-expanded={showDead} onClick={() => setShowDead(!showDead)}>Dead letters</Button>
        <Button type="button" variant="secondary" disabled={rotate.isPending || secretOpen} title={secretOpen ? "Dismiss the open secret first" : undefined} aria-label={`Rotate secret for ${w.url}`} onClick={() => rotate.mutate()}>Rotate secret</Button>
        <Button type="button" variant="danger" aria-label={`Delete ${w.url}`} onClick={() => setConfirm(true)}>Delete</Button>
      </div>
      <Problem error={rotate.error ?? del.error} />
      {confirm && (
        <ConfirmInline danger prompt={`Delete the webhook for ${w.url}? Deliveries stop and its dead letters are lost.`} confirmLabel="Delete webhook" onConfirm={() => del.mutate()} onCancel={() => setConfirm(false)} />
      )}
      {showDead && <DeadLetters id={w.id} />}
    </li>
  );
}

export default function RmmWebhooks() {
  const qc = useQueryClient();
  // The secret lives only in this state: it is never put in query data, the mutations use gcTime 0, and it goes away on dismiss.
  const [secret, setSecret] = useState<{ title: string; secret: string } | null>(null);
  const q = useQuery({ queryKey: KEY, queryFn: () => rmmGet<RmmWebhook[]>("webhooks") });
  const list = q.data ?? [];
  return (
    <div className="space-y-3">
      <PageHeader title="Webhooks" subtitle="Where the RMM sends signed event deliveries" />
      <RmmErrorBanner error={q.error} />
      {secret && <SecretPanel {...secret} onDismiss={() => setSecret(null)} />}
      <CreateForm onCreated={(r) => { setSecret({ title: `Secret for ${r.url}`, secret: r.secret }); qc.invalidateQueries({ queryKey: KEY }); }} />
      {q.error && !isRmmError(q.error) ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : q.isLoading ? (
        <Skeleton />
      ) : list.length === 0 && !q.error ? (
        <EmptyState message="No webhooks yet. Create one above." />
      ) : (
        <ul className="space-y-2" aria-label="Webhooks">
          {list.map((w) => <WebhookCard key={w.id} w={w} secretOpen={secret !== null}onSecret={(title, s) => setSecret({ title, secret: s })} />)}
        </ul>
      )}
    </div>
  );
}
