import type { BusinessHours } from "../api";
import { Field, inputCls } from "../ui";
import TimezoneSelect from "./TimezoneSelect";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const toMin = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));
const allDay = (h: BusinessHours) => h.business_start_minute === 0 && h.business_end_minute === 1440;

/** "Mon, Tue, Wed, 08:00 to 17:00 (America/Chicago)" */
export function describeHours(h: BusinessHours): string {
  const days = h.business_days.length === 7 ? "Every day" : h.business_days.map((d) => DAYS[d]).join(", ");
  return `${days}, ${allDay(h) ? "24 hours" : `${hhmm(h.business_start_minute)} to ${hhmm(h.business_end_minute)}`} (${h.timezone})`;
}

/** Why these hours cannot be saved, or null when they can. */
export function hoursError(h: BusinessHours): string | null {
  if (h.business_days.length === 0) return "Pick at least one day";
  return h.business_start_minute < h.business_end_minute ? null : "Closing time must be after opening time";
}

export default function BusinessHoursFields({ value: v, onChange }: { value: BusinessHours; onChange: (patch: Partial<BusinessHours>) => void }) {
  // A time input cannot hold 24:00, so a midnight close is shown as the last minute of the day.
  const closes = v.business_end_minute === 1440 ? "23:59" : hhmm(v.business_end_minute);
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="sm:col-span-3 sm:max-w-md"><TimezoneSelect value={v.timezone} onChange={(timezone) => onChange({ timezone })} /></div>
      <Field label="Opens"><input className={inputCls} type="time" disabled={allDay(v)} value={hhmm(v.business_start_minute)} onChange={(e) => e.target.value && onChange({ business_start_minute: toMin(e.target.value) })} /></Field>
      <Field label="Closes"><input className={inputCls} type="time" disabled={allDay(v)} value={closes} onChange={(e) => e.target.value && onChange({ business_end_minute: toMin(e.target.value) })} /></Field>
      <label className="flex min-h-11 items-center gap-1 self-end text-sm sm:min-h-9">
        <input type="checkbox" checked={allDay(v)} onChange={(e) => onChange(e.target.checked ? { business_start_minute: 0, business_end_minute: 1440 } : { business_start_minute: 480, business_end_minute: 1020 })} />
        Open 24 hours
      </label>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm sm:col-span-3" role="group" aria-label="Business days">
        {DAYS.map((d, i) => (
          <label key={d} className="flex min-h-11 items-center gap-1 sm:min-h-0">
            <input type="checkbox" checked={v.business_days.includes(i)} onChange={(e) => onChange({ business_days: e.target.checked ? [...v.business_days, i].sort() : v.business_days.filter((x) => x !== i) })} />
            {d}
          </label>
        ))}
      </div>
    </div>
  );
}
