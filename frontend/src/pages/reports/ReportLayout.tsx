import { format } from "date-fns";
import { ReactNode, useRef } from "react";
import FilterBar from "../../components/FilterBar";
import PageHeader from "../../components/PageHeader";
import { ErrorState, Skeleton } from "../../components/States";
import useUrlState from "../../components/useUrlState";
import { fmtDuration } from "../../format";
import { Field, inputCls } from "../../ui";
import { reportTabs } from "./ReportsTabs";

// A2: one layout for every report page: header with period and CSV, tab row, filter bar, method
// note, then the table. The first load shows a skeleton; a refetch keeps the old table and says so.

export const PRESETS = [["month", "This month"], ["last_month", "Last month"], ["quarter", "This quarter"], ["custom", "Custom"]] as const;
export const RANGE_ERROR = "From must be on or before To.";
/** Hover/scroll cue for the sticky first column (DataTable makes it sticky). */
export const STICKY = "border-r border-slate-100 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.12)]";

const iso = (d: Date) => format(d, "yyyy-MM-dd");
const day = (s: string) => new Date(`${s}T00:00:00`);

/** Preset -> inclusive local dates; open periods end today. */
export function presetDates(range: string, now = new Date()): { from: string; to: string } {
  const y = now.getFullYear();
  const m = now.getMonth();
  if (range === "last_month") return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
  if (range === "quarter") return { from: iso(new Date(y, m - (m % 3), 1)), to: iso(now) };
  return { from: iso(new Date(y, m, 1)), to: iso(now) };
}

/** '1–16 Dec 2026', '28 Nov – 16 Dec 2026', or both years in full. */
export function periodLabel(from: string, to: string): string {
  const a = day(from);
  const b = day(to);
  if (from === to) return format(b, "d MMM yyyy");
  if (format(a, "yyyy-MM") === format(b, "yyyy-MM")) return `${format(a, "d")}–${format(b, "d MMM yyyy")}`;
  if (a.getFullYear() === b.getFullYear()) return `${format(a, "d MMM")} – ${format(b, "d MMM yyyy")}`;
  return `${format(a, "d MMM yyyy")} – ${format(b, "d MMM yyyy")}`;
}

/** 9000 bp -> '90.0 %'; null -> '—'. */
export const pct = (bp: number | null | undefined) => (bp == null ? "—" : `${(bp / 100).toFixed(1)} %`);
/** Minutes as '1h 05m'; '—' for no value. */
export const dur = fmtDuration;

/** Period and group in the URL. An invalid range (From after To) keeps the last good one. */
export function useReportRange() {
  const [u, set, reset] = useUrlState({ range: "month", from: "", to: "", group: "" });
  const preset = PRESETS.some(([k]) => k === u.range) ? u.range : "month";
  const base = presetDates(preset);
  const cur = { from: u.from || base.from, to: u.to || base.to };
  const ok = cur.from <= cur.to;
  const last = useRef(cur);
  if (ok) last.current = cur;
  const range = ok ? cur : last.current;
  const pick = (r: string) => {
    const d = r === "custom" ? range : presetDates(r);
    set({ range: r, from: d.from, to: d.to }, { replace: true });
  };
  return {
    u, set, reset, range, pick, preset,
    error: ok ? null : RANGE_ERROR,
    activeCount: (preset !== "month" ? 1 : 0) + (u.group ? 1 : 0),
  };
}

/** The Period select, plus From/To when Custom. `from`/`to` are the URL values. */
export function PeriodFields({ presets = PRESETS, range, from, to, onRange, onDates }: {
  presets?: readonly (readonly [string, string])[];
  range: string;
  from: string;
  to: string;
  onRange: (r: string) => void;
  onDates: (d: { from?: string; to?: string }) => void;
}) {
  return (
    <>
      <Field label="Period">
        <select className={inputCls} value={range} onChange={(e) => onRange(e.target.value)}>
          {presets.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
      </Field>
      {range === "custom" && (
        <>
          <Field label="From"><input className={inputCls} type="date" value={from} onChange={(e) => onDates({ from: e.target.value })} /></Field>
          <Field label="To"><input className={inputCls} type="date" value={to} onChange={(e) => onDates({ to: e.target.value })} /></Field>
        </>
      )}
    </>
  );
}

/** PeriodFields wired to useReportRange(); editing a date switches to Custom. */
export function ReportPeriod({ r }: { r: ReturnType<typeof useReportRange> }) {
  return (
    <PeriodFields
      range={r.preset}
      from={r.u.from || r.range.from}
      to={r.u.to || r.range.to}
      onRange={r.pick}
      onDates={(d) => r.set({ range: "custom", from: r.range.from, to: r.range.to, ...d }, { replace: true })}
    />
  );
}

type QueryLike = { isLoading: boolean; isFetching: boolean; data: unknown; error: unknown; refetch: () => unknown };

export default function ReportLayout({ title, subtitle, csv, tabs = true, filters, activeCount = 0, onReset, filterError, note, q, children }: {
  title: string;
  subtitle?: ReactNode;
  csv?: string;
  /** The Reports tab row; off for the billing reports. */
  tabs?: boolean;
  filters?: ReactNode;
  activeCount?: number;
  onReset?: () => void;
  filterError?: string | null;
  note?: ReactNode;
  q?: QueryLike;
  children: ReactNode;
}) {
  return (
    <div className="space-y-4">
      <PageHeader
        title={title}
        subtitle={subtitle}
        tabs={tabs ? reportTabs : undefined}
        actions={csv && (
          <a href={csv} className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-surface px-3 py-1.5 text-sm font-medium hover:bg-slate-100">Download CSV</a>
        )}
      />
      {filters && <FilterBar activeCount={activeCount} onReset={onReset ?? (() => {})}>{filters}</FilterBar>}
      {filterError && <p role="alert" className="text-sm text-red-700">{filterError}</p>}
      {note && <p className="text-xs text-slate-500">{note}</p>}
      {q?.isFetching && q.data != null && <p role="status" className="text-sm text-slate-500">Updating…</p>}
      {q?.isLoading ? <Skeleton lines={5} /> : q?.error && q.data == null ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : children}
    </div>
  );
}
