import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Organization, api } from "../api";
import { clientRoute } from "../clientScope";
import ConfirmInline from "../components/ConfirmInline";
import { useToast } from "../components/Toast";
import { Button, Card, ErrorMsg } from "../ui";

/** The switch that lets a client's chosen portal contacts see their security summary. Admins only. */
export default function SecuritySharing({ orgId }: { orgId: number }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const q = useQuery({ queryKey: ["org", orgId], queryFn: () => api<Organization>(`/organizations/${orgId}`) });
  const share = useMutation({
    mutationFn: (published: boolean) => api(`/organizations/${orgId}/security-sharing`, { method: "PUT", json: { published } }),
    onSuccess: (_, published) => {
      setAsking(false);
      toast({ message: published ? "Security summary published to the client portal" : "Security summary withdrawn from the client portal" });
      return qc.invalidateQueries({ queryKey: ["org", orgId] });
    },
  });
  const org = q.data;
  if (q.error) return <ErrorMsg error={q.error} />;
  if (!org) return null;
  return (
    <Card title="Client portal">
      <ErrorMsg error={share.error} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>
          Security summary: <b>{org.security_published ? "published" : "not published"}</b>
          <span className="ml-2 text-slate-500">It shows counts, never device names. Only contacts you allow on <Link className="text-blue-700 hover:underline" to={clientRoute(orgId)}>the client's page</Link> can see it.</span>
        </span>
        {!asking && <Button variant="secondary" disabled={share.isPending} onClick={() => (org.security_published ? share.mutate(false) : setAsking(true))}>{org.security_published ? "Withdraw" : "Publish to portal"}</Button>}
      </div>
      {asking && (
        <ConfirmInline prompt={`Publish the security summary to ${org.name}'s portal?`} confirmLabel="Publish" onConfirm={() => share.mutate(true)} onCancel={() => setAsking(false)} />
      )}
    </Card>
  );
}
