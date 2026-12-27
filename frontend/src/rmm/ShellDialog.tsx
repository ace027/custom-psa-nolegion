import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api";
import { fmtDate } from "../format";
import { Button, ErrorMsg, Field, inputCls } from "../ui";
import { rmmPost } from "./api";
import { keyLabel, myKeysQuery, type RmmKey } from "./keys";
import RmmErrorBanner, { isRmmError } from "./RmmErrorBanner";
import type { RmmStatus, RunAs, ShellGrantResponse, ShellKind, ShellOpenResponse } from "./types";
import { signGrant } from "./webauthn";

const FOCUSABLE = ["a[href]", "button:not([disabled])", "input:not([disabled])", "select:not([disabled])", "textarea:not([disabled])", "[tabindex]"]
  .map((s) => `${s}:not([tabindex="-1"])`)
  .join(", ");
const SHELLS: ShellKind[] = ["powershell", "cmd", "sh"];
const HOURS = [1, 2, 3, 4]; // the RMM allows at most 14400 s

export const rmmStatusQuery = { queryKey: ["auth", "rmm", "status"], queryFn: () => api<RmmStatus>("/auth/rmm/status") };

/** A step that failed in a way the dialog explains itself. */
class ShellStepError extends Error {
  constructor(public kind: "nokey" | "expired" | "cancelled" | "inactive") {
    super(kind);
  }
}

const expired = (grant: ShellGrantResponse): boolean => Date.now() / 1000 >= grant.open_by;

/** Grant -> sign with the hardware key -> open. Each RMM refusal is mapped to the step it belongs to. */
async function openShell(agentId: string, shell: ShellKind, hours: number, runAs?: RunAs, credentialId?: string): Promise<ShellOpenResponse> {
  let grant: ShellGrantResponse;
  try {
    grant = await rmmPost<ShellGrantResponse>(`agents/${encodeURIComponent(agentId)}/shell`, { shell, max_duration_secs: hours * 3600, run_as: runAs, credential_id_b64url: credentialId });
  } catch (e) {
    // shell.rs issue_grant: 403 = no registered credential (or agent outside the technician's clients), 409 = agent not active.
    if (e instanceof ApiError && e.status === 403) throw new ShellStepError("nokey");
    if (e instanceof ApiError && e.status === 409 && !isRmmError(e)) throw new ShellStepError("inactive");
    throw e;
  }
  if (grant.allow_credentials.length === 0) throw new ShellStepError("nokey");
  if (expired(grant)) throw new ShellStepError("expired");
  let signed;
  try {
    signed = await signGrant(grant);
  } catch (e) {
    if (e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "AbortError")) throw new ShellStepError("cancelled");
    throw e;
  }
  if (expired(grant)) throw new ShellStepError("expired");
  try {
    return await rmmPost<ShellOpenResponse>(`shell-sessions/${grant.grant_id_b64url}/open`, signed);
  } catch (e) {
    if (e instanceof ApiError && e.status === 410) throw new ShellStepError("expired");
    throw e;
  }
}

/** Modal behaviour: focus `initial` on open and give focus back after, Escape closes, Tab stays inside. */
export function useDialog(ref: React.RefObject<HTMLDivElement | null>, close: () => void, initial: string) {
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>(initial)?.focus();
    return () => back?.focus?.();
  }, []);

  return (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== "Tab" || !ref.current) return;
    const els = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const [first, last] = [els[0], els[els.length - 1]];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
}

/** Most recently used first; never-used keys last, newest first. */
const byLastUse = (a: RmmKey, b: RmmKey): number => (b.last_used_at ?? "").localeCompare(a.last_used_at ?? "") || b.created_at.localeCompare(a.created_at);

export default function ShellDialog({ agentId, osFamily, canSystem, tools = false, onOpened, onClose }: {
  agentId: string;
  osFamily: string;
  /** `rmm:shell_system`; without it only the signed-in user is offered, and the server refuses the rest. */
  canSystem: boolean;
  /** Opens the live tools (Windows, always with full access) instead of a terminal. */
  tools?: boolean;
  onOpened: (session: { session_id: string; ws_url: string }) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const windows = osFamily.toLowerCase() === "windows";
  const [shell, setShell] = useState<ShellKind>(windows ? "powershell" : "sh");
  const [hours, setHours] = useState(1);
  const [runAs, setRunAs] = useState<RunAs>(canSystem ? "system" : "user");
  const [picked, setPicked] = useState<string | null>(null);
  const hintId = useId();
  // The RMM wants the key named only when there is more than one; without the list the grant is sent as before.
  const myKeys = useQuery(myKeysQuery);
  const keys = (myKeys.data?.length ?? 0) > 1 ? [...myKeys.data!].sort(byLastUse) : [];
  const credentialId = (keys.find((k) => k.cred_id === picked) ?? keys[0])?.cred_id;
  const status = useQuery(rmmStatusQuery);
  const noWs = status.isSuccess && !status.data.ws_base;
  // Set once the user dismisses the dialog: a key prompt that resolves later must not open a shell.
  const dismissed = useRef(false);
  const close = () => {
    dismissed.current = true;
    onClose();
  };
  const open = useMutation({
    mutationFn: () => tools ? openShell(agentId, "tools", hours, undefined, credentialId) : openShell(agentId, shell, hours, windows ? runAs : undefined, credentialId),
    onSuccess: (s) => { if (!dismissed.current) onOpened({ session_id: s.session_id, ws_url: s.ws_url }); },
  });

  const onKeyDown = useDialog(ref, close, "select");

  const err = open.error;
  const kind = err instanceof ShellStepError ? err.kind : null;
  const title = tools ? "Open live tools" : "Open shell";
  const note = "rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900";

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 sm:grid sm:place-items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        className="h-full w-full overflow-y-auto bg-surface p-5 sm:h-auto sm:max-h-[90vh] sm:max-w-lg sm:rounded-xl sm:border sm:border-slate-200 sm:shadow-card"
      >
        <h2 id={titleId} className="mb-3 text-lg font-semibold">{title}</h2>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (status.data?.ws_base && !myKeys.isLoading) open.mutate();
          }}
        >
          {tools ? (
            <p className="text-sm text-slate-600">Services, processes and registry of this device, with full access. Every change is kept in the RMM's audit log, registry values included.</p>
          ) : (
            <Field label="Shell">
              <select className={inputCls} value={shell} onChange={(e) => { setShell(e.target.value as ShellKind); open.reset(); }}>
                {SHELLS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
          )}
          {windows && !tools && (
            <div>
              <Field label="Run as">
                <select className={inputCls} aria-describedby={hintId} value={runAs} onChange={(e) => { setRunAs(e.target.value as RunAs); open.reset(); }}>
                  {canSystem && <option value="system">SYSTEM (full access)</option>}
                  <option value="user">Signed-in user</option>
                </select>
              </Field>
              <p id={hintId} className="mt-1 text-xs text-slate-500">Signed-in user needs someone signed in at the device’s console.</p>
            </div>
          )}
          {credentialId && (
            <Field label="Hardware key">
              <select className={inputCls} value={credentialId} onChange={(e) => { setPicked(e.target.value); open.reset(); }}>
                {keys.map((k) => <option key={k.cred_id} value={k.cred_id}>{`${keyLabel(k)}, ${k.last_used_at ? `last used ${fmtDate(k.last_used_at)}` : "never used"}`}</option>)}
              </select>
            </Field>
          )}
          <Field label="Longest session">
            <select className={inputCls} value={hours} onChange={(e) => { setHours(Number(e.target.value)); open.reset(); }}>
              {HOURS.map((h) => <option key={h} value={h}>{h === 1 ? "1 hour" : `${h} hours`}</option>)}
            </select>
          </Field>
          <RmmErrorBanner error={status.error} />
          {status.error && !isRmmError(status.error) && <ErrorMsg error={status.error} />}
          {noWs && <p role="alert" className={note}>The RMM is not configured for shells.</p>}
          {kind === "nokey" && (
            <p role="alert" className={note}>
              You have no hardware key registered for the RMM, or it does not let you open a session on this device.{" "}
              <Link className="font-medium text-blue-700 underline" to="/profile#hardware-keys">Register a hardware key</Link>
            </p>
          )}
          {kind === "expired" && <p role="alert" className={note}>The grant expired; try again.</p>}
          {kind === "inactive" && <p role="alert" className={note}>The agent is not active, so it cannot open {tools ? "live tools" : "a shell"}.</p>}
          {kind === "cancelled" && <p role="status" className="text-sm text-slate-700">The key prompt was cancelled. Nothing was opened.</p>}
          <RmmErrorBanner error={err} />
          {err && !kind && !isRmmError(err) && <ErrorMsg error={err} />}
          {open.isPending && <p role="status" className="text-sm text-slate-700">Touch your hardware key when it asks…</p>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={close}>Cancel</Button>
            <Button type="submit" disabled={!status.data?.ws_base || myKeys.isLoading || open.isPending}>{title}</Button>
          </div>
        </form>
      </div>
    </div>
  );
}
