// C9: one app-wide format for dates, times, durations and percentages.
import { tz } from "@date-fns/tz";
import { format } from "date-fns";

type When = string | null | undefined;
const DASH = "—";
const MINUS = "−";

function parse(iso: When): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

// zone is an IANA name ("Europe/London"); without it the browser's zone is used.
const opts = (zone?: string) => (zone ? { in: tz(zone) } : undefined);

/** 'Sat 12 Dec 2026' */
export function fmtDate(iso: When, zone?: string): string {
  const d = parse(iso);
  return d ? format(d, "EEE d MMM yyyy", opts(zone)) : DASH;
}

/** 'Sat 12 Dec, 14:30' (24-hour, no seconds); 'Sat 12 Dec 2025, 14:30' outside the current year. */
export function fmtDateTime(iso: When, zone?: string): string {
  const d = parse(iso);
  if (!d) return DASH;
  const sameYear = format(d, "yyyy", opts(zone)) === format(new Date(), "yyyy", opts(zone));
  return format(d, sameYear ? "EEE d MMM, HH:mm" : "EEE d MMM yyyy, HH:mm", opts(zone));
}

/** '5 min ago', 'in 2 h', '3 d ago'; the full date (fmtDate) after 7 days. */
export function fmtRelative(iso: When, now: Date = new Date()): string {
  const d = parse(iso);
  if (!d) return DASH;
  const diffMin = Math.round((d.getTime() - now.getTime()) / 60_000);
  const abs = Math.abs(diffMin);
  if (abs < 1) return "just now";
  let text: string;
  if (abs < 60) text = `${abs} min`;
  else if (abs < 24 * 60) text = `${Math.round(abs / 60)} h`;
  else if (abs < 7 * 24 * 60) text = `${Math.round(abs / (24 * 60))} d`;
  else return fmtDate(iso);
  return diffMin < 0 ? `${text} ago` : `in ${text}`;
}

/** Minutes as '1h 05m'; '0h 00m' for 0, '—' for null. */
export function fmtDuration(minutes: number | null | undefined): string {
  if (minutes == null || Number.isNaN(minutes)) return DASH;
  const total = Math.round(Math.abs(minutes));
  const sign = minutes < 0 && total > 0 ? MINUS : "";
  return `${sign}${Math.floor(total / 60)}h ${String(total % 60).padStart(2, "0")}m`;
}

/** A percentage value (12.4 means 12.4 %) as a whole number: '12%', '−5%'. */
export function fmtPercent(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return DASH;
  const r = Math.round(n);
  return r < 0 ? `${MINUS}${-r}%` : `${r === 0 ? 0 : r}%`;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// Split the string rather than new Date(iso): a UTC-midnight date would shift a month back west of UTC.
function periodParts(iso: string): [number, number] | null {
  const m = /^(\d{4})-(\d{2})/.exec(iso);
  const month = m ? Number(m[2]) : 0;
  return m && month >= 1 && month <= 12 ? [Number(m[1]), month] : null;
}

/** Period start '2026-12-01' -> 'Dec 2026'. */
export function fmtPeriod(iso: string): string {
  const p = periodParts(iso);
  return p ? `${MONTHS[p[1] - 1].slice(0, 3)} ${p[0]}` : DASH;
}

/** Period start '2026-12-01' -> 'December 2026'. */
export function fmtPeriodLong(iso: string): string {
  const p = periodParts(iso);
  return p ? `${MONTHS[p[1] - 1]} ${p[0]}` : DASH;
}

/** Today's date as YYYY-MM-DD in a time zone (the business zone; the browser's when not given). */
export function isoDateIn(zone?: string, now: Date = new Date()): string {
  return format(now, "yyyy-MM-dd", opts(zone));
}
