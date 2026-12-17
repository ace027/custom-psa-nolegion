import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { AppSettings, MailStatus, api } from "../../../api";
import ConfirmInline from "../../../components/ConfirmInline";
import SaveStatus from "../../../components/SaveStatus";
import { Card, ErrorMsg } from "../../../ui";
import { saveState, useSettingsPatch } from "./TemplateField";

export default function PortalSettings() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight">Portal</h1>
      <PortalCard />
    </div>
  );
}

function PortalCard() {
  const q = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings>("/settings") });
  const mail = useQuery({ queryKey: ["mail-status"], queryFn: () => api<MailStatus>("/mail/status") });
  const save = useSettingsPatch();
  const [asking, setAsking] = useState(false);
  if (!q.data) return null;
  const on = q.data.portal_enabled;
  return (
    <Card title="Client portal">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox" role="switch" checked={on} disabled={save.isPending}
            onChange={(e) => (e.target.checked ? save.mutate({ portal_enabled: true }) : setAsking(true))}
          />
          Turn the client portal on
        </label>
        <SaveStatus state={saveState(save)} error={save.error} />
      </div>
      {asking && (
        <div className="mt-2">
          <ConfirmInline
            prompt="Turn the portal off? Signed-in clients are signed out now."
            confirmLabel="Turn off"
            danger
            onConfirm={() => { setAsking(false); save.mutate({ portal_enabled: false }); }}
            onCancel={() => setAsking(false)}
          />
        </div>
      )}
      {on && mail.data && !mail.data.configured && (
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Clients cannot sign in until the mailbox is set up.</p>
      )}
      <p className="mt-2 text-xs text-slate-500">Clients sign in at /portal with a one-time link emailed to a contact you have given portal access (Clients › contact). Needs the mailbox configured.</p>
      <ErrorMsg error={save.error} />
    </Card>
  );
}
