import { useMutation } from "@tanstack/react-query";
import { ApiError } from "../../api";
import { can, useMe } from "../../auth";
import PageHeader from "../../components/PageHeader";
import RmmErrorBanner, { isRmmError } from "../../rmm/RmmErrorBanner";
import { registerKey } from "../../rmm/webauthn";
import { Button } from "../../ui";

function describe(e: unknown): string {
  if (e instanceof DOMException && e.name === "NotAllowedError") return "Key registration was cancelled. No key was added.";
  if ((e instanceof DOMException && e.name === "InvalidStateError") || (e instanceof ApiError && e.status === 409 && !isRmmError(e))) return "This key is already registered";
  return "";
}

export default function RmmKeys() {
  const { data: me } = useMe();
  const reg = useMutation({ mutationFn: registerKey });
  if (!me) return null;
  if (!can(me, "rmm:act")) return <p className="text-sm text-slate-700">You do not have permission to register keys.</p>;
  const supported = typeof window !== "undefined" && !!window.PublicKeyCredential;
  const note = reg.error ? describe(reg.error) : "";
  return (
    <div className="space-y-3">
      <PageHeader title="Hardware keys" subtitle="Keys for the RMM remote shell" />
      <p className="max-w-prose text-sm text-slate-700">
        The RMM shell needs a hardware key registered for this PSA. Keys are bound to the PSA address, so a key registered elsewhere must be registered again here.
      </p>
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
  );
}
