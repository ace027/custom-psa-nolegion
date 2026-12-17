import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, Outlet } from "react-router-dom";
import { AppSettings, MailStatus, api } from "../api";
import StatusBadge from "../components/StatusBadge";
import { can, useMe } from "../auth";
import { settingsPages } from "../nav/navConfig";

// Existing tests and callers import these two cards from here.
export { AppointmentEmailsCard, OutlookSyncCard } from "./admin/settings/MailCalendarSettings";

/** /admin/settings/*: the sub-pages are listed in the Admin side list, so there is no tab row here. */
export function SettingsLayout() {
  return <Outlet />;
}

/** The Settings landing page: the settings pages this person may open. */
export default function Settings() {
  const { data: me } = useMe();
  // Same keys as the Mail and Portal pages, so the answers are shared; only asked of people who may open those pages.
  const mail = useQuery({ queryKey: ["mail-status"], queryFn: () => api<MailStatus>("/mail/status"), enabled: can(me, "config:manage") });
  const settings = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings>("/settings"), enabled: can(me, "config:manage") });
  const badge: Record<string, ReactNode> = {
    mail: mail.data && !mail.data.configured ? <StatusBadge tone="warning">Not configured</StatusBadge> : undefined,
    portal: settings.data && !settings.data.portal_enabled ? <StatusBadge tone="neutral">Off</StatusBadge> : undefined,
  };
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
      <ul className="grid gap-3 sm:grid-cols-2">
        {settingsPages(me).map((p) => (
          <li key={p.id} className="rounded-xl border border-slate-200 bg-surface p-4 shadow-card">
            <div className="flex items-center justify-between gap-2">
              <Link to={`/admin/settings/${p.path}`} className="font-semibold text-blue-700 hover:underline">{p.label}</Link>
              {badge[p.id]}
            </div>
            <p className="mt-1 text-sm text-slate-600">{p.about}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
