import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ApiError } from "../../api";
import ConfirmInline from "../../components/ConfirmInline";
import PageHeader from "../../components/PageHeader";
import { ErrorState, Skeleton } from "../../components/States";
import StatusBadge from "../../components/StatusBadge";
import { rmmDelete, rmmGet, rmmPost, rmmPut } from "../../rmm/api";
import { AUTONOMY_LABEL, blankDefinition, cleaned, DRAFT_STATE, forNewDraft, platformLabel, problems, setParam, STAGES, toDefinition } from "../../rmm/definition";
import NumberInput from "../../rmm/NumberInput";
import ParamEditor from "../../rmm/ParamEditor";
import RmmErrorBanner, { isRmmError } from "../../rmm/RmmErrorBanner";
import SigningPanel from "../../rmm/SigningPanel";
import StepEditor from "../../rmm/StepEditor";
import type { ActionBlockList, ActionDefinition, ActionDraft } from "../../rmm/types";
import { Button, ErrorMsg, Field, inputCls } from "../../ui";

const LIST = "/rmm/admin/catalog/drafts";

/** Writes one action. The RMM keeps the draft; the PSA stores nothing and never sees a signing key. */
export default function RmmDraft() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const from = id ? null : params.get("from");
  return <Editor key={id ?? `new:${from}`} id={id} from={from} />;
}

function Editor({ id, from }: { id?: string; from: string | null }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const key = ["rmm", "draft", id];
  // Unsaved changes and the revision they started from: a refetch never overwrites them, and the
  // RMM refuses to save them over someone else's newer revision.
  const [edit, setEdit] = useState<{ definition: ActionDefinition; revision?: number } | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const platformsId = useId();

  const blocks = useQuery({ queryKey: ["rmm", "catalog-blocks"], queryFn: () => rmmGet<ActionBlockList>("catalog/blocks"), staleTime: 300_000 });
  const draftQ = useQuery({ queryKey: key, queryFn: () => rmmGet<ActionDraft>(`catalog/drafts/${encodeURIComponent(id!)}`), enabled: !!id });
  const fromQ = useQuery({
    queryKey: ["rmm", "definition", from],
    queryFn: () => rmmGet<{ definition: unknown }>(`catalog/${encodeURIComponent(from!)}`),
    enabled: !!from,
    staleTime: Infinity, // a signed definition never changes
  });
  const draft = draftQ.data;
  const editable = !draft || draft.state === "draft";
  const dirty = !!edit && editable;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const stored = (d: ActionDraft) => {
    qc.setQueryData(["rmm", "draft", d.id], d);
    qc.invalidateQueries({ queryKey: ["rmm", "drafts"] });
    setEdit(null);
  };
  const put = (e: NonNullable<typeof edit>) => rmmPut<ActionDraft>(`catalog/drafts/${id}`, { definition: cleaned(e.definition), revision: e.revision });
  const save = useMutation({
    mutationFn: (d: ActionDefinition) => (id ? put(edit!) : rmmPost<ActionDraft>("catalog/drafts", { definition: cleaned(d) })),
    onSuccess: (d) => {
      stored(d);
      if (!id) nav(`${LIST}/${d.id}`, { replace: true });
    },
  });
  const submit = useMutation({
    mutationFn: async () => {
      let d = draft!;
      if (edit) {
        d = await put(edit);
        stored(d); // saved even if the RMM then refuses to submit it
      }
      return rmmPost<ActionDraft>(`catalog/drafts/${id}/submit`, { revision: d.revision });
    },
    onSuccess: (d) => { setShowErrors(false); stored(d); },
  });
  const remove = useMutation({
    mutationFn: () => rmmDelete(`catalog/drafts/${id}`),
    onSuccess: () => {
      qc.removeQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ["rmm", "drafts"] });
      nav(LIST, { replace: true });
    },
  });
  const busy = save.isPending || submit.isPending || remove.isPending;

  // What the RMM says about the saved draft, once per revision.
  const check = useQuery({
    queryKey: ["rmm", "draft-check", id, draft?.revision],
    queryFn: () => rmmPost<{ ok: boolean; errors: { message: string }[] }>(`catalog/drafts/${id}/validate`),
    enabled: draft?.state === "draft" && !busy,
    staleTime: Infinity,
    retry: false,
  });

  const crumb = <Link to={LIST} className="hover:underline">← Drafts</Link>;
  const loadError = blocks.error ?? draftQ.error ?? fromQ.error;
  if (loadError && (!blocks.data || (id && !draft) || (from && !fromQ.data)))
    return (
      <div className="space-y-3">
        <PageHeader title="Action" breadcrumb={crumb} />
        <RmmErrorBanner error={loadError} />
        {!isRmmError(loadError) && <ErrorState error={loadError} onRetry={() => [blocks, draftQ, fromQ].forEach((q) => q.error && q.refetch())} />}
      </div>
    );
  if (!blocks.data || (id && !draft) || (from && !fromQ.data))
    return <div className="space-y-3"><PageHeader title="Action" breadcrumb={crumb} /><Skeleton lines={6} /></div>;

  const list = blocks.data;
  const def = dirty ? edit!.definition : draft ? toDefinition(draft.definition) : forNewDraft(from ? toDefinition(fromQ.data!.definition) : blankDefinition(), list);
  const chosen = def.platforms ?? [];
  const platforms = list.platforms && [...new Set([...list.platforms, ...chosen])];
  const change = (definition: ActionDefinition) => {
    save.reset();
    submit.reset();
    setEdit({ definition, revision: edit?.revision ?? draft?.revision });
  };
  const set = (patch: Partial<ActionDefinition>) => change({ ...def, ...patch });
  const found = problems(def, list);
  const errors = showErrors && editable ? found : {};
  const count = Object.keys(errors).length;
  const error = save.error ?? submit.error ?? remove.error;
  const conflict = error instanceof ApiError && error.status === 409 && !isRmmError(error);
  const off = list.capabilities.find((c) => c.name === def.capability)?.enabled === false;
  const submitForSigning = () => {
    setShowErrors(true);
    if (Object.keys(found).length === 0) submit.mutate();
  };
  const reload = () => {
    save.reset();
    submit.reset();
    remove.reset();
    setEdit(null);
    draftQ.refetch();
  };

  return (
    <div className="space-y-3">
      <PageHeader
        title={def.title || (id ? "Untitled action" : "New action")}
        subtitle={draft && <><StatusBadge tone={DRAFT_STATE[draft.state].tone}>{DRAFT_STATE[draft.state].label}</StatusBadge>{draft.version != null && ` Version ${draft.version}`}</>}
        breadcrumb={crumb}
      />
      {draft?.reject_reason && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Rejected: {draft.reject_reason}</p>}
      {draft?.state === "submitted" && <SigningPanel draft={draft} onChanged={(d) => (d ? stored(d) : (draftQ.refetch(), qc.invalidateQueries({ queryKey: ["rmm", "drafts"] })))} />}
      {draft?.state === "published" && (
        <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">
          Signed and in the catalog. A signed action never changes: <Link className="font-medium text-blue-700 underline" to={`${LIST}/new?from=${draft.content_id}`}>write a new version</Link>.
        </p>
      )}
      <form
        noValidate
        className="space-y-3"
        onSubmit={(e) => { e.preventDefault(); save.mutate(def); }}
      >
        <fieldset disabled={!editable || busy} className="min-w-0 space-y-3">
          <section aria-label="Details" className="grid gap-3 rounded-xl border border-slate-200 bg-surface p-4 sm:grid-cols-2">
            <Field label="Title" required error={errors.title} hint="What technicians see when they pick an action.">
              <input className={inputCls} maxLength={128} value={def.title} onChange={(e) => set({ title: e.target.value })} />
            </Field>
            <Field label="Action id" required error={errors.id} hint="Versions of one action share its id, for example printing.spooler-restart.">
              <input className={inputCls} value={def.id} onChange={(e) => set({ id: e.target.value })} />
            </Field>
            {(list.limits.max_description != null || def.description) && (
              <div className="sm:col-span-2">
                <Field label="What it does" error={errors.description} hint="Technicians read this before they run it. Say what it deletes, stops or resets. Without it they see &quot;No description&quot;.">
                  <textarea className={inputCls} rows={4} value={def.description ?? ""} onChange={(e) => set({ description: e.target.value })} />
                </Field>
              </div>
            )}
            <Field label="Group" required error={errors.capability} hint={off ? "Devices refuse this group: it is off in the RMM's trust manifest." : "Decides which blocks the steps can use."}>
              <select className={inputCls} value={def.capability} onChange={(e) => set({ capability: e.target.value })}>
                <option value="">Select…</option>
                {def.capability && !list.capabilities.some((c) => c.name === def.capability) && <option value={def.capability}>{def.capability} (not available)</option>}
                {list.capabilities.map((c) => <option key={c.name} value={c.name}>{c.name}{c.enabled ? "" : " (off)"}</option>)}
              </select>
            </Field>
            <Field label="Time limit (seconds)" required error={errors.timeout_s}>
              <NumberInput value={def.timeout_s} onChange={(timeout_s) => set({ timeout_s })} />
            </Field>
            <Field label="Oldest agent version" required error={errors.min_agent_version} hint={list.limits.lowest_min_agent_version && `${list.limits.lowest_min_agent_version} or later. Devices with an older agent cannot run the action.`}>
              <input className={inputCls} value={def.min_agent_version} onChange={(e) => set({ min_agent_version: e.target.value })} />
            </Field>
            {platforms && (
              <fieldset aria-describedby={platformsId} className="min-w-0 text-sm">
                <legend className="font-medium">Runs on <span aria-hidden="true" className="text-red-600">*</span></legend>
                <div className="flex flex-wrap gap-x-4">
                  {platforms.map((p) => (
                    <label key={p} className="flex min-h-11 items-center gap-2 sm:min-h-9">
                      <input type="checkbox" checked={chosen.includes(p)} onChange={(e) => set({ platforms: platforms.filter((x) => (x === p ? e.target.checked : chosen.includes(x))) })} />
                      {platformLabel(p)}
                    </label>
                  ))}
                </div>
                <p id={platformsId} className={errors.platforms ? "text-xs text-red-700" : "text-xs text-slate-500"}>{errors.platforms ?? "Other devices are refused before anything is sent to them."}</p>
              </fieldset>
            )}
            <Field label="Can be undone" hint="Yes only if the undo steps put everything back. Nothing checks this for you.">
              <select className={inputCls} value={String(def.reversible)} onChange={(e) => set({ reversible: e.target.value === "true" })}>
                <option value="true">Yes</option>
                <option value="false">No</option>
              </select>
            </Field>
            <Field label="What AI may do with it" error={errors.max_autonomy} hint="Stored with the action. The RMM does not use it yet.">
              <select className={inputCls} value={def.max_autonomy} onChange={(e) => set({ max_autonomy: Number(e.target.value) })}>
                {AUTONOMY_LABEL.map((text, n) => <option key={n} value={n}>{text}</option>)}
                {!AUTONOMY_LABEL[def.max_autonomy] && <option value={def.max_autonomy}>Level {def.max_autonomy}</option>}
              </select>
            </Field>
          </section>
          <ParamEditor
            params={def.params}
            limits={list.limits}
            errors={errors}
            readOnly={!editable}
            onChange={(i, p) => change(setParam(def, i, p))}
            onAdd={() => set({ params: [...def.params, { name: "", kind: "string", required: true, enum_values: [], max_len: null, min: null, max: null }] })}
            onRemove={(i) => set({ params: def.params.filter((_, j) => j !== i) })}
          />
          {STAGES.map((s) => (
            <StepEditor key={s.key} stage={s.key} definition={def} list={list} errors={errors} readOnly={!editable} onChange={(steps) => set({ [s.key]: steps })} />
          ))}
        </fieldset>
        <RmmErrorBanner error={error} />
        {error && !isRmmError(error) && <ErrorMsg error={error} />}
        {conflict && <Button type="button" variant="secondary" onClick={reload}>Drop my changes and load the saved draft</Button>}
        {editable && (
          <>
            {count > 0 ? (
              <p role="alert" className="text-sm text-red-700">Fix {count === 1 ? "the marked field" : `the ${count} marked fields`} before you submit.</p>
            ) : dirty ? (
              <p role="status" className="text-sm text-slate-600">You have unsaved changes.</p>
            ) : (
              id && check.data && <p role="status" className="text-sm text-slate-600">{check.data.ok ? "Saved. Ready to submit." : `Saved. Before you can submit: ${check.data.errors.map((x) => x.message).join(" ")}`}</p>
            )}
            {deleting ? (
              <ConfirmInline danger prompt={`Delete the draft ${def.title || "without a title"}? This cannot be undone.`} confirmLabel="Delete draft" onConfirm={() => remove.mutate()} onCancel={() => setDeleting(false)} />
            ) : (
              <div className="flex flex-col gap-2 sm:flex-row">
                {id ? (
                  <>
                    <Button type="button" className="min-h-11 sm:min-h-0" disabled={busy} onClick={submitForSigning}>{submit.isPending ? "Submitting…" : "Submit for signing"}</Button>
                    <Button type="submit" variant="secondary" className="min-h-11 sm:min-h-0" disabled={busy || !dirty} title={dirty ? undefined : "Nothing to save"}>{save.isPending ? "Saving…" : "Save draft"}</Button>
                    <Button type="button" variant="danger" className="min-h-11 sm:min-h-0" disabled={busy} onClick={() => setDeleting(true)}>Delete draft</Button>
                  </>
                ) : (
                  <Button type="submit" className="min-h-11 sm:min-h-0" disabled={busy}>{save.isPending ? "Saving…" : "Save draft"}</Button>
                )}
              </div>
            )}
          </>
        )}
      </form>
    </div>
  );
}
