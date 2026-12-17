import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormEvent, useState } from "react";
import { PortalMe, api } from "../api";
import PageHeader from "../components/PageHeader";
import SaveStatus from "../components/SaveStatus";
import { Button, Field, inputCls } from "../ui";

export default function MyDetailsPage({ me }: { me: PortalMe }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: me.contact_name, phone: me.phone ?? "", title: me.title ?? "" });
  const save = useMutation({
    mutationFn: () => api<PortalMe>("/portal/me/contact", { method: "PATCH", json: { name: f.name, phone: f.phone || null, title: f.title || null } }),
    onSuccess: (d) => qc.setQueryData(["portal", "me"], d),
  });
  const dirty = f.name !== me.contact_name || f.phone !== (me.phone ?? "") || f.title !== (me.title ?? "");
  const state = save.isPending ? "saving" : save.isError ? "error" : save.isSuccess && !dirty ? "saved" : "idle";
  const edit = (patch: Partial<typeof f>) => { save.reset(); setF({ ...f, ...patch }); };
  return (
    <>
      <PageHeader title="My details" subtitle="Your provider uses these details to contact you about your tickets." />
      <div className="rounded-xl border border-slate-200 bg-surface p-5 shadow-card">
        <form className="max-w-md space-y-3" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
          <Field label="Email address">
            <input className={`${inputCls} cursor-not-allowed !bg-slate-100 text-slate-500`} value={me.email ?? ""} readOnly aria-describedby="me-email-note" />
          </Field>
          <p id="me-email-note" className="text-xs text-slate-500">
            {me.support_email || me.support_phone ? (
              <>
                To change your email address, contact{" "}
                {me.support_email && <a className="text-blue-700 underline" href={`mailto:${me.support_email}`}>{me.support_email}</a>}
                {me.support_email && me.support_phone && " or "}
                {me.support_phone && <a className="text-blue-700 underline" href={`tel:${me.support_phone}`}>{me.support_phone}</a>}.
              </>
            ) : "Contact us to change your email"}
          </p>
          <Field label="Name"><input className={inputCls} required maxLength={200} value={f.name} onChange={(e) => edit({ name: e.target.value })} /></Field>
          <Field label="Phone"><input className={inputCls} maxLength={50} autoComplete="tel" value={f.phone} onChange={(e) => edit({ phone: e.target.value })} /></Field>
          <Field label="Job title"><input className={inputCls} maxLength={100} value={f.title} onChange={(e) => edit({ title: e.target.value })} /></Field>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={save.isPending || !dirty || !f.name.trim()}>Save</Button>
            <SaveStatus state={state} error={save.error} />
          </div>
        </form>
      </div>
    </>
  );
}
