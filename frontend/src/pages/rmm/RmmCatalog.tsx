import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import PageHeader from "../../components/PageHeader";
import { EmptyState, ErrorState, Skeleton } from "../../components/States";
import { rmmGet, rmmPutBytes } from "../../rmm/api";
import { platformLabel } from "../../rmm/definition";
import RmmErrorBanner, { isRmmError } from "../../rmm/RmmErrorBanner";
import type { CatalogItem, RmmCatalogEntry } from "../../rmm/types";
import { Button, ErrorMsg, Field, inputCls } from "../../ui";

const KEY = ["rmm", "catalog"];
export const CATALOG_TABS = [
  { label: "Signed actions", to: "/rmm/admin/catalog" },
  { label: "Drafts", to: "/rmm/admin/catalog/drafts" },
];
export const NewActionLink = () => (
  <Link to="/rmm/admin/catalog/drafts/new" className="rounded-lg bg-blue-600 px-3 py-1.5 text-center text-sm font-medium text-on-accent hover:bg-blue-700">New action</Link>
);

export default function RmmCatalog() {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const q = useQuery({ queryKey: KEY, queryFn: () => rmmGet<CatalogItem[]>("catalog") });
  const upload = useMutation({
    mutationFn: (f: File) => rmmPutBytes<RmmCatalogEntry>("catalog", f),
    onSuccess: () => { setFile(null); setInputKey((k) => k + 1); qc.invalidateQueries({ queryKey: KEY }); },
  });
  // Grouped by capability, as the action picker groups them.
  const groups = useMemo(() => {
    const m = new Map<string, CatalogItem[]>();
    for (const c of q.data ?? []) m.set(c.capability, [...(m.get(c.capability) ?? []), c]);
    return [...m.entries()];
  }, [q.data]);
  const r = upload.data;

  return (
    <div className="space-y-3">
      <PageHeader title="Action catalog" subtitle="Signed action definitions technicians can run on devices" tabs={CATALOG_TABS} actions={<NewActionLink />} />
      <RmmErrorBanner error={q.error ?? upload.error} />
      <form
        className="space-y-3 rounded-lg border border-slate-200 bg-surface p-3"
        aria-label="Upload a definition"
        onSubmit={(e) => { e.preventDefault(); if (file) upload.mutate(file); }}
      >
        <Field label="Signed definition file" hint="The signed envelope exactly as produced by the signing tool.">
          <input key={inputKey} type="file" className={inputCls} onChange={(e) => { upload.reset(); setFile(e.target.files?.[0] ?? null); }} />
        </Field>
        {upload.error && !isRmmError(upload.error) && <ErrorMsg error={upload.error} />}
        {r && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{r.new ? `Stored ${r.id} v${r.version}` : `${r.id} v${r.version} was already stored`}</p>}
        <Button type="submit" variant="secondary" disabled={!file || upload.isPending}>{upload.isPending ? "Uploading…" : "Upload"}</Button>
      </form>
      {q.error && !isRmmError(q.error) ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : q.isLoading ? (
        <Skeleton />
      ) : groups.length === 0 ? (
        <EmptyState message={q.error ? "The catalog could not be loaded." : "The catalog is empty. Upload a signed definition above."} />
      ) : (
        groups.map(([cap, list]) => (
          <section key={cap} aria-label={cap} className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-700">{cap}</h2>
            <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-surface text-sm">
              {list.map((c) => (
                <li key={c.content_id} className="flex flex-wrap justify-between gap-2 px-3 py-2">
                  <span className="font-medium">{c.title}</span>
                  <span className="flex gap-3 text-slate-600">
                    v{c.version} · {c.capability}{!!c.platforms?.length && ` · ${c.platforms.map(platformLabel).join(", ")}`}
                    <Link className="text-blue-700 hover:underline" aria-label={`Write a new version of ${c.title}`} to={`/rmm/admin/catalog/drafts/new?from=${c.content_id}`}>New version</Link>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
