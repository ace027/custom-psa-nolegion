import { useState } from "react";

/** Fetches a file the same way api() does (same-origin cookies + CSRF header) and saves it, or sets an inline error. */
export function useDownload(what: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const run = async (url: string, fallbackName: string) => {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const res = await fetch(url, { credentials: "same-origin", headers: { "X-Requested-With": "psa" } });
      if (!res.ok) {
        let detail = "";
        try {
          const body = await res.json();
          if (typeof body.detail === "string") detail = body.detail;
        } catch {
          /* not JSON */
        }
        const why = res.status === 401 || res.status === 403 ? "your session may have expired. Sign in again and retry." : "please try again.";
        setError(`${what} failed: ${why}${detail ? ` (${detail})` : ""}`);
        return;
      }
      const name = /filename="?([^";]+)"?/i.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? fallbackName;
      const href = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = href;
      a.download = name;
      a.click();
      URL.revokeObjectURL(href);
      if (res.headers.get("X-Export-Truncated") === "true") setNote("Only the first 10,000 rows were exported.");
    } catch {
      setError(`${what} failed: could not reach the server. Check your connection and retry.`);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, note, run };
}

export function DownloadStatus({ error, note }: { error: string | null; note?: string | null }) {
  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>;
  return note ? <p role="status" className="text-sm text-slate-600">{note}</p> : null;
}


/** Downloads a file with the portal's cookie and CSRF header. Shows 'Preparing…' while working and an inline 'Try again' on failure. */
export default function DownloadButton({ url, filename, label, variant = "button" }: { url: string; filename: string; label: string; variant?: "button" | "menuitem" }) {
  const d = useDownload("Download");
  const cls =
    variant === "menuitem"
      ? "block min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-slate-100 disabled:opacity-60 sm:min-h-0"
      : "min-h-11 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 sm:min-h-0";
  return (
    <span className={variant === "menuitem" ? "block" : "inline-flex flex-col items-start gap-1"}>
      <button type="button" role={variant === "menuitem" ? "menuitem" : undefined} className={cls} disabled={d.busy} onClick={() => d.run(url, filename)}>
        {d.busy ? "Preparing…" : d.error ? "Try again" : label}
      </button>
      <DownloadStatus error={d.error} note={d.note} />
    </span>
  );
}
