import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { PORTAL_MAX_UPLOAD_BYTES, PORTAL_UPLOAD_EXTENSIONS, PortalAttachment, api } from "../api";
import { scanBlock, scanPoll } from "../components/scanStatus";
import { Card, ErrorMsg } from "../ui";
import { DownloadStatus, useDownload } from "./ExportButton";
import { pDateTime } from "./portalFormat";

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ""));
    r.onerror = () => reject(new Error("Could not read that file"));
    r.readAsDataURL(file);
  });
}

export function checkFile(file: { name: string; size: number }): string | null {
  if (file.size > PORTAL_MAX_UPLOAD_BYTES) return "That file is larger than 10 MB.";
  const ext = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "";
  if (!PORTAL_UPLOAD_EXTENSIONS.includes(ext)) return "That file type is not allowed.";
  return null;
}

function AttachmentRow({ a }: { a: PortalAttachment }) {
  const d = useDownload("Download");
  const blocked = scanBlock(a.scan_status);
  return (
    <li className="py-1.5">
      <div className="flex items-center justify-between">
        {blocked ? <span>{a.filename}</span> : (
          <button type="button" className="text-blue-700 hover:underline disabled:opacity-60" disabled={d.busy} onClick={() => d.run(`/api/v1/portal/attachments/${a.id}/download`, a.filename)}>
            {d.busy ? "Downloading…" : a.filename}
          </button>
        )}
        <span className="text-slate-500">{Math.ceil(a.size_bytes / 1024)} KB · {pDateTime(a.created_at)}</span>
      </div>
      {blocked && <p className={a.scan_status === "pending" ? "text-slate-500" : "text-red-700"}>{blocked}</p>}
      <DownloadStatus error={d.error} />
    </li>
  );
}

const key = (ticketId: number) => ["portal", "attachments", ticketId];

/** Upload control that sits inside the reply box: a button, a status line and a 'Which files are allowed?' toggle. */
export function AttachControl({ ticketId }: { ticketId: number }) {
  const qc = useQueryClient();
  const [problem, setProblem] = useState<string | null>(null);
  const [showTypes, setShowTypes] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const content_base64 = await readBase64(file);
      return api<PortalAttachment>(`/portal/tickets/${ticketId}/attachments`, { method: "POST", json: { filename: file.name, content_base64 } });
    },
    // An upload reopens a waiting, resolved or closed ticket, so refresh its status too.
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: key(ticketId) });
      qc.invalidateQueries({ queryKey: ["portal", "ticket", ticketId] });
      qc.invalidateQueries({ queryKey: ["portal", "tickets"] });
    },
  });
  return (
    <div className="space-y-2">
      <input
        ref={input}
        type="file"
        className="sr-only"
        aria-label="Choose a file to attach"
        tabIndex={-1}
        disabled={upload.isPending}
        onChange={(e) => {
          const el = e.target;
          const file = el.files?.[0];
          upload.reset();
          if (!file) return;
          const bad = checkFile(file);
          setProblem(bad);
          if (!bad) upload.mutate(file);
          el.value = "";
        }}
      />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <button type="button" className="min-h-11 rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 sm:min-h-0" disabled={upload.isPending} onClick={() => input.current?.click()}>
          Attach a file (up to 10 MB)
        </button>
        <button type="button" className="text-blue-700 hover:underline" aria-expanded={showTypes} onClick={() => setShowTypes(!showTypes)}>
          Which files are allowed?
        </button>
      </div>
      {showTypes && <p className="text-sm text-slate-600">Allowed types: {PORTAL_UPLOAD_EXTENSIONS.join(", ")}.</p>}
      {upload.isPending && <p role="status" className="text-sm text-slate-600">Uploading…</p>}
      {upload.isSuccess && <p role="status" className="text-sm text-green-800">File attached.</p>}
      {problem && <p role="alert" className="text-sm text-red-700">{problem}</p>}
      <ErrorMsg error={upload.error} />
    </div>
  );
}

/** Files already on the ticket. */
export function AttachmentList({ ticketId }: { ticketId: number }) {
  const list = useQuery({ queryKey: key(ticketId), queryFn: () => api<PortalAttachment[]>(`/portal/tickets/${ticketId}/attachments`), refetchInterval: (q) => scanPoll(q.state.data) });
  return (
    <Card title="Files">
      <ErrorMsg error={list.error} />
      {list.isLoading && <p className="text-sm text-slate-500">Loading files…</p>}
      {list.data && (
        <ul className="divide-y divide-slate-100 text-sm">
          {list.data.map((a) => <AttachmentRow key={a.id} a={a} />)}
          {list.data.length === 0 && <li className="py-1.5 text-slate-500">No files attached.</li>}
        </ul>
      )}
    </Card>
  );
}
