import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { ApiError } from "../api";
import ConfirmInline from "../components/ConfirmInline";
import { EmptyState, ErrorState, Skeleton } from "../components/States";
import { fmtDate } from "../format";
import { Button, Card, ErrorMsg } from "../ui";
import { rmmDelete } from "./api";
import { keyLabel, myKeysQuery, RmmKey } from "./keys";
import RmmErrorBanner, { isRmmError } from "./RmmErrorBanner";
import { registerKey } from "./webauthn";

function describe(e: unknown): string {
  if (e instanceof DOMException && e.name === "NotAllowedError") return "Key registration was cancelled. No key was added.";
  if ((e instanceof DOMException && e.name === "InvalidStateError") || (e instanceof ApiError && e.status === 409 && !isRmmError(e))) return "This key is already registered";
  return "";
}

/** keyLabel mid-sentence: only the first letter is lowered, the id characters are case-sensitive. */
const inline = (k: RmmKey): string => keyLabel(k).replace(/^K/, "k");

export default function HardwareKeys() {
  const qc = useQueryClient();
  const refetch = () => qc.invalidateQueries({ queryKey: myKeysQuery.queryKey });
  const keys = useQuery(myKeysQuery);
  const reg = useMutation({ mutationFn: registerKey, onSuccess: refetch });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      try {
        await rmmDelete(`technicians/me/credentials/${encodeURIComponent(id)}`);
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 404)) throw e; // 404: already removed elsewhere
      }
    },
    onSuccess: refetch,
  });
  const [confirming, setConfirming] = useState<string | null>(null);

  const { hash } = useLocation();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (hash === "#hardware-keys") ref.current?.scrollIntoView?.();
  }, [hash, keys.isPending]);

  const supported = typeof window !== "undefined" && !!window.PublicKeyCredential;
  const note = reg.error ? describe(reg.error) : "";
  return (
    <div id="hardware-keys" ref={ref}>
      <Card title="Hardware keys">
        <div className="space-y-3">
          <p className="max-w-prose text-sm text-slate-700">
            The RMM shell needs a hardware key registered for this PSA. Keys are bound to the PSA address, so a key registered elsewhere must be registered again here.
          </p>
          {keys.isPending && <Skeleton lines={2} />}
          <RmmErrorBanner error={keys.error} />
          {!isRmmError(keys.error) && <ErrorState error={keys.error} onRetry={() => keys.refetch()} />}
          {keys.data?.length === 0 && <EmptyState message="No hardware keys registered yet." />}
          {!!keys.data?.length && (
            <ul className="divide-y divide-slate-100 text-sm">
              {keys.data.map((k) => (
                <li key={k.cred_id} className="py-2">
                  {confirming === k.cred_id ? (
                    <ConfirmInline
                      danger
                      prompt={`Remove ${inline(k)}? A key removed here can no longer open shells. Devices learn about it within a few minutes.`}
                      confirmLabel="Remove key"
                      onConfirm={() => { setConfirming(null); reg.reset(); remove.mutate(k.cred_id); }}
                      onCancel={() => setConfirming(null)}
                    />
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900">{keyLabel(k)}</p>
                        <p className="text-xs text-slate-500">
                          Registered {fmtDate(k.created_at)} · {k.last_used_at ? `Last used ${fmtDate(k.last_used_at)}` : "Never used"}
                        </p>
                      </div>
                      <Button type="button" variant="secondary" aria-label={`Remove ${inline(k)}`} disabled={remove.isPending} onClick={() => setConfirming(k.cred_id)}>
                        Remove
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <RmmErrorBanner error={remove.error} />
          {remove.error && !isRmmError(remove.error) && <ErrorMsg error={remove.error} />}
          {!supported && <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">This browser does not support hardware keys (WebAuthn).</p>}
          <RmmErrorBanner error={reg.error} />
          {reg.error && !note && !isRmmError(reg.error) && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{reg.error instanceof ApiError ? reg.error.message : `Could not register the key${reg.error instanceof Error && reg.error.message ? `: ${reg.error.message}` : "."}`}</p>
          )}
          {note && <p role="status" className="text-sm text-slate-700">{note}</p>}
          {reg.isSuccess && <p role="status" className="text-sm text-green-700">Key registered.</p>}
          <Button type="button" disabled={!supported || reg.isPending} onClick={() => reg.mutate()}>
            {reg.isPending ? "Waiting for your key…" : "Register a key"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
