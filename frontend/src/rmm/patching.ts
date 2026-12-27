import type { Tone } from "../components/StatusBadge";

// Missing updates, approvals and schedules (custom-rmm rmm-api patches.rs). The RMM keeps all of it.
export type UpdateState = "pending" | "approved" | "approved_by_rule" | "declined" | "deferred";
export type Decision = "approved" | "declined" | "deferred";
/** "none" takes a decision back. */
export type DecisionChoice = Decision | "none";

interface UpdateBase {
  source: string;
  key: string;
  title: string;
  kb: string[];
  classification: string;
  severity: string | null;
  available_version: string | null;
  released_at: string | null;
  first_seen_at: string;
}
export interface DeviceUpdate extends UpdateBase {
  installed_version: string | null;
  size_bytes: number | null;
  /** Missing from an RMM without approvals. */
  state?: UpdateState;
}
export interface ClientUpdate extends UpdateBase {
  device_count: number;
  /** These are missing from an RMM without approvals. */
  decision?: Decision | null;
  defer_until?: string | null;
  note?: string | null;
  decided_by?: string | null;
  approved_count?: number;
}
export interface UpdateScan {
  source: string;
  attempted_at: string;
  scanned_at: string | null;
  error: string | null;
  restart_required: boolean;
  truncated: boolean;
}
export interface DeviceUpdates {
  scans: UpdateScan[];
  updates: DeviceUpdate[];
}
export interface PatchStatus {
  device_id: string;
  client_id: string;
  site_id: string;
  hostname: string;
  windows_scanned_at: string | null;
  winget_scanned_at: string | null;
  scan_failed: boolean;
  restart_required: boolean;
  missing: number;
  missing_security: number;
  missing_critical: number;
  missing_apps: number;
  oldest_security_released_at: string | null;
  pending?: number;
}
export interface PatchPolicyInput {
  /** Null: the whole client. A site's own schedule replaces it there. */
  site_id: string | null;
  enabled: boolean;
  /** 1 is Monday. */
  days: number[];
  start_time: string;
  duration_minutes: number;
  timezone: string;
  restart: "never" | "if_needed";
  auto_classifications: string[];
  auto_after_days: number;
  auto_apps: string[];
  /** Missing from an RMM that cannot install; such an RMM refuses it too. */
  winget_enabled?: boolean;
}
export interface PatchPolicy extends PatchPolicyInput {
  updated_by: string | null;
  updated_at: string;
  window_starts_at: string | null;
  window_ends_at: string | null;
  /** On, but installs nothing until an admin confirms it. */
  needs_confirmation?: boolean;
  install_confirmed_at?: string | null;
  install_confirmed_by?: string | null;
}
export interface PatchPolicies {
  items: PatchPolicy[];
  /** Whether the RMM can install at all. Missing from an RMM without installing. */
  install_ready?: boolean;
  install_blocked?: string | null;
}
export type RunStatus = "queued" | "running" | "succeeded" | "partial" | "failed" | "expired";
export interface PatchRun {
  id: string;
  client_id: string;
  device_id: string;
  hostname: string;
  cmd_id: string | null;
  status: RunStatus;
  window_starts_at: string;
  window_ends_at: string;
  restart_allowed: boolean;
  restart: "none" | "pending" | "restarting" | null;
  error: string | null;
  created_at: string;
  finished_at: string | null;
  update_count: number;
  installed_count: number;
  failed_count: number;
}
export type UpdateOutcome = "installed" | "failed" | "skipped" | "not_needed";
export interface PatchRunDetail {
  run: PatchRun;
  updates: { source: string; key: string; title: string; outcome: UpdateOutcome | null; error: string | null }[];
}

/** The most updates one decision may name. */
export const MAX_DECISIONS = 200;
export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const CLASS_LABEL: Record<string, string> = {
  critical: "Critical", security: "Security", definition: "Definition", rollup: "Rollup", service_pack: "Service pack",
  feature: "Feature pack", upgrade: "Windows upgrade", driver: "Driver", tool: "Tool", app: "App", other: "Other",
};
export const SEVERITY: Record<string, { label: string; tone: Tone }> = {
  critical: { label: "Critical", tone: "danger" },
  important: { label: "Important", tone: "warning" },
  moderate: { label: "Moderate", tone: "neutral" },
  low: { label: "Low", tone: "neutral" },
};
export const STATE: Record<UpdateState, { label: string; tone: Tone }> = {
  pending: { label: "Not decided", tone: "neutral" },
  approved: { label: "Approved", tone: "success" },
  approved_by_rule: { label: "Approved by schedule", tone: "success" },
  declined: { label: "Declined", tone: "danger" },
  deferred: { label: "Deferred", tone: "info" },
};
export const RUN_STATUS: Record<RunStatus, { label: string; tone: Tone }> = {
  queued: { label: "Waiting for the device", tone: "info" },
  running: { label: "Installing", tone: "info" },
  succeeded: { label: "Done", tone: "success" },
  partial: { label: "Partly installed", tone: "warning" },
  failed: { label: "Failed", tone: "danger" },
  expired: { label: "Never started", tone: "warning" },
};
export const OUTCOME: Record<UpdateOutcome, { label: string; tone: Tone }> = {
  installed: { label: "Installed", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
  skipped: { label: "Skipped, no time left", tone: "warning" },
  not_needed: { label: "No longer needed", tone: "neutral" },
};
export const RESTART: Record<NonNullable<PatchRun["restart"]>, string> = { none: "Not needed", pending: "Still needed", restarting: "Restarted" };
/** The decision that still counts: a deferral that has run out does not. */
export const decisionOf = (u: Pick<ClientUpdate, "decision" | "defer_until">): Decision | null =>
  u.decision === "deferred" && u.defer_until && Date.parse(u.defer_until) <= Date.now() ? null : (u.decision ?? null);
/** The RMM lists at most this many updates for a client. */
export const MAX_LISTED = 2000;
export const MAX_AFTER_DAYS = 90;
export const DURATIONS = [30, 60, 90, 120, 180, 240, 360, 480, 720];

export const updateId = (u: Pick<UpdateBase, "source" | "key">) => `${u.source}|${u.key}`;

/** "Mon, Tue and Sat"; every day reads "Every day". */
export function dayText(days: number[]): string {
  const names = [...new Set(days)].sort((a, b) => a - b).map((d) => DAYS[d - 1]?.slice(0, 3) ?? "?");
  if (names.length === 7) return "Every day";
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** What a device's row says about its updates. A device that was never scanned is not up to date. */
export function deviceState(s: PatchStatus): { label: string; tone: Tone } {
  if (!s.windows_scanned_at && !s.winget_scanned_at) return s.scan_failed ? { label: "Scan failed", tone: "danger" } : { label: "Not scanned", tone: "warning" };
  if (s.scan_failed) return { label: "Last scan failed", tone: "warning" };
  if (s.missing > 0) return { label: "Updates missing", tone: s.missing_security > 0 ? "danger" : "info" };
  return s.windows_scanned_at && s.winget_scanned_at ? { label: "Up to date", tone: "success" } : { label: "Partly scanned", tone: "warning" };
}

export const blankPolicy = (site_id: string | null, canWinget: boolean): PatchPolicyInput => ({
  site_id, enabled: false, days: [], start_time: "22:00", duration_minutes: 120,
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", restart: "never", auto_classifications: [], auto_after_days: 7, auto_apps: [],
  ...(canWinget ? { winget_enabled: false } : {}),
});

/** Only what the RMM takes, without what it adds. */
export const policyInput = (p: PatchPolicy): PatchPolicyInput => ({
  site_id: p.site_id, enabled: p.enabled, days: p.days, start_time: p.start_time, duration_minutes: p.duration_minutes, timezone: p.timezone,
  restart: p.restart, auto_classifications: p.auto_classifications, auto_after_days: p.auto_after_days, auto_apps: p.auto_apps,
  ...(p.winget_enabled === undefined ? {} : { winget_enabled: p.winget_enabled }),
});
