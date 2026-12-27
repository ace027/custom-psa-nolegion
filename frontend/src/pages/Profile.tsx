import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Me, api } from "../api";
import { can, useMe } from "../auth";
import PageHeader from "../components/PageHeader";
import SaveStatus, { SaveState } from "../components/SaveStatus";
import { ErrorState } from "../components/States";
import HardwareKeys from "../rmm/HardwareKeys";
import { rmmStatusQuery } from "../rmm/ShellDialog";
import { Card } from "../ui";

const OPTIONS: { key: "notify_assigned" | "notify_sla" | "notify_reply" | "notify_timesheet"; label: string; help: string }[] = [
  { key: "notify_assigned", label: "A ticket is assigned to me", help: "Not sent when you assign a ticket to yourself." },
  { key: "notify_sla", label: "My ticket is at risk of breaching its SLA, or has breached", help: "Once for each state." },
  { key: "notify_reply", label: "A customer replies on my ticket", help: "The email has a link, not the customer's message." },
  { key: "notify_timesheet", label: "I have not submitted last week's timesheet", help: "Once a week, if your admin has turned timesheet reminders on." },
];

export default function Profile() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (patch: Partial<Pick<Me, "notify_assigned" | "notify_sla" | "notify_reply" | "notify_timesheet">>) => api("/auth/me/notifications", { method: "PATCH", json: patch }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });
  const canKeys = !!me && can(me, "rmm:act");
  const rmm = useQuery({ ...rmmStatusQuery, enabled: canKeys });
  if (!me) return null;
  const role = me.role.charAt(0).toUpperCase() + me.role.slice(1).replace(/_/g, " ");
  const stateOf = (key: string): SaveState => {
    if (!save.variables || !(key in save.variables)) return "idle";
    return save.isPending ? "saving" : save.isError ? "error" : save.isSuccess ? "saved" : "idle";
  };
  return (
    <div className="space-y-4">
      <PageHeader title="My profile" subtitle={`${me.display_name} · ${me.email} · ${role}`} />
      <Card title="Email me when…">
        {!me.staff_emails_enabled && <p className="mb-2 rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">Your admin has turned ticket emails off.</p>}
        <p className="mb-2 text-sm text-slate-600">Sent to {me.email} from the support mailbox, only about your own tickets and timesheet.</p>
        <ul className="space-y-2 text-sm">
          {OPTIONS.filter((o) => o.key !== "notify_timesheet" || can(me, "time:write")).map((o) => (
            <li key={o.key}>
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" checked={me[o.key]} onChange={(e) => save.mutate({ [o.key]: e.target.checked })} />
                <span>{o.label}<span className="block text-xs text-slate-500">{o.help}</span></span>
              </label>
              <span className="ml-6"><SaveStatus state={stateOf(o.key)} error={save.error} /></span>
            </li>
          ))}
        </ul>
      </Card>
      {canKeys && <ErrorState error={rmm.error} onRetry={() => rmm.refetch()} />}
      {canKeys && rmm.data?.connected && <HardwareKeys />}
      {canKeys && rmm.data && !rmm.data.connected && rmm.data.configured && (
        <p id="hardware-keys" className="text-sm text-slate-700">
          To manage hardware keys,{" "}
          <a className="font-medium text-blue-700 underline" href={`${rmm.data.connect_url}?return_to=%2Fprofile`}>connect your account to the RMM</a>.
        </p>
      )}
    </div>
  );
}
