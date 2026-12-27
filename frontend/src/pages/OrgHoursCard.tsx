import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AppSettings, ClientHours, api } from "../api";
import { can, useMe } from "../auth";
import { useClientScope } from "../clientScope";
import BusinessHoursFields, { describeHours, hoursError } from "../components/BusinessHoursFields";
import { Skeleton } from "../components/States";
import { useToast } from "../components/Toast";
import { Button, Card, ErrorMsg } from "../ui";

/** The hours this client's SLA clocks run on: its own, or the company hours. */
export default function OrgHoursCard({ orgName }: { orgName: string }) {
  const { orgId, apiPath } = useClientScope();
  const { data: me } = useMe();
  const canEdit = can(me, "service:configure");
  const qc = useQueryClient();
  const toast = useToast();
  const path = apiPath("business-hours");
  const own = useQuery({ queryKey: ["business-hours", orgId], enabled: orgId !== null, queryFn: () => api<ClientHours | null>(path) });
  const company = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings>("/settings") });
  const [draft, setDraft] = useState<ClientHours | null>(null);

  const put = (h: ClientHours) => api(path, { method: "PUT", json: h });
  const clear = () => api(path, { method: "DELETE" });
  const refresh = () => qc.invalidateQueries({ queryKey: ["business-hours", orgId] });
  const write = useMutation({
    mutationFn: ({ to }: { to: ClientHours | null; from: ClientHours | null }) => (to ? put(to) : clear()),
    onSuccess: (_, { to, from }) => {
      setDraft(null);
      refresh();
      toast({
        message: to ? `Business hours saved for ${orgName}` : `${orgName} uses the company hours`,
        undo: () => (from ? put(from) : clear()).then(refresh, refresh),
      });
    },
  });

  const error = own.error ?? company.error;
  if (error)
    return (
      <Card title="Business hours">
        <ErrorMsg error={error} />
        <Button variant="secondary" onClick={() => { own.refetch(); company.refetch(); }}>Try again</Button>
      </Card>
    );
  if (own.data === undefined || !company.data) return <Card title="Business hours"><Skeleton /></Card>;

  const pick = ({ timezone, business_days, business_start_minute, business_end_minute, observe_holidays }: ClientHours): ClientHours =>
    ({ timezone, business_days, business_start_minute, business_end_minute, observe_holidays });
  const saved = own.data && pick(own.data);
  const problem = draft && hoursError(draft);
  return (
    <Card title="Business hours">
      <p className="mb-3 text-sm text-slate-600">SLA clocks count time in these hours. A change applies to new tickets; existing tickets keep the hours they started with.</p>
      {draft ? (
        <form
          aria-label="Business hours"
          onSubmit={(e) => {
            e.preventDefault();
            if (!problem) write.mutate({ to: draft, from: saved });
          }}
        >
          <BusinessHoursFields value={draft} onChange={(patch) => setDraft({ ...draft, ...patch })} />
          <label className="mt-3 flex min-h-11 items-center gap-1 text-sm sm:min-h-0">
            <input type="checkbox" checked={draft.observe_holidays} onChange={(e) => setDraft({ ...draft, observe_holidays: e.target.checked })} />
            Stop the clock on our holidays
          </label>
          {problem && <p className="mt-2 text-sm text-red-700">{problem}</p>}
          <ErrorMsg error={write.error} />
          <div className="mt-3 flex gap-2">
            <Button type="submit" disabled={!!problem || write.isPending}>Save hours</Button>
            <Button type="button" variant="secondary" onClick={() => { write.reset(); setDraft(null); }}>Cancel</Button>
          </div>
        </form>
      ) : (
        <>
          <p className="text-sm">
            <span className="font-medium">{saved ? "Own hours" : "Company hours"}:</span> {describeHours(saved ?? company.data)}
            {saved && !saved.observe_holidays && ". Our holidays do not stop the clock"}
          </p>
          <ErrorMsg error={write.error} />
          {canEdit && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setDraft(saved ?? pick({ ...company.data, observe_holidays: true }))}>{saved ? "Edit hours" : "Set own hours"}</Button>
              {saved && <Button variant="secondary" disabled={write.isPending} onClick={() => write.mutate({ to: null, from: saved })}>Use company hours</Button>}
            </div>
          )}
        </>
      )}
    </Card>
  );
}
