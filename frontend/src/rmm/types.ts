// Hand-written types for the RMM API fields the PSA reads (custom-rmm docs/openapi.json).

export type DeviceStatus = "active" | "pending_review" | "flagged" | "rejected" | "merged" | "archived";

export interface RmmAgent {
  id: string;
  version: string;
  status: string;
  last_seen?: string | null;
}

export interface RmmDevice {
  id: string;
  client_id: string;
  site_id: string;
  hostname: string;
  os_family: string;
  os_version: string | null;
  status: DeviceStatus;
  offline_since: string | null;
  agent: RmmAgent | null;
  updated_at: string;
  change_seq: number;
  /** Set on a held re-enrollment when the match is in the same client. */
  possible_clone_of?: string | null;
  merged_into?: string | null;
}

export interface RmmVolume {
  mount?: string;
  total_bytes?: number;
  free_bytes?: number;
}

export interface RmmDeviceDetail extends RmmDevice {
  cpu_model?: string | null;
  cpu_cores?: number | null;
  ram_bytes?: number | null;
  disk_total_bytes?: number | null;
  disk_free_bytes?: number | null;
  last_boot?: string | null;
  inventory_at?: string | null;
  volumes: RmmVolume[];
  created_at: string;
}

export interface RmmPage<T> {
  items: T[];
  next_cursor: string | null;
}

export interface RmmEvent {
  id: string | number;
  at: string;
  type: string;
  before: unknown;
  after: unknown;
  client_id: string;
  device_id: string;
}

export interface RmmAuditItem {
  id: string | number;
  at: string;
  actor: string;
  action: string;
  target: string | null;
  detail: unknown;
  client_id: string | null;
}

export interface RmmMetricPoint {
  t: string;
  min: number;
  avg: number;
  max: number;
  count: number;
}

export interface RmmMetrics {
  metric: string;
  from: string;
  to: string;
  bucket_secs: number;
  points: RmmMetricPoint[];
}

export interface RmmContextSite {
  site_id: number;
  name: string;
  rmm_site_id: string | null;
}

export interface RmmContextClient {
  organization_id: number;
  name: string;
  rmm_client_id: string;
  sites: RmmContextSite[];
}

export interface RmmContext {
  clients: RmmContextClient[];
}

export interface DevicePsa {
  organization: { id: number; name: string } | null;
  asset: { id: number; name: string } | null;
  open_tickets: { id: number; subject: string; status: string }[];
}

// Actions, runs and bulk actions (custom-rmm rmm-recipe ParamSpec, rmm-api actions.rs and bulk.rs).
export interface CatalogParam {
  name: string;
  kind: "string" | "int" | "bool" | "enum";
  required: boolean;
  enum_values?: string[];
  max_len?: number | null;
  min?: number | null;
  max?: number | null;
}

export interface CatalogItem {
  id: string;
  content_id: string;
  version: number | string;
  title: string;
  capability: string;
  reversible: boolean;
  min_agent_version?: string | null;
  /** Empty: signed without a list, so not limited. Missing from an RMM older than platforms. */
  platforms?: string[];
  /** Plain text, maybe with line breaks. Null: signed without one. Missing from an RMM older than descriptions. */
  description?: string | null;
  params: CatalogParam[];
  uploaded_at: string;
}

export type RunStatus = "queued" | "succeeded" | "failed" | "rolled_back" | "rejected" | "expired";

export interface RunItem {
  cmd_id: string;
  client_id: string;
  agent_id: string;
  device_id: string;
  definition_content_id: string;
  requested_by: string | null;
  status: RunStatus;
  reason: string | null;
  created_at: string;
  finished_at: string | null;
}

export interface RunStage {
  stage: string;
  ok: boolean;
  detail?: string;
}

export interface ActionRun {
  cmd_id: string;
  status: RunStatus;
  reason: string | null;
  stages: RunStage[] | null;
  created_at: string;
  finished_at: string | null;
}

export interface PreviewResponse {
  devices: { device_id: string; agent_id: string; hostname: string }[];
  /** Matching devices that cannot run the action. Missing from an RMM older than platforms. */
  skipped?: { device_id: string; hostname: string; reason: string }[];
  count: number;
  cap: number;
  confirmation_token: string;
  expires_at: string;
}

export interface ExecuteResponse {
  bulk_id: string;
  count: number;
  agent_ids: string[];
}

// Remote shell (custom-rmm rmm-api shell.rs) and GET /auth/rmm/status.
export interface RmmStatus {
  connected: boolean;
  configured: boolean;
  connect_url: string;
  /** 'wss://host[:port]' of the RMM API; null when no RMM is configured. */
  ws_base: string | null;
}

export type ShellKind = "sh" | "cmd" | "powershell" | "tools"; // tools: services, processes and registry instead of a terminal

/** Windows only: the account the shell runs as. */
export type RunAs = "system" | "user";

export interface ShellGrantResponse {
  grant_id_b64url: string;
  grant_cbor_b64url: string;
  challenge_b64url: string;
  rp_id: string;
  allow_credentials: string[];
  /** Unix seconds. */
  open_by: number;
}

export interface ShellOpenResponse {
  session_id: string;
  ws_ticket: string;
  /** Relay path with the ticket; connect to ws_base + ws_url. */
  ws_url: string;
}

/** The RMM audit action written when a shell session is opened (shell.rs). */
export const SHELL_OPEN_ACTION = "shell.open";

// Webhooks, dead letters and the signed catalog upload (custom-rmm rmm-api webhooks.rs, catalog).
export const RMM_WEBHOOK_EVENTS = [
  "device.created",
  "device.updated",
  "device.online",
  "device.offline",
  "action_run.queued",
  "action_run.updated",
  "action_run.finished",
  "patch_run.finished",
  "enrollment_token.used",
  "client.offboarded",
  "ticket.requested",
] as const;

export interface RmmWebhook {
  id: string;
  url: string;
  event_types: string[];
  client_ids: string[] | null;
  status: string;
  created_at: string;
  created_by: string | null;
  updated_at: string;
  has_prev_secret: boolean;
  prev_expires_at: string | null;
}

/** Create answer; the secret is shown once. Rotate answers with just { secret }. */
export interface RmmWebhookCreated {
  id: string;
  url: string;
  event_types: string[];
  client_ids: string[] | null;
  secret: string;
}

export interface RmmDeadLetter {
  delivery_id: string;
  event_id: string;
  event_type: string;
  resource_type: string;
  resource_id: string;
  attempts: number;
  last_status: number | null;
  last_error: string | null;
  created_at: string;
}

export interface RmmDeadLetterPage {
  items: RmmDeadLetter[];
  next_before: string | null;
}

/** PUT catalog answer: 201 when new, 200 when already stored. */
export interface RmmCatalogEntry {
  content_id: string;
  id: string;
  version: number | string;
  capability: string;
  new: boolean;
}

// Writing actions (custom-rmm rmm-api drafts.rs and rmm-recipe definition.rs).
export type ActionArg = { lit: string | number | boolean | null } | { param: string } | { snapshot: string };

export interface ActionStep {
  block: string;
  args: Record<string, ActionArg>;
  retries: number;
  on_fail: "abort" | "continue";
}

export type StageKey = "precheck" | "steps" | "verify" | "rollback";

/** The definition being written. Numbers are null while their field is empty. */
export interface ActionDefinition extends Record<StageKey, ActionStep[]> {
  id: string;
  title: string;
  capability: string;
  reversible: boolean;
  max_autonomy: number;
  min_agent_version: string;
  platforms?: string[];
  description?: string;
  timeout_s: number | null;
  params: CatalogParam[];
}

export interface ActionBlock {
  name: string;
  capability: string;
  /** literal_only: written in the action itself, never taken from a parameter (script text). */
  args: { name: string; kind: "string" | "int" | "bool"; required: boolean; literal_only?: boolean }[];
  produces_snapshot: boolean;
}

export interface ActionBlockList {
  blocks: ActionBlock[];
  capabilities: { name: string; block_capabilities: string[]; enabled: boolean }[];
  /** Missing from an RMM older than platforms, which refuses a definition that has them. */
  platforms?: string[];
  limits: { max_steps: number; max_retries: number; max_timeout_s: number; max_params: number; default_max_len: number; max_string_len: number; lowest_min_agent_version?: string;
    /** In bytes. Missing from an RMM older than descriptions, which refuses a definition that has one. */
    max_description?: number;
    /** These three are missing from an RMM without script.run. */
    script_first_line?: string; max_script_bytes?: number; script_min_agent_version?: string };
}

export type DraftState = "draft" | "submitted" | "published";

export interface ActionDraftItem {
  id: string;
  action_id: string;
  title: string;
  state: DraftState;
  revision: number;
  version: number | null;
  content_id: string | null;
  author: string;
  updated_by: string;
  reject_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface ActionDraft extends ActionDraftItem {
  definition: unknown; // any JSON object: read it with toDefinition()
}

export interface RmmTechnician {
  id: string;
  name: string;
}
