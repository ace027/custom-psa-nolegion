import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, getDay, parse, startOfWeek } from "date-fns";
import { enUS } from "date-fns/locale/en-US";
import { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, dateFnsLocalizer, type EventProps, type Formats, type SlotInfo, type View } from "react-big-calendar";
import dndModule, { type EventInteractionArgs } from "react-big-calendar/lib/addons/dragAndDrop";
import "react-big-calendar/lib/css/react-big-calendar.css";
import "react-big-calendar/lib/addons/dragAndDrop/styles.css";
import { Link, useSearchParams } from "react-router-dom";
import type { Ticket } from "../api";
import { can, useMe } from "../auth";
import {
  cancelAppointment,
  getAvailability,
  getCalendarSyncStatus,
  getOrgTimezone,
  getSchedule,
  listAppointments,
  listStaff,
  schedulingKeys,
  retryErrorText,
  updateAppointment,
  useRetrySync,
  type Appointment,
  type AppointmentListParams,
  type AppointmentPatch,
  type StaffUser,
} from "../scheduling/api";
import {
  backgroundBlocks,
  conflictLabel,
  ageMinutes,
  dropPatch,
  isStale,
  moveSummary,
  oldestFetch,
  toEvents,
  toResources,
  undoPatch,
  type BackgroundBlock,
  type BoardEvent,
  type BoardResource,
} from "../scheduling/board";
import { getOnCallSchedule, listRotations, oncallKeys } from "../scheduling/oncall";
import { BookingDialog } from "../scheduling/BookingDialog";
import "../scheduling/dispatch.css";
import { EditDialog } from "../scheduling/EditDialog";
import { ToSchedulePanel } from "../scheduling/ToSchedulePanel";
import { formatInZone, zoneDayRange, zoneWeekRange } from "../scheduling/zone";
import { Button, ErrorMsg } from "../ui";

/* ---- Calendar setup ---- */

const localizer = dateFnsLocalizer({
  format,
  parse,
  startOfWeek: (d: Date) => startOfWeek(d, { weekStartsOn: 1 }), // matches zoneWeekRange (Monday)
  getDay,
  locales: { "en-US": enUS },
});

interface ShadeItem extends BackgroundBlock {
  id: string;
  title: string;
  shade: true;
}
type CalItem = BoardEvent | ShadeItem;
const isShade = (e: CalItem): e is ShadeItem => "shade" in e;

// The Vite dev server hands this CJS module over as its whole exports object; the build and vitest unwrap it.
const withDragAndDrop =
  (dndModule as unknown as { default?: typeof dndModule }).default ?? dndModule;
const DnDCalendar = withDragAndDrop<CalItem, BoardResource>(Calendar);

const SHADE_CLASS: Record<BackgroundBlock["kind"], string> = { off_hours: "shade-off", time_off: "shade-timeoff", time_off_pending: "shade-pending", outlook: "shade-outlook", oncall: "shade-oncall" };
const SHADE_LABEL: Record<BackgroundBlock["kind"], string> = { off_hours: "Off hours", time_off: "Time off", time_off_pending: "Pending", outlook: "Outlook: busy", oncall: "On call" };
/** Key rows, in display order. Only the kinds on screen are listed. */
const KEY_ROWS: [BackgroundBlock["kind"], string][] = [["off_hours", "Off hours"], ["time_off", "Time off"], ["time_off_pending", "Pending time off"], ["outlook", "Outlook busy"], ["oncall", "On call"]];
const OUTLOOK_LABEL: Record<string, string> = { busy: "Outlook: busy", tentative: "Outlook: tentative", oof: "Outlook: out of office", workingElsewhere: "Outlook: working elsewhere" };
const shadeTitle = (b: BackgroundBlock): string => (b.kind === "oncall" ? `On call: ${b.rotation ?? ""}`.trim() : b.kind === "outlook" ? OUTLOOK_LABEL[b.status ?? "busy"] ?? "Outlook: busy" : SHADE_LABEL[b.kind]);

const hhmm = (d: Date): string => format(d, "HH:mm");
const formats: Formats = {
  timeGutterFormat: "HH:mm",
  dayFormat: "EEE d MMM",
  dayHeaderFormat: "EEEE d MMMM yyyy",
  eventTimeRangeFormat: ({ start, end }) => `${hhmm(start)}–${hhmm(end)}`,
  selectRangeFormat: ({ start, end }) => `${hhmm(start)}–${hhmm(end)}`,
};

function EventBlock({ event }: EventProps<CalItem>) {
  if (isShade(event)) return event.kind === "off_hours" ? null : <span className="shade-label">{event.title}</span>;
  return (
    <span className="dispatch-event">
      <span className="dispatch-event-title">
        {event.conflicts.length > 0 && <span role="img" aria-label="Has conflicts" className="dispatch-warn">⚠</span>}
        {event.appointment.sync?.state === "failed" && (
          <span className="dispatch-syncfail"><span aria-hidden>✖</span><span className="sr-only">Outlook sync failed</span></span>
        )}
        <span>{event.title}</span>
      </span>
      <span className="dispatch-event-time">{hhmm(event.start)}–{hhmm(event.end)}</span>
    </span>
  );
}

const CAL_COMPONENTS = { event: EventBlock };
const eventClass = (e: CalItem) => ({ className: isShade(e) ? SHADE_CLASS[e.kind] : e.conflicts.length > 0 ? "has-conflict" : undefined });

// Owns the clock tick so only this caption re-renders, and only while sync is on.
function OutlookCaption({ fetched }: { fetched: ReturnType<typeof oldestFetch> }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  const caption: { text: string; warn: boolean } =
    fetched === null
      ? { text: "Outlook busy not loaded yet", warn: true }
      : isStale(fetched, now)
        ? { text: `Outlook busy may be out of date (updated ${ageMinutes(fetched, now)} min ago)`, warn: true }
        : { text: `Outlook busy updated ${ageMinutes(fetched, now)} min ago`, warn: false };
  return (
    <p data-testid="outlook-caption" className={caption.warn ? "text-sm font-medium text-amber-800" : "text-sm text-slate-600"}>
      {caption.warn && <span aria-hidden>⚠ </span>}{caption.text}
    </p>
  );
}

/** True under 768 px, where the app shows its bottom tab bar. jsdom has no matchMedia, so tests get the desktop board. */
function usePhone() {
  const q = "(max-width: 767px)";
  const [phone, setPhone] = useState(() => !!window.matchMedia?.(q).matches);
  useEffect(() => {
    const m = window.matchMedia?.(q);
    if (!m) return;
    const on = () => setPhone(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return phone;
}

/* ---- Day helpers (YYYY-MM-DD strings, zone-free) ---- */

const DAY = /^\d{4}-\d{2}-\d{2}$/;
function shiftDay(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function boardDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}
const todayIn = (zone: string): string => formatInZone(new Date().toISOString(), zone, "yyyy-MM-dd");

interface Toast {
  id: number;
  text: string;
  undo?: () => void;
}
interface MoveVars {
  before: Appointment;
  patch: AppointmentPatch;
  undo?: boolean;
}

const uniqueLabels = (a: Appointment): string[] => [...new Set(a.conflicts.map((c) => conflictLabel(c.kind)))];

export default function Dispatch() {
  const { data: me } = useMe();
  const canWrite = can(me, "schedule:write");
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const phone = usePhone();

  const staff = useQuery({ queryKey: schedulingKeys.staff(), queryFn: listStaff });
  const orgZone = useQuery({ queryKey: schedulingKeys.orgTimezone(), queryFn: getOrgTimezone });
  const staffList: StaffUser[] = staff.data ?? [];

  const view: "day" | "week" = params.get("view") === "week" ? "week" : "day";
  const week = view === "week";
  // Week view, and every view on a phone, shows one tech: the chosen one, else the signed-in user, else the first.
  const single = week || phone;
  const dateParam = params.get("date");
  const date = dateParam && DAY.test(dateParam) ? dateParam : orgZone.data ? todayIn(orgZone.data) : null;
  const techParam = Number(params.get("tech"));
  const tech = single
    ? staff.data?.find((s) => s.id === techParam)?.id ?? staff.data?.find((s) => s.id === me?.id)?.id ?? staff.data?.[0]?.id ?? null
    : null;

  const updateParams = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  // Week view renders in the tech's own zone. Reading another user's schedule needs timeoff:approve,
  // so on a 403 the zone comes from the availability row (schedule:read) instead.
  const schedule = useQuery({
    queryKey: schedulingKeys.schedule(tech ?? 0),
    queryFn: () => getSchedule(tech!),
    enabled: week && tech != null,
    retry: false,
  });
  const probe = date ? zoneDayRange(date, "UTC") : { from: "", to: "" };
  const techZone = useQuery({
    queryKey: schedulingKeys.availability({ ...probe, userIds: [tech ?? 0] }),
    queryFn: () => getAvailability({ ...probe, userIds: [tech!] }),
    enabled: week && tech != null && !!date && schedule.isError,
    select: (rows) => rows[0]?.timezone ?? null,
  });
  const zone: string | undefined = week
    ? schedule.data?.timezone ?? (schedule.isError ? techZone.data ?? (techZone.isError ? orgZone.data : undefined) : undefined)
    : orgZone.data;

  const range = zone && date ? (week ? zoneWeekRange(date, zone) : zoneDayRange(date, zone)) : null;
  const apptParams: AppointmentListParams | null = range
    ? single
      ? { from: range.from, to: range.to, withConflicts: true, techId: tech ?? undefined }
      : { from: range.from, to: range.to, withConflicts: true }
    : null;
  const apptKey = apptParams ? schedulingKeys.appointments(apptParams) : schedulingKeys.all;
  const appts = useQuery({
    queryKey: apptKey,
    queryFn: () => listAppointments(apptParams!),
    enabled: !!apptParams && (!single || tech != null),
  });
  const syncStatus = useQuery({ queryKey: schedulingKeys.syncStatus(), queryFn: getCalendarSyncStatus, retry: false, refetchInterval: 60_000 });
  const syncOn = syncStatus.data?.enabled === true;
  const availParams = range ? { from: range.from, to: range.to, userIds: single && tech != null ? [tech] : undefined } : null;
  const avail = useQuery({
    queryKey: availParams ? schedulingKeys.availability(availParams) : schedulingKeys.all,
    queryFn: () => getAvailability(availParams!),
    enabled: !!availParams && (!single || tech != null),
  });

  // On-call shading is optional: if these fail (or are unmocked) the board simply has no bands.
  const rotations = useQuery({ queryKey: oncallKeys.rotations(), queryFn: listRotations, retry: false });
  const shifts = useQuery({
    queryKey: range ? oncallKeys.schedule(range.from, range.to) : oncallKeys.all,
    queryFn: () => getOnCallSchedule(range!.from, range!.to),
    enabled: !!range,
    retry: false,
  });

  /* ---- Feedback: alert for failures, toast with Undo for changes ---- */
  const [alert, setAlert] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastSeq = useRef(0);
  const showToast = (text: string, undo?: () => void) => setToast({ id: ++toastSeq.current, text, undo });
  // The toast holds the only Undo, so it stays while hovered or focused and can be dismissed.
  const [toastHeld, setToastHeld] = useState(false);
  useEffect(() => {
    if (!toast) { setToastHeld(false); return; }
    if (toastHeld) return;
    const t = setTimeout(() => setToast(null), 15000);
    return () => clearTimeout(t);
  }, [toast, toastHeld]);

  const [failuresOpen, setFailuresOpen] = useState(false);
  const retry = useRetrySync({ onError: (e) => setAlert(retryErrorText(e)) });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["scheduling", "appointments"] });
    qc.invalidateQueries({ queryKey: ["scheduling", "availability"] });
    qc.invalidateQueries({ queryKey: schedulingKeys.syncStatus() });
    qc.invalidateQueries({ queryKey: ["tickets", "unscheduled"] });
  };

  const move = useMutation({
    mutationFn: (v: MoveVars) => updateAppointment(v.before.id, v.patch),
    onMutate: async (v) => {
      setAlert(null);
      setToast(null);
      await qc.cancelQueries({ queryKey: apptKey });
      const snapshot = qc.getQueryData<Appointment[]>(apptKey);
      qc.setQueryData<Appointment[]>(apptKey, (old) => old?.map((x) => (x.id === v.before.id ? { ...x, ...v.patch } : x)));
      return { snapshot, key: apptKey };
    },
    onError: (err, _v, ctx) => {
      if (ctx) qc.setQueryData(ctx.key, ctx.snapshot);
      setAlert(err.message);
    },
    onSuccess: (after, v, ctx) => {
      if (ctx) qc.setQueryData<Appointment[]>(ctx.key, (old) => old?.map((x) => (x.id === after.id ? after : x)));
      if (v.undo) return showToast("Change undone");
      const notesChanged = (v.before.notes ?? null) !== (after.notes ?? null);
      const summary = moveSummary(v.before, after, staffList, zone!);
      const text = [summary === "No change" && notesChanged ? "Notes updated" : summary, ...uniqueLabels(after)].join(" · ");
      const back: AppointmentPatch = { ...undoPatch(v.before, after), ...(notesChanged ? { notes: v.before.notes } : {}) };
      showToast(text, () => move.mutate({ before: after, patch: back, undo: true }));
    },
    onSettled: refresh,
  });

  const undoBooking = useMutation({
    mutationFn: (id: number) => cancelAppointment(id, "Undone from the dispatch board"),
    onMutate: () => {
      setAlert(null);
      setToast(null);
    },
    onSuccess: () => showToast("Booking undone"),
    onError: (err) => setAlert(err.message),
    onSettled: refresh,
  });

  /* ---- Dialogs ---- */
  const [booking, setBooking] = useState<{ techId?: number; start?: Date; end?: Date; ticket?: Ticket } | null>(null);
  const [keyOpen, setKeyOpen] = useState(false);
  const [editing, setEditing] = useState<Appointment | null>(null);

  /* ---- Calendar data ---- */
  const resources = useMemo(() => toResources((staff.data ?? []).filter((s) => !single || s.id === tech)), [staff.data, single, tech]);
  const events: BoardEvent[] = useMemo(() => {
    if (!zone || !appts.data) return [];
    const shown = appts.data.filter((a) => a.status !== "cancelled" && (!single || a.tech_id === tech));
    return toEvents(shown, zone);
  }, [appts.data, zone, single, tech]);
  const shades: ShadeItem[] = useMemo(() => {
    if (!zone || !range || !avail.data) return [];
    const rows = single ? avail.data.filter((r) => r.user_id === tech) : avail.data;
    const names = Object.fromEntries((rotations.data ?? []).map((r) => [r.id, r.name]));
    const sh = (shifts.data ?? []).filter((x) => !single || x.user_id === tech);
    return backgroundBlocks(rows, zone, range, sh, names).map((b, i) => ({ ...b, id: `shade-${i}`, title: shadeTitle(b), shade: true as const }));
  }, [avail.data, shifts.data, rotations.data, zone, range?.from, range?.to, single, tech]);
  const outlookFetched = useMemo(() => {
    const rows = avail.data ? (single ? avail.data.filter((r) => r.user_id === tech) : avail.data) : [];
    return oldestFetch(rows);
  }, [avail.data, single, tech]);
  const failures = syncOn ? syncStatus.data?.failures ?? [] : [];
  const failedCount = syncOn ? syncStatus.data?.failed ?? 0 : 0;
  useEffect(() => {
    if (failedCount === 0) setFailuresOpen(false);
  }, [failedCount]);
  const techZones = useMemo(() => new Map((avail.data ?? []).map((r) => [r.user_id, r.timezone])), [avail.data]);

  const tooltip = (e: CalItem): string => {
    if (isShade(e)) return e.kind === "time_off_pending" ? "Pending time off" : e.title;
    const a = e.appointment;
    const lines = [[e.title, a.ticket_subject].filter(Boolean).join(" "), ...uniqueLabels(a)];
    const tz = techZones.get(a.tech_id);
    if (zone && tz && tz !== zone) lines.push(`Tech local: ${formatInZone(a.starts_at, tz)}–${formatInZone(a.ends_at, tz)}`);
    return lines.join("\n");
  };

  const onMove = ({ event, start, end, resourceId }: EventInteractionArgs<CalItem>) => {
    if (!canWrite || !zone || isShade(event)) return;
    const target = {
      start: new Date(start),
      end: new Date(end),
      resourceId: week || resourceId == null ? event.resourceId : Number(resourceId),
    };
    const patch = dropPatch(event.appointment, target, zone);
    if (patch) move.mutate({ before: event.appointment, patch });
  };

  const onSelectSlot = (slot: SlotInfo) => {
    if (!canWrite) return;
    const start = new Date(slot.start);
    const end = slot.action === "click" ? new Date(start.getTime() + 3600_000) : new Date(slot.end);
    setBooking({ techId: week ? tech ?? undefined : slot.resourceId != null ? Number(slot.resourceId) : undefined, start, end });
  };
  const openEvent = (e: CalItem) => {
    if (!isShade(e)) setEditing(e.appointment);
  };

  /* ---- Render ---- */
  const loadError = staff.error ?? orgZone.error ?? appts.error ?? avail.error;
  const header = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-2xl font-bold tracking-tight">Dispatch</h1>
      {!canWrite && me && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">View only</span>}
    </div>
  );
  if (staff.isLoading || orgZone.isLoading) return <div className="space-y-4">{header}<p>Loading…</p></div>;
  if (staff.data && staff.data.length === 0) {
    return <div className="space-y-4">{header}<p className="rounded-lg border border-slate-200 bg-surface p-6 text-slate-500">No active admins or techs</p></div>;
  }

  const hours = range ? Math.round((Date.parse(range.to) - Date.parse(range.from)) / 3600_000) : 24;
  const step = week ? 7 : 1;
  const unit = week ? "week" : "day";
  const shownKinds = new Set(shades.map((b) => b.kind));
  const keyRows = KEY_ROWS.filter(([kind]) => shownKinds.has(kind));
  const hasConflict = events.some((e) => e.conflicts.length > 0);
  // Phones keep Key on the first toolbar row, beside Today and the arrows.
  const keyButton = (
    <Button variant="secondary" className="ml-auto" aria-expanded={keyOpen} aria-controls="dispatch-key" onClick={() => setKeyOpen((o) => !o)}>Key</Button>
  );

  return (
    <div className="space-y-4">
      {header}
      <div className="flex flex-wrap items-end gap-2" role="toolbar" aria-label="Board controls">
        <div className="flex gap-2 max-md:w-full">
          <Button variant="secondary" disabled={!zone} onClick={() => zone && updateParams({ date: todayIn(zone) })}>Today</Button>
          <Button variant="secondary" disabled={!date} aria-label={phone ? `Previous ${unit}` : undefined} onClick={() => date && updateParams({ date: shiftDay(date, -step) })}>
            {phone ? <span aria-hidden>‹</span> : <><span aria-hidden>‹ </span>Previous {unit}</>}
          </Button>
          <Button variant="secondary" disabled={!date} aria-label={phone ? `Next ${unit}` : undefined} onClick={() => date && updateParams({ date: shiftDay(date, step) })}>
            {phone ? <span aria-hidden>›</span> : <>Next {unit}<span aria-hidden> ›</span></>}
          </Button>
          {phone && keyButton}
        </div>
        <label className="text-sm">
          <span className="sr-only">Go to date</span>
          <input type="date" className="rounded-lg border border-slate-300 bg-surface px-2.5 py-1.5 text-sm [@media(pointer:coarse)]:min-h-[44px]" value={date ?? ""} onChange={(e) => DAY.test(e.target.value) && updateParams({ date: e.target.value })} />
        </label>
        <div className="inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="View">
          {(["day", "week"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => updateParams({ view: v === "day" ? null : v })}
              className={`px-3 py-1.5 text-sm [@media(pointer:coarse)]:min-h-[44px] ${view === v ? "bg-blue-600 text-on-accent" : "bg-surface hover:bg-slate-100"}`}>
              {v === "day" ? "Day" : "Week"}
            </button>
          ))}
        </div>
        {single && (
          <label className="text-sm">
            <span className="mr-1 font-medium text-slate-700">Tech</span>
            <select className="rounded-lg border border-slate-300 bg-surface px-2.5 py-1.5 text-sm [@media(pointer:coarse)]:min-h-[44px]" value={tech ?? ""} onChange={(e) => updateParams({ tech: e.target.value })}>
              {staffList.map((s) => <option key={s.id} value={s.id}>{s.display_name}</option>)}
            </select>
          </label>
        )}
        {zone && <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">Times in {zone}</span>}
        {failedCount > 0 && (
          <button type="button" aria-expanded={failuresOpen} aria-controls="sync-failures" onClick={() => setFailuresOpen((o) => !o)}
            className="rounded-full bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-800 ring-1 ring-red-300 [@media(pointer:coarse)]:min-h-[44px]">
            {failedCount} Outlook sync {failedCount === 1 ? "failure" : "failures"}
          </button>
        )}
        {!phone && keyButton}
        {canWrite && !phone && <Button disabled={!zone} onClick={() => setBooking({ techId: tech ?? undefined })}>New booking</Button>}
      </div>
      {keyOpen && (
        <ul id="dispatch-key" className="dispatch-legend" aria-label="Key">
          {keyRows.map(([kind, label]) => <li key={kind}><span aria-hidden className={`swatch ${SHADE_CLASS[kind]}`} />{label}</li>)}
          {hasConflict && <li><span aria-hidden className="swatch swatch-conflict">⚠</span>Conflict</li>}
          {keyRows.length === 0 && !hasConflict && <li>Nothing shaded on screen</li>}
        </ul>
      )}
      {syncOn && avail.data && <OutlookCaption fetched={outlookFetched} />}
      {failedCount > 0 && failuresOpen && (
        <div id="sync-failures" className="rounded-lg border border-red-200 bg-surface p-3 text-sm">
          <p className="mb-1 font-medium">Outlook sync failures</p>
          <ul className="divide-y divide-slate-100">
            {failures.map((f) => (
              <li key={f.appointment_id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span>
                  <Link className="font-medium text-blue-700 hover:underline" to={`/tickets/${f.ticket_id}`}>Ticket #{f.ticket_id}</Link>
                  {" · "}{staffList.find((s) => s.id === f.tech_id)?.display_name ?? `User ${f.tech_id}`}
                  {" · "}<span className="text-red-700">{f.last_error ?? "Unknown error"}</span>
                </span>
                {canWrite && (
                  <Button variant="secondary" className="[@media(pointer:coarse)]:min-h-[44px]" disabled={retry.isPending} aria-label={`Retry Outlook sync for ticket #${f.ticket_id}`} onClick={() => { setAlert(null); retry.mutate(f.appointment_id); }}>Retry</Button>
                )}
              </li>
            ))}
          </ul>
          {failedCount > failures.length && <p className="mt-1 text-xs text-slate-500">Showing the newest {failures.length} of {failedCount}.</p>}
        </div>
      )}
      {!week && hours !== 24 && (
        <p className="text-sm text-amber-800">Clocks change today: this day has {hours} hours.</p>
      )}
      <ErrorMsg error={loadError} />
      {alert && (
        <div role="alert" className="flex items-start justify-between gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          <span>{alert}</span>
          <button type="button" className="underline" onClick={() => setAlert(null)}>Dismiss</button>
        </div>
      )}
      {!zone || !date || appts.isLoading ? (
        <p>Loading…</p>
      ) : (
        <div className="lg:flex lg:items-start lg:gap-4">
          <div className={`dispatch-board min-w-0 lg:flex-1 ${single && !week ? "dispatch-one-col" : ""}`}>
            <DnDCalendar
              localizer={localizer}
              formats={formats}
              culture="en-US"
              toolbar={false}
              view={view as View}
              views={["day", "week"]}
              onView={(v) => updateParams({ view: v === "week" ? "week" : null })}
              date={boardDay(date)}
              onNavigate={(d) => updateParams({ date: format(d, "yyyy-MM-dd") })}
              events={events}
              backgroundEvents={shades}
              resources={week ? undefined : resources}
              resourceIdAccessor={(r) => r.id}
              resourceTitleAccessor={(r) => r.title}
              tooltipAccessor={tooltip}
              step={15}
              timeslots={4}
              scrollToTime={new Date(1970, 0, 1, 7)}
              eventPropGetter={eventClass}
              components={CAL_COMPONENTS}
              selectable={canWrite}
              resizable={canWrite}
              draggableAccessor={(e) => canWrite && !isShade(e)}
              resizableAccessor={(e) => canWrite && !isShade(e)}
              onEventDrop={onMove}
              onEventResize={onMove}
              onSelectSlot={onSelectSlot}
              onSelectEvent={openEvent}
              onKeyPressEvent={(e, ev) => {
                const key = (ev.nativeEvent as KeyboardEvent).key;
                if (key === "Enter" || key === " ") openEvent(e);
              }}
            />
          </div>
          {canWrite && !phone && <ToSchedulePanel onBook={(t) => setBooking({ ticket: t, techId: t.assignee_id ?? undefined })} />}
        </div>
      )}
      {canWrite && phone && (
        <button type="button" aria-label="New booking" disabled={!zone} onClick={() => setBooking({ techId: tech ?? undefined })}
          className="dispatch-fab fixed bottom-20 right-4 z-30 grid h-14 w-14 place-items-center rounded-full bg-blue-600 text-3xl leading-none text-on-accent shadow-card hover:bg-blue-700 disabled:opacity-50">
          <span aria-hidden>+</span>
        </button>
      )}
      <div role="status" aria-live="polite" className="dispatch-toast-region">
        {toast && (
          <div
            className="dispatch-toast"
            onMouseEnter={() => setToastHeld(true)}
            onMouseLeave={() => setToastHeld(false)}
            onFocus={() => setToastHeld(true)}
            onBlur={() => setToastHeld(false)}
            onKeyDown={(e) => { if (e.key === "Escape") setToast(null); }}
          >
            <span>{toast.text}</span>
            {toast.undo && <button type="button" className="font-semibold underline" onClick={toast.undo}>Undo</button>}
            <button type="button" aria-label="Dismiss notification" onClick={() => setToast(null)}>×</button>
          </div>
        )}
      </div>
      {zone && (
        <BookingDialog
          open={booking !== null}
          onClose={() => setBooking(null)}
          initial={booking ?? undefined}
          zone={zone}
          onBooked={(a) => {
            const who = staffList.find((s) => s.id === a.tech_id)?.display_name ?? a.tech_name ?? "tech";
            const text = [`Booked #${a.ticket_number ?? a.ticket_id} with ${who} at ${formatInZone(a.starts_at, zone, "EEE HH:mm")}`, ...uniqueLabels(a)].join(" · ");
            showToast(text, () => undoBooking.mutate(a.id));
          }}
        />
      )}
      {editing && zone && (
        <EditDialog
          appointment={editing}
          zone={zone}
          staff={staffList}
          canWrite={canWrite}
          onClose={() => setEditing(null)}
          onSave={(patch) => move.mutate({ before: editing, patch })}
          onCancelled={() => showToast("Appointment cancelled")}
        />
      )}
    </div>
  );
}
