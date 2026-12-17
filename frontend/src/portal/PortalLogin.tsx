import { useMutation, useQuery } from "@tanstack/react-query";
import { FormEvent, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PortalLoginOptions, api } from "../api";
import { Button, Card, ErrorMsg, Field, inputCls } from "../ui";

export default function PortalLogin() {
  const [email, setEmail] = useState("");
  const [params] = useSearchParams();
  const options = useQuery({ queryKey: ["portal", "login-options"], retry: false, queryFn: () => api<PortalLoginOptions>("/portal/login-options") });
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [cooling, setCooling] = useState(false);
  const ask = useMutation({
    mutationFn: () => api<{ detail: string }>("/portal/login-link", { method: "POST", json: { email } }),
    onSuccess: () => { setSentTo(email); setCooling(true); },
  });
  useEffect(() => {
    if (!cooling) return;
    const t = setTimeout(() => setCooling(false), 30_000);
    return () => clearTimeout(t);
  }, [cooling]);
  const o = options.data;
  const sso = o?.sso === true;
  return (
    <div className="mx-auto mt-6 w-full max-w-[28rem] sm:mt-12">
    <h1 className="mb-4 text-center text-2xl font-bold tracking-tight">{o?.company_name ?? "Sign in to your support portal"}</h1>
    <Card title="Sign in">
      {params.get("sso") === "denied" && (
        <p role="alert" className="mb-3 rounded bg-red-50 p-2 text-sm text-red-800">
          We could not sign you in with Microsoft. Use an email link instead, or contact your IT provider.
        </p>
      )}
      {params.get("sso") === "confirm" && (
        <p role="status" className="mb-3 rounded bg-blue-50 p-2 text-sm text-blue-800">
          Check your email: we sent a link to confirm your Microsoft account. It works once.
        </p>
      )}
      {sso && (
        <>
          <Button type="button" onClick={() => window.location.assign("/api/v1/portal/sso/login")}>Sign in with Microsoft</Button>
          <div className="my-4 flex items-center gap-3 text-xs text-slate-500" aria-hidden>
            <span className="h-px flex-1 bg-slate-200" />or<span className="h-px flex-1 bg-slate-200" />
          </div>
        </>
      )}
      <p className="mb-3 text-sm text-slate-600">Enter your email address and we will send you a one-time sign-in link. There is no password.</p>
      <form className="space-y-3" onSubmit={(e: FormEvent) => { e.preventDefault(); ask.mutate(); }}>
        <Field label="Email address"><input className={inputCls} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Button type="submit" disabled={ask.isPending || cooling}>{ask.isPending ? "Sending…" : sentTo ? "Send another link" : "Email me a link"}</Button>
      </form>
      <ErrorMsg error={ask.error} />
      {sentTo && <p role="status" className="mt-3 rounded bg-green-50 p-2 text-sm text-green-800">We sent a link to {sentTo}. It works once and expires in {o?.link_minutes ?? 15} minutes.</p>}
    </Card>
    {(o?.support_email || o?.support_phone) && (
      <p className="mt-4 text-center text-sm text-slate-500">
        Need help?{" "}
        {o.support_email && <a className="text-blue-700 hover:underline" href={`mailto:${o.support_email}`}>{o.support_email}</a>}
        {o.support_email && o.support_phone && " · "}
        {o.support_phone && <a className="text-blue-700 hover:underline" href={`tel:${o.support_phone}`}>{o.support_phone}</a>}
      </p>
    )}
    </div>
  );
}
