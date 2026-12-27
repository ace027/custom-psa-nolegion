import { useQuery } from "@tanstack/react-query";
import { ReactNode } from "react";
import { PostureCounts, SECURITY_CHECK_LABEL, SETTING_CHECKS, SecurityOverview, SecurityUnmeasured, SettingCheck, api, securityCheckText } from "../api";
import DataTable, { Column } from "../components/DataTable";
import { ErrorState } from "../components/States";
import { fmtDate } from "../format";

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

/** What the program check can and cannot find, so that no finding is never read as no weakness. */
export function SoftwareRules({ rules: r }: { rules: SecurityOverview["software_rules"] }) {
  return (
    <>
      {r.list_stale && <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">The public list of weaknesses was last copied {fmtDate(r.list_copied_at)}, so newer entries are missing here. The daily download is failing or switched off.</p>}
      <p className="text-sm text-slate-500">
        Programs are compared with {r.rules} {r.rules === 1 ? "rule" : "rules"} of our own.
        {r.list_copied_at
          ? ` The public CISA list of weaknesses that attackers use has ${r.listed} entries (copied ${fmtDate(r.list_copied_at)}). Nobody has looked at ${r.not_looked_at} of them yet, so no finding does not mean no weakness.`
          : " The public CISA list of weaknesses that attackers use has not been downloaded yet, so no finding does not mean no weakness."}
        {" "}Programs installed for one user, Store apps and portable programs are not seen.
      </p>
    </>
  );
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
    { key: "reason", header: "Why it was not measured", cell: (r) => <div className="whitespace-normal">{r.reason}</div> },
  ];
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">Not measured</h2>
      <DataTable caption="Devices not measured" columns={cols} rows={q.data} rowKey={(r) => r.asset_id} />
    </section>
  );
}
