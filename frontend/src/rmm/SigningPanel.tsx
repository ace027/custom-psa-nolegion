import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import ConfirmInline from "../components/ConfirmInline";
import FilePicker from "../components/FilePicker";
import { Button, ErrorMsg } from "../ui";
import { rmmGet, rmmPost, rmmPutBytes, saveFile } from "./api";
import RmmErrorBanner, { isRmmError } from "./RmmErrorBanner";
import type { ActionDraft, RmmCatalogEntry } from "./types";

/** A submitted draft: download the request, sign it on the admin's own computer, upload the result. */
export default function SigningPanel({ draft, onChanged }: { draft: ActionDraft; onChanged: (d?: ActionDraft) => void }) {
  const qc = useQueryClient();
  const commandRef = useRef<HTMLTextAreaElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState<"withdraw" | "reject" | null>(null);
  const [reason, setReason] = useState("");
  // The names end up in a command the admin pastes into a terminal: nothing but these characters.
  const base = `${draft.action_id.replace(/[^a-z0-9.-]/g, "_")}-v${draft.version}`;
  const command = `rmm-sign review --request ${base}.request.json --trust trust.json --backend card --out ${base}.env`;

  const download = useMutation({
    mutationFn: () => rmmGet<unknown>(`catalog/drafts/${draft.id}/signing-request`),
    onSuccess: (r) => saveFile(`${base}.request.json`, new Blob([JSON.stringify(r)], { type: "application/json" })),
  });
  const upload = useMutation({
    mutationFn: (f: File) => rmmPutBytes<RmmCatalogEntry>("catalog", f),
    onSuccess: () => {
      setFile(null);
      qc.invalidateQueries({ queryKey: ["rmm", "catalog"] });
      onChanged();
    },
  });
  const reopen = useMutation({
    mutationFn: (kind: "withdraw" | "reject") => rmmPost<ActionDraft>(`catalog/drafts/${draft.id}/${kind}`, kind === "reject" ? { reason: reason.trim() } : undefined),
    onSuccess: onChanged,
  });
  const copy = () => {
    const select = () => { commandRef.current?.focus(); commandRef.current?.select(); };
    if (!navigator.clipboard?.writeText) return select();
    navigator.clipboard.writeText(command).then(() => setCopied(true), select);
  };
  const error = download.error ?? upload.error ?? reopen.error;
  const other = upload.data && upload.data.content_id !== draft.content_id ? upload.data : null;

  return (
    <section aria-label="Sign and publish" className="space-y-4 rounded-xl border border-slate-200 bg-surface p-4 text-sm">
      <div>
        <h2 className="text-base font-semibold">Sign and publish version {draft.version}</h2>
        <p className="text-slate-500">It cannot run on any device until it is signed with your hardware key.</p>
      </div>
      <ol className="list-decimal space-y-4 pl-5">
        <li className="space-y-2">
          <p>Download the signing request.</p>
          <Button type="button" variant="secondary" className="min-h-11 w-full sm:min-h-0 sm:w-auto" disabled={download.isPending} onClick={() => download.mutate()}>
            {download.isPending ? "Preparing…" : "Download request"}
          </Button>
        </li>
        <li className="space-y-2">
          <p>
            On your own computer, run this where you saved it. Read the whole action it shows before you type yes. <code>trust.json</code> is the file you made once with <code>rmm-sign pin</code>.
          </p>
          <textarea ref={commandRef} readOnly rows={4} aria-label="Signing command" className="w-full rounded-lg border border-slate-300 bg-slate-50 p-2 font-mono text-xs" value={command} />
          <Button type="button" variant="secondary" className="min-h-11 w-full sm:min-h-0 sm:w-auto" onClick={copy}>{copied ? "Copied" : "Copy command"}</Button>
        </li>
        <li className="space-y-2">
          <p>Upload the signed file, <code>{base}.env</code>.</p>
          <FilePicker accept="" maxBytes={1024 * 1024} value={file} label="Choose signed file" onChange={(f) => { upload.reset(); setFile(f); }} />
          <Button type="button" className="min-h-11 w-full sm:min-h-0 sm:w-auto" disabled={!file || upload.isPending} title={file ? undefined : "Choose the signed file first"} onClick={() => file && upload.mutate(file)}>
            {upload.isPending ? "Publishing…" : "Publish"}
          </Button>
        </li>
      </ol>
      {other && (
        <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
          That file is {other.id} v{other.version} with other content, not this draft. {other.new ? "It is now in the catalog." : "It was already in the catalog."} This draft still needs its own signed file.
        </p>
      )}
      <RmmErrorBanner error={error} />
      {error && !isRmmError(error) && <ErrorMsg error={error} />}
      {asking ? (
        <ConfirmInline
          prompt={asking === "withdraw" ? `Take ${draft.action_id} v${draft.version} back for editing?` : `Reject ${draft.action_id} v${draft.version}?`}
          summary="It must be submitted and signed again. Do not upload a file already signed for it."
          confirmLabel={asking === "withdraw" ? "Take back" : "Reject"}
          danger={asking === "reject"}
          reason={asking === "reject" ? { label: "Reason", value: reason, onChange: setReason, required: true } : undefined}
          onConfirm={() => reopen.mutate(asking)}
          onCancel={() => setAsking(null)}
        />
      ) : (
        <div className="flex flex-col gap-2 border-t border-slate-200 pt-3 sm:flex-row">
          <Button type="button" variant="secondary" className="min-h-11 sm:min-h-0" onClick={() => { reopen.reset(); setAsking("withdraw"); }}>Take back for editing</Button>
          <Button type="button" variant="danger" className="min-h-11 sm:min-h-0" onClick={() => { reopen.reset(); setAsking("reject"); }}>Reject</Button>
        </div>
      )}
    </section>
  );
}
