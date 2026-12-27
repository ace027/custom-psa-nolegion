import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Assessment, COMPLIANCE_LABEL, ComplianceControl, ComplianceStatus, api, securityTabs } from "../api";
import { can, useMe } from "../auth";
import DataTable, { Column } from "../components/DataTable";
import FilterBar from "../components/FilterBar";
import PageHeader from "../components/PageHeader";
import { EmptyState, ErrorState, Skeleton } from "../components/States";
import StatusBadge, { Tone } from "../components/StatusBadge";
import useUrlState from "../components/useUrlState";
import { fmtDate } from "../format";
import { useAllOrgs } from "../lookups";
import { Button, Field, StatTile, inputCls } from "../ui";
import ComplianceAnswerForm from "./ComplianceAnswerForm";

const TONE: Record<ComplianceStatus, Tone> = { met: "info", partly: "warning", not_met: "danger", not_applicable: "neutral" };
const link = "text-blue-700 hover:underline";

const hint = (h: ComplianceControl["hints"][number]) => {
  if (h.problems === null) return `${h.label}: not measured`;
  const more = [h.accepted && `${h.accepted} accepted`, h.not_measured && `${h.not_measured} not measured`].filter(Boolean).join(", ");
  return `${h.label}: ${h.problems}${more && ` (${more})`}`;
};

/** A client's own assessment against NIST SP 800-171 Revision 2. People answer; device checks only hint. */
export default function CompliancePage() {
  const { data: me } = useMe();
  const [f, set, reset] = useUrlState({ org: "", family: "", status: "" });
  const orgs = useAllOrgs();
  const q = useQuery({ queryKey: ["security", "assessment", f.org], enabled: !!f.org, queryFn: () => api<Assessment>(`/security/assessment?organization_id=${f.org}`) });
  const [open, setOpen] = useState<string | null>(null);
  const d = q.data;
  const mayAnswer = can(me, "risk:accept");
  const rows = d?.controls.filter((c) => (!f.family || c.family === f.family) && (!f.status || (c.status ?? "not_assessed") === f.status)) ?? [];
  const answering = d?.controls.find((c) => c.control === open);
  const columns: Column<ComplianceControl>[] = [
    { key: "control", header: "No.", cell: (c) => c.control },
    { key: "text", header: "Requirement", cell: (c) => <div className="min-w-64 whitespace-normal">{c.text}<div className="text-xs text-slate-500">{c.family}</div></div> },
    { key: "status", header: "Answer", cell: (c) => (c.status ? <span title={`${c.answered_by}, ${fmtDate(c.answered_at)}`}><StatusBadge tone={TONE[c.status]}>{COMPLIANCE_LABEL[c.status]}</StatusBadge></span> : <span className="text-slate-500">Not assessed</span>) },
    { key: "evidence", header: "Evidence and notes", cell: (c) => <div className="min-w-48 whitespace-pre-line">{[c.evidence, c.note, c.owner && `Looked after by ${c.owner}`].filter(Boolean).join("\n")}</div> },
    { key: "hints", header: "Device checks", cell: (c) => <ul className="min-w-48 whitespace-normal text-xs text-slate-500">{c.hints.map((h) => <li key={h.check}>{hint(h)}</li>)}</ul> },
    ...(mayAnswer ? [{ key: "actions", header: "Actions", cell: (c: ComplianceControl) => <Button variant="secondary" aria-label={`Answer ${c.control}`} onClick={() => setOpen(c.control)}>Answer</Button> }] : []),
  ];
  return (
    <div className="space-y-4">
      <PageHeader title="Security" tabs={securityTabs(f.org)} subtitle="NIST SP 800-171 Revision 2, the requirements behind CMMC Level 2" />
      <FilterBar activeCount={[f.org, f.family, f.status].filter(Boolean).length} onReset={reset}>
        <Field label="Client">
          <select className={inputCls} value={f.org} onChange={(e) => { setOpen(null); set({ org: e.target.value }); }}>
            <option value="">Pick a client</option>
            {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </Field>
        <Field label="Family">
          <select className={inputCls} value={f.family} onChange={(e) => set({ family: e.target.value })}>
            <option value="">All</option>
            {[...new Set(d?.controls.map((c) => c.family))].map((x) => <option key={x}>{x}</option>)}
          </select>
        </Field>
        <Field label="Answer">
          <select className={inputCls} value={f.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">Any</option>
            <option value="not_assessed">Not assessed</option>
            {Object.entries(COMPLIANCE_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </Field>
      </FilterBar>
      {!f.org ? (
        <EmptyState message="Pick a client to see or fill in its assessment." />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : !d ? (
        <Skeleton lines={6} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {([...Object.entries(COMPLIANCE_LABEL), ["not_assessed", "Not assessed"]] as [string, string][]).map(([k, label]) => <StatTile key={k} value={d.counts[k]} label={label} />)}
          </div>
          <p className="text-sm text-slate-500">
            This is your own assessment, not a certification, and it gives no official score. The wording is shortened: <a className={link} href={d.source_url} target="_blank" rel="noreferrer">the official NIST text</a> decides. It covers the systems that hold controlled unclassified information (CUI). Device checks are only hints from {d.devices} {d.devices === 1 ? "device" : "devices"}{d.measured_at ? `, measured ${fmtDate(d.measured_at)}${d.out_of_date ? ", which is old" : ""}` : ""}: they look at a few settings, and never change an answer.
          </p>
          {answering && <ComplianceAnswerForm key={answering.control} orgId={f.org} control={answering} onClose={() => setOpen(null)} />}
          <DataTable caption="Requirements" columns={columns} rows={rows} rowKey={(c) => c.control} empty="No requirements match these filters." />
        </>
      )}
    </div>
  );
}
