// Portal dates: the staff formats (C9) shown in the company time zone, not the visitor's.
import { fmtDate, fmtDateTime, fmtRelative } from "../format";

/** 'Thu 17 Dec 2026'. A plain date (YYYY-MM-DD) is kept as written, never shifted by a zone. */
export const pDate = (iso: string | null | undefined, zone?: string) =>
  iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? fmtDate(`${iso}T12:00:00Z`, "UTC") : fmtDate(iso, zone);

/** 'Thu 17 Dec, 14:30' */
export const pDateTime = (iso: string | null | undefined, zone?: string) => fmtDateTime(iso, zone);

export const pRelative = (iso: string | null | undefined) => fmtRelative(iso);

/** 'Thu 17 Dec, 14:30 – 15:30' */
export function pTimeRange(start: string, end: string, zone?: string) {
  return `${fmtDateTime(start, zone)} – ${fmtDateTime(end, zone).slice(-5)}`;
}

/** ' (Chicago time)' only when the visitor's browser zone differs from the company zone; '' otherwise. */
export function zoneNote(zone?: string | null) {
  if (!zone || Intl.DateTimeFormat().resolvedOptions().timeZone === zone) return "";
  return ` (${zone.split("/").pop()!.replace(/_/g, " ")} time)`;
}
