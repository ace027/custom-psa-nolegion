// Hand-written types for the RMM API fields the PSA reads (custom-rmm docs/openapi.json).

export type DeviceStatus = "active" | "pending_review" | "flagged";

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
