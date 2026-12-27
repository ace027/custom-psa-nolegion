import { useQuery } from "@tanstack/react-query";
import { ReactNode } from "react";
import { PostureCounts, SECURITY_CHECK_LABEL, SETTING_CHECKS, SecurityUnmeasured, SettingCheck, api, securityCheckText } from "../api";
import DataTable, { Column } from "../components/DataTable";
import { ErrorState } from "../components/States";

const link = "text-blue-700 hover:underline";

/** One row per setting the agent reads: how many devices have a problem, and how many were not measured. */
export default function SecuritySettings({ counts, onPick }: { counts: PostureCounts; onPick: (check: SettingCheck) => void }) {
  const open = (k: SettingCheck, n: number, label: string) =>
    n ? <button type="button" className={link} aria-label={label} onClick={() => onPick(k)}>{n}</button> : 0;
  const cols: Column<SettingCheck>[] = [
    { key: "check", header: "Device setting", cell: (k) => SECURITY_CHECK_LABEL[k] },
    { key: "problems", header: "Devices with the problem", numeric: true, cell: (k) => (counts[k] === null ? <span className="text-slate-500">Not measured</span> : open(k, counts[k], `${counts[k]} with ${securityCheckText(k)}`)) },
    { key: "accepted", header: "Accepted", numeric: true, cell: (k) => counts.accepted[k] ?? 0 },
    { key: "unknown", header: "Devices not measured", numeric: true, cell: (k) => (counts.settings_unknown ? open(k, counts.settings_unknown[k] ?? 0, `${counts.settings_unknown[k]} not measured for ${securityCheckText(k)}`) : "—") },
  ];
  return <DataTable caption="Device settings" columns={cols} rows={[...SETTING_CHECKS]} rowKey={(k) => k} />;
}

/** The devices whose setting is not known, each with the reason. Shows nothing when all were measured. */
export function NotMeasured({ check, orgQs, device }: { check: SettingCheck; orgQs: string; device: (r: SecurityUnmeasured) => ReactNode }) {
  const qs = [orgQs, `check=${check}`].filter(Boolean).join("&");
  const q = useQuery({ queryKey: ["security", "unmeasured", qs], queryFn: () => api<SecurityUnmeasured[]>(`/security/unmeasured?${qs}`) });
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data?.length) return null;
  const cols: Column<SecurityUnmeasured>[] = [
    { key: "device", header: "Device", cell: device },
    ...(orgQs ? [] : [{ key: "client", header: "Client", cell: (r: SecurityUnmeasured) => r.organization_name }]),
    { key: "reason", header: "Why it was not measured", className: "whitespace-normal", cell: (r) => r.reason },
  ];
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">Not measured</h2>
      <DataTable caption="Devices not measured" columns={cols} rows={q.data} rowKey={(r) => r.asset_id} />
    </section>
  );
}
