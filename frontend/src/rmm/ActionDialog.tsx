import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { api, ApiError } from "../api";
import { can, useMe } from "../auth";
import StatusBadge from "../components/StatusBadge";
import { Button, ErrorMsg, Field, fmt, inputCls } from "../ui";
import { rmmGet, rmmPost } from "./api";
import { platformLabel, scriptsOf, toDefinition, whatItDoes } from "./definition";
import RmmErrorBanner, { isRmmError } from "./RmmErrorBanner";
import type { CatalogItem, CatalogParam, ExecuteResponse, PreviewResponse } from "./types";

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), pre[tabindex]";

export type ActionTarget =
  | { mode: "device"; agentId: string }
  | { mode: "bulk"; clientId: string; deviceIds: string[] }
  | { mode: "ticket"; ticketId: number | string };

/** What onDone receives: {cmd_id} (device), the execute response (bulk) or the run row (ticket). */
export type ActionResult = Record<string, unknown>;
type Values = Record<string, string | boolean>;

/** Inline error for one param, or undefined when its value is acceptable. */
function paramError(p: CatalogParam, v: string | boolean | undefined): string | undefined {
  if (p.kind === "bool") return undefined;
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return p.required ? `${p.name} is required.` : undefined;
  if (p.kind === "int") {
    if (!/^-?\d+$/.test(s)) return "Enter a whole number.";
    const n = Number(s);
    if ((p.min != null && n < p.min) || (p.max != null && n > p.max)) return `Enter a number from ${p.min ?? "any"} to ${p.max ?? "any"}.`;
  }
  return undefined;
}

/** The params object sent to the RMM: empty optional values are left out. */
function buildParams(item: CatalogItem, values: Values): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const p of item.params) {
    const v = values[p.name];
    if (p.kind === "bool") out[p.name] = v === true;
    else if (typeof v === "string" && v.trim()) out[p.name] = p.kind === "int" ? Number(v) : v;
  }
  return out;
}

// Only a bulk execute can fail on an expired preview; elsewhere a 409/422 is a plain error to show.
const isExpired = (e: unknown) => e instanceof ApiError && (e.status === 409 || e.status === 422) && !isRmmError(e);

export default function ActionDialog({ onDone, onClose, ...target }: ActionTarget & { onDone: (result: ActionResult) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const skippedId = useId();
  const [contentId, setContentId] = useState("");
  const [values, setValues] = useState<Values>({});
  const [submitted, setSubmitted] = useState(false);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [result, setResult] = useState<ExecuteResponse | null>(null);

  const catalog = useQuery({ queryKey: ["rmm", "catalog"], queryFn: () => rmmGet<CatalogItem[]>("catalog") });
  // The RMM runs "patch" actions only from a schedule and refuses them here.
  // A script runs with full rights, so it takes the permission of a full-access shell. The server checks it too.
  const { data: me } = useMe();
  const scripts = can(me, "rmm:shell_system");
  const items = useMemo(() => (catalog.data ?? []).filter((c) => c.capability !== "patch" && (scripts || c.capability !== "script")), [catalog.data, scripts]);
  const item = items.find((c) => c.content_id === contentId);
  // Nobody runs a script they could not read first.
  const isScript = item?.capability === "script";
  const signed = useQuery({
    queryKey: ["rmm", "definition", contentId],
    queryFn: () => rmmGet<{ definition: unknown }>(`catalog/${encodeURIComponent(contentId)}`),
    enabled: isScript,
    staleTime: Infinity, // a signed definition never changes
  });
  const definition = isScript && signed.data ? toDefinition(signed.data.definition) : null;
  const unread = isScript && !definition?.steps.length;
  const groups = useMemo(() => {
    const m = new Map<string, CatalogItem[]>();
    for (const c of items) m.set(c.capability, [...(m.get(c.capability) ?? []), c]);
    return [...m.entries()];
  }, [items]);
  const errors = Object.fromEntries((item?.params ?? []).map((p) => [p.name, paramError(p, values[p.name])]));
  const invalid = Object.values(errors).some(Boolean);

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => back?.focus?.();
  }, []);
  // The form renders only once the catalog arrives, so move focus to its first control then.
  useEffect(() => {
    if (catalog.isSuccess) ref.current?.querySelector<HTMLElement>("select, input")?.focus();
  }, [catalog.isSuccess]);

  // The form (and its focused button) unmounts on success; keep focus in the dialog so Escape and Tab still work.
  useEffect(() => {
    if (result) ref.current?.focus();
  }, [result]);

  const body = () => ({ definition_content_id: item!.content_id, params: buildParams(item!, values) });
  const bulkBody = () => ({ client_id: (target as { clientId: string }).clientId, device_ids: (target as { deviceIds: string[] }).deviceIds, ...body() });

  const run = useMutation({
    mutationFn: async (): Promise<ActionResult> => {
      if (target.mode === "device") return rmmPost<ActionResult>(`agents/${encodeURIComponent(target.agentId)}/actions`, body());
      if (target.mode === "ticket") return api<ActionResult>(`/tickets/${target.ticketId}/rmm-runs`, { method: "POST", json: body() });
      return rmmPost<ActionResult>("bulk-actions", { ...bulkBody(), confirmation_token: preview!.confirmation_token });
    },
    onSuccess: (r) => {
      if (target.mode === "bulk") setResult(r as unknown as ExecuteResponse);
      onDone(r);
    },
  });
  const previewMut = useMutation({
    mutationFn: () => rmmPost<PreviewResponse>("bulk-actions/preview", bulkBody()),
    onSuccess: (p) => { run.reset(); setPreview(p); },
  });

  const edit = (fn: () => void) => { fn(); setPreview(null); run.reset(); previewMut.reset(); };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== "Tab" || !ref.current) return;
    const els = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const [first, last] = [els[0], els[els.length - 1]];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!item || invalid || unread) return;
    if (target.mode === "bulk") previewMut.mutate();
    else run.mutate();
  };

  const isOverCap = !!preview && (preview.count > preview.cap || preview.count === 0);
  const err = run.error ?? previewMut.error;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 sm:grid sm:place-items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        className="h-full w-full overflow-y-auto bg-surface p-5 sm:h-auto sm:max-h-[90vh] sm:max-w-lg sm:rounded-xl sm:border sm:border-slate-200 sm:shadow-card"
      >
        <h2 id={titleId} className="mb-3 text-lg font-semibold">{target.mode === "bulk" ? `Run action on ${target.deviceIds.length} devices` : "Run action"}</h2>
        {result ? (
          <div className="space-y-3">
            <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">
              Started on {result.count} {result.count === 1 ? "device" : "devices"}. Bulk id {result.bulk_id}.
            </p>
            <div className="flex justify-end"><Button type="button" onClick={onClose}>Close</Button></div>
          </div>
        ) : (
          <form className="space-y-3" noValidate onSubmit={submit}>
            {catalog.isLoading ? (
              <p role="status" className="text-sm text-slate-500">Loading actions…</p>
            ) : catalog.error ? (
              <>
                <RmmErrorBanner error={catalog.error} />
                {!isRmmError(catalog.error) && <ErrorMsg error={catalog.error} />}
              </>
            ) : items.length === 0 ? (
              <p className="text-sm text-slate-500">No actions in the catalog</p>
            ) : (
              <>
                <Field label="Action" required error={submitted && !item && "Choose an action."}>
                  <select className={inputCls} value={contentId} onChange={(e) => edit(() => { setContentId(e.target.value); setValues({}); setSubmitted(false); })}>
                    <option value="">Select…</option>
                    {groups.map(([cap, list]) => (
                      <optgroup key={cap} label={cap}>
                        {list.map((c) => <option key={c.content_id} value={c.content_id}>{c.title}</option>)}
                      </optgroup>
                    ))}
                  </select>
                </Field>
                {item && (
                  <>
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      <b className="font-medium">{item.title}</b>
                      <span className="text-slate-500">{item.capability}</span>
                      {!!item.platforms?.length && <span className="text-slate-500">Runs on {item.platforms.map(platformLabel).join(", ")}</span>}
                      {item.reversible && <StatusBadge tone="info">Reversible</StatusBadge>}
                    </p>
                    <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
                      <h3 className="font-medium">What this does</h3>
                      <p className={`whitespace-pre-line break-words ${whatItDoes(item) ? "" : "text-slate-500"}`}>{whatItDoes(item) ?? "No description"}</p>
                    </div>
                    {isScript && (signed.isLoading ? (
                      <p role="status" className="text-sm text-slate-500">Loading the script…</p>
                    ) : unread ? (
                      <div className="space-y-2">
                        <RmmErrorBanner error={signed.error} />
                        <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                          The script could not be loaded, so it cannot be run. <button type="button" className="font-medium text-blue-700 underline" onClick={() => signed.refetch()}>Try again</button>
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2 text-sm">
                        <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">This action runs with full rights on the device. Read the script before you run it.</p>
                        {scriptsOf(definition!).map((s) => (
                          <div key={s.label}>
                            <h3 className="font-medium">Script: {s.label}</h3>
                            <pre tabIndex={0} role="region" aria-label={`Script: ${s.label}`} className="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs [overflow-wrap:anywhere]">{s.text}</pre>
                          </div>
                        ))}
                      </div>
                    ))}
                    {item.params.map((p) => {
                      const v = values[p.name];
                      const set = (nv: string | boolean) => edit(() => setValues({ ...values, [p.name]: nv }));
                      const fieldError = submitted ? errors[p.name] : undefined;
                      const hint = p.kind === "int" && (p.min != null || p.max != null) ? `From ${p.min ?? "any"} to ${p.max ?? "any"}` : undefined;
                      return (
                        <Field key={p.name} label={p.name} required={p.required && p.kind !== "bool"} error={fieldError} hint={hint}>
                          {p.kind === "bool" ? (
                            <input type="checkbox" checked={v === true} onChange={(ev) => set(ev.target.checked)} />
                          ) : p.kind === "enum" ? (
                            <select className={inputCls} value={typeof v === "string" ? v : ""} onChange={(ev) => set(ev.target.value)}>
                              <option value="">Select…</option>
                              {(p.enum_values ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
                            </select>
                          ) : (
                            <input
                              className={inputCls}
                              type={p.kind === "int" ? "number" : "text"}
                              step={p.kind === "int" ? 1 : undefined}
                              maxLength={p.kind === "string" ? (p.max_len ?? undefined) : undefined}
                              value={typeof v === "string" ? v : ""}
                              onChange={(ev) => set(ev.target.value)}
                            />
                          )}
                        </Field>
                      );
                    })}
                  </>
                )}
                {preview && (
                  <div className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
                    <p>
                      <b className="font-medium">{preview.count}</b> of at most <b className="font-medium">{preview.cap}</b> devices. Preview expires {fmt(preview.expires_at)}.
                    </p>
                    {preview.count > preview.cap && <p role="alert" className="text-red-700">This is more than the cap of {preview.cap}. Select fewer devices.</p>}
                    {preview.count === 0 && <p role="alert" className="text-red-700">No devices match.</p>}
                    <ul className="max-h-40 overflow-y-auto text-slate-700">
                      {preview.devices.map((d) => <li key={d.device_id}>{d.hostname}</li>)}
                    </ul>
                    {!!preview.skipped?.length && (
                      <div className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
                        <p id={skippedId} className="font-medium">{preview.skipped.length === 1 ? "1 device is" : `${preview.skipped.length} devices are`} left out</p>
                        <ul aria-labelledby={skippedId} className="max-h-40 overflow-y-auto">
                          {preview.skipped.map((d) => <li key={d.device_id}>{d.hostname}: {d.reason}</li>)}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
            <RmmErrorBanner error={err} />
            {target.mode === "bulk" && isExpired(run.error) && (
              <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                The preview expired or no longer matches. <button type="button" className="font-medium text-blue-700 underline" onClick={() => edit(() => undefined)}>Preview again</button>
              </p>
            )}
            {err && !isRmmError(err) && !(target.mode === "bulk" && isExpired(run.error)) && <ErrorMsg error={err} />}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
              {target.mode === "bulk" ? (
                preview ? (
                  <Button type="button" disabled={isOverCap || unread || run.isPending} onClick={() => run.mutate()}>Run on {preview.count} devices</Button>
                ) : (
                  <Button type="submit" disabled={!item || unread || previewMut.isPending}>Preview</Button>
                )
              ) : (
                <Button type="submit" disabled={!item || unread || run.isPending}>Run action</Button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
