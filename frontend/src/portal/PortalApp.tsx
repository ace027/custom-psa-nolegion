import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ReactNode, useEffect, useState } from "react";
import { Link, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { ApiError, PortalMe, api } from "../api";
import { ErrorState, Skeleton } from "../components/States";
import { Card } from "../ui";
import AppointmentsPage from "./AppointmentsPage";
import DevicesPage from "./DevicesPage";
import InvoicePage from "./InvoicePage";
import InvoicesPage from "./InvoicesPage";
import MyDetailsPage from "./MyDetailsPage";
import PortalLogin from "./PortalLogin";
import PortalShell from "./PortalShell";
import ProposalPage from "./ProposalPage";
import ProposalsPage from "./ProposalsPage";
import SecurityPage from "./SecurityPage";
import TicketPage from "./TicketPage";
import TicketsPage from "./TicketsPage";

function usePortalMe() {
  return useQuery({
    queryKey: ["portal", "me"],
    retry: false,
    queryFn: async (): Promise<PortalMe | null> => {
      try {
        return await api<PortalMe>("/portal/me");
      } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return null;
        throw e;
      }
    },
  });
}

export default function PortalApp() {
  return (
    <Routes>
      <Route path="/portal/verify" element={<Verify />} />
      <Route path="/portal/*" element={<Gate />} />
    </Routes>
  );
}

// Signed-out pages: just the provider's name when known; no theme switch (follows the device).
function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <main className="mx-auto max-w-4xl p-4 sm:py-6">{children}</main>
    </div>
  );
}

function Gate() {
  const me = usePortalMe();
  if (me.isLoading) return <Shell><Skeleton /></Shell>;
  if (me.error) return <Shell><ErrorState error={me.error} onRetry={() => me.refetch()} /></Shell>;
  if (!me.data) return <SignIn />;
  return <Signed me={me.data} />;
}

function SignIn() {
  return (
    <Shell>
      <PortalLogin />
    </Shell>
  );
}

function Verify() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const redeem = useMutation({
    mutationFn: (token: string) => api<PortalMe>("/portal/verify", { method: "POST", json: { token } }),
    onSuccess: (me) => { qc.setQueryData(["portal", "me"], me); nav("/portal", { replace: true }); },
  });
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    // The token travels in the URL fragment so it is never sent to a server, log or referrer.
    const token = new URLSearchParams(window.location.hash.replace(/^#/, "")).get("token");
    window.history.replaceState(null, "", window.location.pathname);
    if (token) redeem.mutate(token);
    else setMissing(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Shell>
      {redeem.isError || missing ? (
        <Card title="This link cannot be used"><p className="text-sm">It has expired or was already used. <Link className="text-blue-700 underline" to="/portal">Ask for a new one</Link>.</p></Card>
      ) : <p role="status">Signing you in…</p>}
    </Shell>
  );
}

function Signed({ me }: { me: PortalMe }) {
  // A limited contact who opens a link to a page they may not see lands on Tickets, which says why.
  const denied = (what: "invoices" | "devices" | "proposals" | "security results") => <Navigate to="/portal/tickets" replace state={{ denied: what }} />;
  return (
    <PortalShell me={me}>
      <Routes>
        <Route index element={<Navigate to="/portal/tickets" replace />} />
        <Route path="tickets" element={<TicketsPage />} />
        <Route path="tickets/:id" element={<TicketPage />} />
        <Route path="appointments" element={<AppointmentsPage me={me} />} />
        <Route path="me" element={<MyDetailsPage me={me} />} />
        <Route path="invoices" element={me.can_see_billing ? <InvoicesPage /> : denied("invoices")} />
        <Route path="invoices/:id" element={me.can_see_billing ? <InvoicePage /> : denied("invoices")} />
        <Route path="quotes" element={me.can_sign_quotes ? <ProposalsPage /> : denied("proposals")} />
        <Route path="quotes/:id" element={me.can_sign_quotes ? <ProposalPage me={me} /> : denied("proposals")} />
        <Route path="devices" element={me.can_see_devices ? <DevicesPage /> : denied("devices")} />
        <Route path="security" element={me.can_see_security ? <SecurityPage me={me} /> : denied("security results")} />
        <Route path="*" element={<Navigate to="/portal/tickets" replace />} />
      </Routes>
    </PortalShell>
  );
}
