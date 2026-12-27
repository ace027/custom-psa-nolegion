import { clientApiPath } from "./clientScope";
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  const res = await fetch(`/api/v1${path}`, {
    credentials: "same-origin",
    ...rest,
    headers: {
      // Required by the API on every state-changing request (CSRF defense in depth).
      "X-Requested-With": "psa",
      ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = await res.json();
      // The PSA answers {detail}; the RMM, behind the proxy, answers {error}.
      const detail = body.detail ?? body.error;
      if (detail !== undefined) message = typeof detail === "string" ? detail : JSON.stringify(detail);
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, message);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

export type Role = "admin" | "manager" | "tech" | "billing" | "read_only";
export const ROLES: Role[] = ["admin", "manager", "tech", "billing", "read_only"];
/** Roles that can be assigned tickets and booked (backend ASSIGNABLE_ROLES / BOOKABLE_ROLES). */
export const isAssignable = (u: { is_active: boolean; role: Role }) => u.is_active && (u.role === "admin" || u.role === "manager" || u.role === "tech");
export const ROLE_HELP: Record<Role, string> = {
  admin: "Everything, including users, integrations, API keys and settings.",
  manager: "Tech work plus approvals, reports, the audit log, read-only invoices and service settings.",
  tech: "Tickets, time, schedule, quotes and parts on tickets; no invoices or purchasing.",
  billing: "Invoices, payments, purchasing and billing reports.",
  read_only: "Can look at tickets, clients and the catalog; changes nothing.",
};

export interface Me {
  id: number;
  email: string;
  display_name: string;
  role: Role;
  permissions: string[];
  notify_assigned: boolean;
  notify_sla: boolean;
  notify_reply: boolean;
  notify_timesheet: boolean;
  /** The install runs the Azure setup wizard (ONBOARDING_ENABLED). */
  onboarding_enabled: boolean;
  /** The company switch for staff ticket emails (Settings). */
  staff_emails_enabled: boolean;
}
/** Rail bookmarks: ordered nav page ids, or null until the person changes them (role defaults). */
export interface Bookmarks {
  items: string[] | null;
}
export interface User extends Omit<Me, "permissions" | "notify_assigned" | "notify_sla" | "notify_reply" | "notify_timesheet" | "onboarding_enabled" | "staff_emails_enabled"> {
  is_active: boolean;
  last_login_at: string | null;
  entra_tenant_id: string | null;
}
/** A Users page row: a user plus their cost rate from GET /users/cost-rates (null when not set). */
export interface UserListItem extends User {
  cost_rate_cents: number | null;
}
export interface Organization {
  id: number;
  uuid: string;
  rmm_client_id: string | null;
  name: string;
  status: "active" | "inactive" | "prospect";
  billing_address: string | null;
  notes: string | null;
  assets_published: boolean;
  security_published?: boolean;
  entra_tenant_id?: string | null;
  archived_at: string | null;
}
export interface Site {
  id: number;
  uuid: string;
  organization_id: number;
  name: string;
  address_line1: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  archived_at: string | null;
}
export interface Contact {
  portal_access: boolean;
  portal_org_tickets: boolean;
  portal_assets: boolean;
  portal_quotes: boolean;
  portal_security?: boolean;
  id: number;
  uuid: string;
  organization_id: number;
  site_id: number | null;
  name: string;
  email: string | null;
  phone: string | null;
  title: string | null;
  is_primary: boolean;
  is_billing_contact: boolean;
  entra_linked?: boolean;
  archived_at: string | null;
}
export interface Page<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}
export interface AuditEntry {
  id: number;
  occurred_at: string;
  actor_type: string;
  actor_id: number | null;
  action: string;
  entity_type: string | null;
  entity_id: number | null;
  organization_id: number | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  detail: Record<string, unknown> | null;
  actor_name: string | null;
  organization_name: string | null;
  summary: string;
  changes: { field: string; label: string; before: unknown; after: unknown }[];
}

// ---- Phase 2 ----
export type TicketStatus = "new" | "open" | "waiting_on_customer" | "resolved" | "closed";
export const STATUSES: TicketStatus[] = ["new", "open", "waiting_on_customer", "resolved", "closed"];
export const STATUS_LABEL: Record<TicketStatus, string> = {
  new: "New",
  open: "Open",
  waiting_on_customer: "Waiting on customer",
  resolved: "Resolved",
  closed: "Closed",
};
export interface TicketStatusRow extends Lookup {
  behavior: TicketStatus;
  position: number;
}
export type FieldType = "text" | "number" | "date" | "dropdown" | "checkbox";
export interface CustomFieldDef extends Lookup {
  ticket_type_id: number;
  field_type: FieldType;
  options: string[] | null;
  required: boolean;
  client_visible: boolean;
  position: number;
}
export type LinkRelation = "related" | "duplicate_of" | "has_duplicate" | "parent" | "child";
export interface TicketLink {
  id: number;
  relation: LinkRelation;
  ticket_id: number;
  number: number;
  subject: string;
  status: TicketStatus;
  status_name: string;
}
/** A linked ticket as the ticket list carries it: no link id, so it can be shown but not removed. */
export type TicketListLink = Omit<TicketLink, "id">;
export interface Csat {
  sent_to: string;
  requested_at: string;
  rating: number | null;
  comment: string | null;
  responded_at: string | null;
}
export interface CsatSummary {
  days: number;
  requested: number;
  responses: number;
  average: number | null;
  distribution: Record<string, number>;
}
export type SlaState = "none" | "ok" | "at_risk" | "breached" | "paused" | "done";

export type TicketSource = "manual" | "email" | "portal" | "rmm" | "api" | "rule" | "project" | "security";
export interface Ticket {
  id: number;
  number: number;
  organization_id: number | null;
  organization_name: string | null;
  contact_id: number | null;
  contact_name: string | null;
  site_id: number | null;
  queue_id: number;
  queue_name: string;
  category_id: number | null;
  category_name: string | null;
  priority_id: number;
  priority_name: string;
  priority_rank: number;
  status: TicketStatus;
  status_id?: number;
  status_name?: string;
  type_id?: number | null;
  type_name?: string | null;
  custom_values?: Record<string, unknown>;
  assignee_id: number | null;
  assignee_name: string | null;
  subject: string;
  description: string | null;
  source: TicketSource;
  external_ref: string | null;
  asset_id?: number | null;
  asset_name?: string | null;
  project_id?: number | null;
  project_name?: string | null;
  requester_email: string | null;
  needs_triage: boolean;
  sla_state: SlaState;
  sla_first_response_due: string | null;
  sla_resolution_due: string | null;
  first_responded_at: string | null;
  agreement_id?: number | null;
  created_at: string;
  updated_at: string;
  /** Only on rows of GET /tickets. */
  links?: TicketListLink[];
}
export interface Note {
  id: number;
  author_name: string | null;
  author_email: string | null;
  author_type: "human" | "system" | "ai";
  visibility: "internal" | "customer";
  source: string;
  body: string;
  created_at: string;
  email_status: string | null;
}
export interface TimeEntry {
  id: number;
  user_id: number;
  work_type_id: number;
  work_date: string;
  minutes_actual: number;
  minutes_billable: number;
  billable: boolean;
  entry_type: "labour" | "automation";
  note: string | null;
  voided_at: string | null;
  agreement_id?: number | null;
  invoice_line_id?: number | null;
}
export interface Timer {
  ticket_id: number | null;
  ticket_number: number | null;
  ticket_subject: string | null;
  work_type_id: number | null;
  category_id: number | null;
  category_name: string | null;
  billable: boolean;
  note: string | null;
  started_at: string;
  elapsed_seconds: number;
}
export interface TimesheetEntry {
  kind: "ticket" | "internal";
  id: number;
  work_date: string;
  label: string;
  detail: string | null;
  /** Work type id (ticket time) or category id (internal time). */
  type_id: number;
  entry_type: "labour" | "automation";
  ticket_id: number | null;
  minutes_actual: number;
  minutes_billable: number;
  billable: boolean;
  note: string | null;
  invoiced: boolean;
}
export interface Timesheet {
  status: "open" | "submitted" | "approved" | "returned";
  return_reason: string | null;
  user_id: number;
  user_name: string;
  week_start: string;
  week_end: string;
  total_minutes: number;
  billable_minutes: number;
  internal_minutes: number;
  days: { date: string; minutes: number; billable_minutes: number }[];
  entries: TimesheetEntry[];
  /** What someone else (an admin) did to this person's time. */
  changes?: { at: string; by: string; action: "added" | "changed" | "voided"; label: string; work_date: string; minutes_before: number | null; minutes_after: number }[];
}
export interface Receipt {
  id: number;
  filename: string;
  content_type: string;
  size_bytes: number;
}
export interface Expense {
  id: number;
  user_id: number;
  user_name: string;
  expense_date: string;
  kind: "expense" | "mileage";
  category_id: number | null;
  category_name: string | null;
  description: string;
  miles: string | null;
  mileage_rate_cents: number | null;
  amount_cents: number;
  reimbursable: boolean;
  billable: boolean;
  taxable: boolean;
  markup_bp: number;
  client_price_cents: number;
  organization_id: number | null;
  organization_name: string | null;
  ticket_id: number | null;
  invoiced: boolean;
  voided_at: string | null;
  reimbursed_on?: string | null;
  reimbursement_reference?: string | null;
  receipts: Receipt[];
}
export interface TimesheetQueueRow {
  id: number;
  user_id: number;
  user_name: string;
  week_start: string;
  status: "submitted" | "approved" | "returned";
  submitted_at: string | null;
  approved_at: string | null;
  return_reason: string | null;
  total_minutes: number;
}
export interface Attachment {
  id: number;
  filename: string;
  size_bytes: number;
  source?: string;
  uploaded_by_name?: string | null;
  scan_status?: ScanStatus;
  scan_signature?: string | null;
}
export type ScanStatus = "not_scanned" | "pending" | "clean" | "infected" | "failed";
export interface Lookup {
  id: number;
  name: string;
  archived_at: string | null;
}
export interface Queue extends Lookup {
  is_default: boolean;
}
export interface Priority extends Lookup {
  rank: number;
  first_response_minutes: number | null;
  resolution_minutes: number | null;
  is_default: boolean;
}
export interface CannedResponse extends Lookup {
  body: string;
}
export interface BulkResult {
  updated: number;
  failed: { id: number; error: string }[];
}
export interface SearchHit {
  kind: "ticket" | "organization" | "contact" | "asset";
  id: number;
  title: string;
  subtitle: string | null;
  organization_id: number | null;
}
export interface Holiday {
  id: number;
  on_date: string;
  name: string;
  open_minute: number | null;
  close_minute: number | null;
}
export interface BusinessHours {
  timezone: string;
  business_days: number[]; // 0 = Monday
  business_start_minute: number;
  business_end_minute: number;
}
/** A client's own hours; the API answers null while it uses the company hours. */
export interface ClientHours extends BusinessHours {
  observe_holidays: boolean;
}
export interface AppSettings {
  auto_ack_enabled: boolean;
  auto_ack_subject: string;
  auto_ack_body: string;
  escalation_email: string | null;
  accounting_mailbox: string | null;
  escalation_bump_priority: boolean;
  csat_enabled: boolean;
  mileage_rate_cents: number;
  company_name: string | null;
  company_address: string | null;
  invoice_footer: string | null;
  support_email: string | null;
  support_phone: string | null;
  timezone: string;
  business_days: number[];
  business_start_minute: number;
  business_end_minute: number;
  billing_increment_minutes: number;
  sla_at_risk_percent: number;
  statement_subject: string;
  statement_body: string;
  notify_staff: boolean;
  timesheet_reminders_enabled: boolean;
  portal_enabled: boolean;
  invoice_email_subject: string;
  invoice_email_body: string;
  auto_prepare_invoice_emails: boolean;
  auto_prepare_reminders: boolean;
  auto_prepare_statements: boolean;
  auto_send_billing_emails: boolean;
  auto_send_delay_hours: number;
  logo_id: number | null;
  reminder_min_gap_days: number;
  late_fee_percent_bp: number;
  late_fee_flat_cents: number;
  late_fee_grace_days: number;
  late_fee_max_per_invoice: number;
  renewal_reminder_days: number[];
  renewal_email: string | null;
  csat_alert_email: string | null;
  warranty_alert_email: string | null;
  warranty_alert_days: number[];
}
export interface Dashboard {
  my_open: Ticket[];
  unassigned: Ticket[];
  sla_at_risk: Ticket[];
  counts: Record<string, number>;
}
export interface MailStatus {
  configured: boolean;
  mailbox: string | null;
  worker_seen_at: string | null;
  last_poll_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  last_error_at: string | null;
  accounting_mailbox: string | null;
  last_send_error: string | null;
  last_send_error_at: string | null;
  messages_ingested: number;
  outbound_pending: number;
  outbound_failed: number;
  tickets_needing_triage: number;
  inbound_set_aside: number;
  scanner_enabled: boolean;
  scanner_checked_at: string | null;
  scanner_error: string | null;
}
export interface SetAsideMail {
  id: number;
  status: "quarantined" | "retry_requested";
  from_email: string | null;
  subject: string | null;
  received_at: string | null;
  error: string;
  attempts: number;
  first_failed_at: string;
  last_failed_at: string;
}

// ---- Phase 3: contracts and invoicing (money = integer cents) ----
export type InvoiceStatus = "draft" | "final" | "void";
export type RunStatus = "draft" | "reviewed" | "finalized" | "cancelled";
export interface Invoice {
  id: number;
  number: string | null;
  organization_id: number;
  organization_name: string;
  status: InvoiceStatus;
  billing_run_id: number | null;
  period_start: string | null;
  period_end: string | null;
  invoice_date: string | null;
  due_date: string | null;
  terms_days: number | null;
  subtotal_cents: number;
  tax_cents: number;
  total_cents: number;
  memo: string | null;
  warnings: string[];
  void_reason: string | null;
  created_at: string;
  paid_cents: number | null;
  written_off_cents: number | null;
  credited_cents: number | null;
  balance_cents: number | null;
  payment_status: "unpaid" | "partial" | "paid" | "written_off" | null;
  is_overdue: boolean;
  days_past_due: number;
}
export interface InvoiceLine {
  id: number;
  kind: "time" | "product" | "agreement" | "manual" | "proration" | "project";
  description: string;
  quantity: string;
  unit_price_cents: number;
  amount_cents: number;
  tax_rate_bp: number;
  tax_cents: number;
}
export interface InvoiceDetail extends Invoice {
  lines: InvoiceLine[];
  payments: {
    application_id: number;
    payment_id: number;
    amount_cents: number;
    received_on: string;
    method: string;
    reference: string | null;
    voided_at: string | null;
    void_reason: string | null;
  }[];
  write_offs: { id: number; amount_cents: number; reason: string; created_at: string; voided_at: string | null; void_reason: string | null }[];
}
export interface Run {
  id: number;
  period_start: string;
  period_end: string;
  status: RunStatus;
  created_at: string;
  reviewed_at: string | null;
  finalized_at: string | null;
  invoice_count: number;
  total_cents: number;
  warnings: string[];
}
export interface RunDetail extends Run {
  invoices: Invoice[];
}
export interface Agreement {
  id: number;
  organization_id: number;
  organization_name: string;
  name: string;
  type: "per_user" | "per_device" | "flat" | "block";
  block_minutes: number | null;
  unit_price_cents: number | null; // null for people without invoice:read
  quantity: number;
  taxable: boolean;
  start_date: string;
  end_date: string | null;
  notes: string | null;
  monthly_amount_cents: number | null; // null for people without invoice:read
  all_inclusive?: boolean;
  rollover?: "expire" | "roll";
  rollover_cap_minutes?: number | null;
}
export interface Product {
  id: number;
  sku: string | null;
  name: string;
  description: string | null;
  unit_price_cents: number;
  cost_cents: number | null;
  taxable: boolean;
  archived_at: string | null;
}
export interface Charge {
  id: number;
  organization_id: number;
  ticket_id: number | null;
  description: string;
  quantity: string;
  unit_price_cents: number;
  taxable: boolean;
  charged_on: string;
  invoice_line_id: number | null;
  voided_at: string | null;
}
export interface WorkTypeBilling {
  id: number;
  name: string;
  rate_cents: number | null;
  taxable: boolean;
  block_covered: boolean;
  archived_at: string | null;
}
export interface InvoiceNumbering {
  format: string;
  next_number: number;
  example: string;
}
export interface OrgBilling {
  payment_terms_days: number;
  tax_rate_bp: number;
  product_tax_rate_bp?: number | null; // null = same as tax_rate_bp
  do_not_remind: boolean;
  late_fees_enabled: boolean;
  auto_send_billing_emails: boolean;
  rates: { work_type_id: number; rate_cents: number }[];
}

// ---- payments ----
export type PaymentMethod = "check" | "ach" | "card" | "cash" | "other";
export const METHODS: PaymentMethod[] = ["check", "ach", "card", "cash", "other"];
export interface Payment {
  id: number;
  organization_id: number;
  organization_name: string;
  amount_cents: number;
  received_on: string;
  method: PaymentMethod;
  reference: string | null;
  notes: string | null;
  status: "active" | "void";
  applied_cents: number;
  refunded_cents: number;
  unapplied_cents: number;
  void_reason: string | null;
  created_at: string;
}
export interface Refund {
  id: number;
  payment_id: number;
  amount_cents: number;
  refunded_on: string;
  method: PaymentMethod;
  reference: string | null;
  reason: string;
  voided_at: string | null;
  void_reason: string | null;
}
export interface PaymentDetail extends Payment {
  applications: { id: number; invoice_id: number; amount_cents: number; voided_at: string | null; void_reason: string | null }[];
  refunds: Refund[];
}
export interface BankDeposit {
  line: number;
  received_on: string;
  amount_cents: number;
  method: PaymentMethod;
  reference: string;
  description: string;
  match: "invoice_number" | "name_and_amount" | "amount" | "name" | "none";
  organization_id: number | null;
  invoice_id: number | null;
  already_recorded: boolean;
  similar_payment: string | null;
  same_recorded: number;
}
export interface BankPreview {
  deposits: BankDeposit[];
  skipped: { line: number; reason: string }[];
  withdrawals: number;
  clients: { id: number; name: string }[];
  invoices: { id: number; number: string; organization_id: number; due_date: string; balance_cents: number }[];
}
export interface CreditMemo {
  id: number;
  number: string;
  organization_id: number;
  organization_name: string;
  memo_date: string;
  reason: string;
  invoice_id: number | null;
  subtotal_cents: number;
  tax_cents: number;
  total_cents: number;
  status: "active" | "void";
  applied_cents: number;
  unapplied_cents: number;
  void_reason: string | null;
  created_at: string;
}
export interface CreditMemoDetail extends CreditMemo {
  lines: { position: number; description: string; quantity: string; unit_price_cents: number; amount_cents: number; tax_cents: number }[];
  applications: { id: number; invoice_id: number; amount_cents: number; voided_at: string | null; void_reason: string | null }[];
}
export interface AgingRow {
  organization_id: number;
  organization_name: string;
  current_cents: number;
  d1_30_cents: number;
  d31_60_cents: number;
  d61_90_cents: number;
  d90_plus_cents: number;
  total_open_cents: number;
  credit_cents: number;
  open_invoice_count: number;
  overdue_invoice_count: number;
  oldest_days_past_due: number;
}
export interface Receivables {
  as_of: string;
  rows: AgingRow[];
  totals: AgingRow;
}

// ---- statements and reminders ----
export interface ReminderStage {
  id: number;
  position: number;
  name: string;
  days_past_due: number;
  subject: string;
  body: string;
  enabled: boolean;
}
export interface NoticeInvoice {
  invoice_id: number;
  number: string | null;
  due_date: string | null;
  balance_cents: number;
  days_past_due: number;
  new_stage: boolean;
}
export type NoticeStatus = "pending" | "sent" | "dismissed" | "expired";
export interface Notice {
  id: number;
  kind: "reminder" | "statement" | "invoice";
  organization_id: number;
  organization_name: string;
  status: NoticeStatus;
  manual: boolean;
  stage_name: string | null;
  subject: string;
  body_text: string;
  to_emails: string[];
  blocked_reason: string | null;
  statement_id: number | null;
  stale: boolean;
  total_due_cents: number;
  created_at: string;
  decided_at: string | null;
  dismiss_reason: string | null;
  email_status: string | null;
  auto_send_at?: string | null;
  auto_sent?: boolean;
  invoices: NoticeInvoice[];
}
export interface SendResult {
  id: number;
  ok: boolean;
  error: string | null;
}
export interface Statement {
  id: number;
  organization_id: number;
  as_of: string;
  created_at: string;
  total_due_cents: number;
  overdue_cents: number;
  credit_cents: number;
  invoice_count: number;
}

// ---- reports ----
export interface RevenueRow {
  invoices: number;
  time_cents: number;
  product_cents: number;
  agreement_cents: number;
  manual_cents: number;
  project_cents: number;
  subtotal_cents: number;
  tax_cents: number;
  total_cents: number;
}
export interface RevenueReport {
  start: string;
  end: string;
  clients: (RevenueRow & { organization_id: number; organization_name: string })[];
  months: (RevenueRow & { month: string })[];
  totals: RevenueRow;
}
export interface UnbilledReport {
  through: string;
  rows: {
    organization_id: number;
    organization_name: string;
    time_entries: number;
    billable_minutes: number;
    time_value_cents: number;
    unpriced_minutes: number;
    oldest_work_date: string | null;
    charges: number;
    charges_cents: number;
    expenses: number;
    expenses_cents: number;
    total_cents: number;
  }[];
  totals: { time_entries: number; billable_minutes: number; time_value_cents: number; unpriced_minutes: number; charges: number; charges_cents: number; expenses: number; expenses_cents: number; total_cents: number };
}
export interface RecurringReport {
  months: { month: string; contracted_cents: number; agreements: number; clients: number; invoiced_cents: number }[];
}

// ---- client portal ----
export interface PortalMe {
  contact_name: string;
  email: string | null;
  organization_name: string;
  company_name: string | null;
  can_see_billing: boolean;
  can_see_all_tickets: boolean;
  can_see_devices: boolean;
  can_sign_quotes?: boolean;
  can_see_security?: boolean;
  // prefill My details so saving never clears them
  phone?: string | null;
  title?: string | null;
  timezone: string;
  support_email: string | null;
  support_phone: string | null;
}
export interface PortalLoginOptions {
  sso: boolean;
  company_name: string | null;
  support_email: string | null;
  support_phone: string | null;
  link_minutes: number;
}
export interface PortalAttachment {
  id: number;
  filename: string;
  size_bytes: number;
  created_at: string;
  scan_status?: ScanStatus;
}
export const PORTAL_MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const PORTAL_UPLOAD_EXTENSIONS = ["txt", "log", "csv", "pdf", "png", "jpg", "jpeg", "gif", "webp", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "zip", "eml", "msg"];
export interface PortalInvoice {
  id: number;
  number: string;
  invoice_date: string;
  due_date: string;
  total_cents: number;
  paid_cents: number;
  balance_cents: number;
  status: "paid" | "partial" | "unpaid" | "written_off";
  is_overdue: boolean;
  days_past_due: number;
}
export interface PortalInvoiceDetail extends PortalInvoice {
  subtotal_cents: number;
  tax_cents: number;
  lines: { description: string; quantity: string; unit_price_cents: number; amount_cents: number; tax_cents: number }[];
  payments: { received_on: string; amount_cents: number }[];
}
export interface PortalQuote {
  id: number;
  number: string;
  version: number;
  kind: "new" | "reprice";
  status: "open" | "expired" | "signed" | "accepted" | "declined" | "withdrawn";
  price_cents: number;
  term_months: number;
  effective_date: string | null;
  valid_until: string | null;
}
export interface PortalQuoteDetail extends PortalQuote {
  client_name: string;
  client_address: string | null;
  seller_name: string | null;
  seller_address: string | null;
  prepared: string;
  included: string;
  found: string;
  price_note: string;
  intro_text: string | null;
  base_lines: { description: string; quantity: number; unit_cents: number; amount_cents: number }[];
  base_cents: number;
  factors: { label: string; reason: string; bp: number }[];
  adjustment_cents: number;
  consent_text: string;
  terms_sha256: string;
  signed_by: string | null;
  signed_at: string | null;
}
export interface PortalCreditMemo {
  id: number;
  number: string;
  memo_date: string;
  total_cents: number;
  remaining_cents: number;
  applied_to: { invoice_id: number; invoice_number: string; amount_cents: number }[];
}
export interface PortalTicket {
  id: number;
  number: number;
  subject: string;
  status: string;
  status_name?: string;
  created_at: string;
  updated_at: string;
  mine: boolean;
  requested_by?: string | null;
}
/** A type of request the client may choose, with only the fields shown to clients. */
export interface PortalTicketType {
  id: number;
  name: string;
  fields: Pick<CustomFieldDef, "id" | "name" | "field_type" | "options" | "required">[];
}
export interface PortalTicketDetail extends PortalTicket {
  description: string | null;
  custom_fields?: { name: string; value: unknown }[];
  notes: { id: number; author: string; from_you: boolean; from_support: boolean; body: string; created_at: string }[];
}

// ---- quoting ----
export interface QuoteSettings {
  per_user_rate_cents: number;
  workstation_rate_cents: number;
  server_rate_cents: number;
  network_rate_cents: number;
  other_rate_cents: number;
  hardware_uplift_bp: number;
  server_uplift_bp: number;
  legacy_app_uplift_bp: number;
  term_months: number;
  valid_days: number;
  agreement_taxable: boolean;
  intro_text: string | null;
}
export type DeviceClass = "workstation" | "server" | "network" | "other";
export type WarrantyStatus = "in_warranty" | "out_of_warranty" | "unknown";
export interface SurveyDevice {
  id?: number;
  device_class: DeviceClass;
  label: string | null;
  make_model: string | null;
  serial: string | null;
  warranty_end: string | null;
  warranty_status: WarrantyStatus;
  priced: boolean;
  notes: string | null;
}
export interface SurveyApp {
  id?: number;
  name: string;
  vendor: string | null;
  legacy: boolean;
  notes: string | null;
}
export interface SurveyPhoto {
  id: number;
  caption: string | null;
  width: number;
  height: number;
}
export interface Survey {
  id: number;
  organization_id: number;
  organization_name: string;
  status: "scheduled" | "in_progress" | "completed";
  scheduled_for: string | null;
  tech_id: number | null;
  user_count: number;
  site_count: number;
  notes: string | null;
  completed_at: string | null;
  devices: SurveyDevice[];
  apps: SurveyApp[];
  email_platform?: string | null;
  printer_count?: number | null;
  phone_system?: string | null;
  compliance_needs?: string | null;
  photos?: SurveyPhoto[];
}
export interface QuoteFactor {
  key: string;
  label: string;
  applies: boolean;
  bp: number;
  reason: string;
}
export type QuoteStatus = "draft" | "needs_approval" | "approved" | "sent" | "accepted" | "declined" | "cancelled";
export interface Quote {
  id: number;
  number: string;
  organization_id: number;
  organization_name: string;
  survey_id: number;
  kind: "new" | "reprice";
  agreement_id: number | null;
  version: number;
  status: QuoteStatus;
  is_expired: boolean;
  snapshot: {
    base_lines: { description: string; quantity: number; unit_cents: number; amount_cents: number }[];
    factors: QuoteFactor[];
    devices: { priced: number; out: number; unknown: number };
    users: number;
  };
  base_cents: number;
  uplift_bp: number;
  computed_price_cents: number;
  final_price_cents: number;
  adjustment_reason: string | null;
  adjusted_by: number | null;
  term_months: number;
  valid_until: string | null;
  effective_date: string | null;
  notes: string | null;
  decision_note: string | null;
  sent_to: string | null;
  resulting_agreement_id: number | null;
  signature?: { signer_name: string; signer_title: string | null; signer_email: string; ip_address: string | null; signed_at: string } | null;
}


// ---- integrations, assets, warranty ----
export type WarrantyState = "expired" | "expiring_30" | "expiring_60" | "expiring_90" | "in_warranty" | "unknown";
export const WARRANTY_LABEL: Record<WarrantyState, string> = {
  expired: "Expired",
  expiring_30: "Expires within 30 days",
  expiring_60: "Expires within 60 days",
  expiring_90: "Expires within 90 days",
  in_warranty: "In warranty",
  unknown: "Unknown",
};
export interface Integration {
  id: number;
  kind: "rmm" | "hudu";
  name: string;
  base_url: string;
  config: Record<string, unknown>;
  credentials_set: boolean;
  credentials_set_at: string | null;
  enabled: boolean;
  status: "unknown" | "ok" | "error";
  last_error: string | null;
  last_sync_at: string | null;
  sync_requested: boolean;
  alerts_polled_at?: string | null;
  alerts_requested?: boolean;
  alerts_last_error?: string | null;
  rmm_push?: { pending: number; failed: number; last_error: string | null };
  webhook_secret_set?: boolean; // kind rmm only; the secret itself is never returned
  webhook_path?: string; // kind rmm only
}
export interface RmmAlert {
  id: number;
  organization_id: number;
  organization_name: string;
  asset_id: number;
  asset_name: string;
  ticket_id: number | null;
  ticket_number: number | null;
  severity: string;
  message: string;
  state: string;
  occurrences: number;
  first_seen_at: string;
  last_seen_at: string;
  cleared_at: string | null;
  resolution: string | null;
}
export type RmmAlertState = "open" | "cleared" | "all";
export const listRmmAlerts = (id: number, state: RmmAlertState) =>
  api<RmmAlert[]>(`/integrations/${id}/alerts?state=${state}`);
export const setRmmWebhookSecret = (id: number, secret: string) =>
  api(`/integrations/${id}/rmm-webhook-secret`, { method: "POST", json: { secret } });
export const requestAlertPoll = (id: number) => api<Integration>(`/integrations/${id}/alerts/poll`, { method: "POST" });
export interface SyncRun {
  id: number;
  status: "running" | "ok" | "partial" | "failed";
  started_at: string;
  finished_at: string | null;
  added: number;
  changed: number;
  retired: number;
  clients_synced: number;
  clients_failed: number;
  error: string | null;
}
export interface ClientMap {
  id: number;
  external_id: string;
  external_name: string;
  organization_id: number | null;
  ignored: boolean;
  needs_mapping: boolean;
  suggested_organization_id: number | null;
}
export interface Asset {
  id: number;
  organization_id: number;
  organization_name: string;
  kind: "computer" | "server" | "network" | "other";
  name: string;
  manufacturer: string | null;
  model: string | null;
  serial: string | null;
  warranty_start: string | null;
  warranty_end: string | null;
  warranty_status: WarrantyState;
  warranty_overridden: boolean;
  conflict: boolean;
  retired_at: string | null;
  source: string;
  external_id: string | null;
}
export interface WarrantyReport {
  as_of: string;
  total: number;
  counts: Record<WarrantyState, number>;
  rows: Asset[];
}
/** What the RMM agent reads on each Windows device. */
export const SETTING_CHECKS = ["updates", "software", "encryption", "antivirus", "firewall", "administrators", "remote_desktop", "smb1", "uac", "secure_boot", "tpm"] as const;
export type SettingCheck = (typeof SETTING_CHECKS)[number];
export const isSettingCheck = (c: string | undefined): c is SettingCheck => SETTING_CHECKS.some((s) => s === c);
export type SecurityCheck = "alerts" | "os" | "os_ending" | "silent" | "unmanaged" | "warranty" | SettingCheck;
export const SECURITY_CHECK_LABEL: Record<SecurityCheck, string> = {
  alerts: "Open alerts",
  os: "Unsupported Windows",
  os_ending: "Windows support ending soon",
  silent: "Not checking in",
  unmanaged: "Without our agent",
  warranty: "Warranty expired",
  updates: "Missing security updates",
  software: "Programs with a known weakness",
  encryption: "Drive not protected by BitLocker",
  antivirus: "Antivirus off or out of date",
  firewall: "Firewall off",
  administrators: "Many administrators",
  remote_desktop: "Remote Desktop without sign-in first",
  smb1: "SMB 1 on",
  uac: "User Account Control off",
  secure_boot: "Secure Boot off",
  tpm: "TPM missing",
};
/** The label inside a sentence: "unsupported Windows". */
export const securityCheckText = (c: SecurityCheck) => (NAMES.includes(c) ? SECURITY_CHECK_LABEL[c] : SECURITY_CHECK_LABEL[c][0].toLowerCase() + SECURITY_CHECK_LABEL[c].slice(1));
const NAMES: SecurityCheck[] = ["remote_desktop", "smb1", "uac", "secure_boot", "tpm"]; // start with a name
export const ALERT_SEVERITY_LABEL: Record<string, string> = { CRITICAL: "Critical", MAJOR: "Major", MODERATE: "Moderate", MINOR: "Minor", NONE: "None" };
/** null = not measured, which is not the same as no problems. */
export interface PostureCounts extends Record<SettingCheck, number | null> {
  devices: number;
  managed: number | null;
  alerts: number | null;
  os: number | null;
  os_ending: number | null;
  os_unknown: number | null;
  silent: number | null;
  unmanaged: number | null;
  silent_unknown: number | null;
  warranty: number | null;
  warranty_unknown: number;
  /** Devices with our agent whose setting is not known, per setting. null = nothing was measured. */
  settings_unknown: Partial<Record<SettingCheck, number>> | null;
  /** 0 to 100, or null when too little was measured. Coverage is the percent that was measured. */
  score: number | null;
  coverage: number | null;
  /** Problems someone accepted, per check. They are not in the counts above. */
  accepted: Partial<Record<SecurityCheck, number>>;
}
/** One client's counts at the end of a day (or now, for today). */
export interface SecurityDay extends PostureCounts {
  day: string;
}
export interface RiskAcceptance {
  id: number;
  reason: string;
  expires_on: string;
  accepted_by: string;
  accepted_at: string;
}
export interface SecurityOverview {
  rmm_connected: boolean;
  rmm_measured: boolean;
  alerts_on: boolean;
  alert_min_severity: string | null;
  rmm_synced_at: string | null;
  rmm_stale: boolean;
  silent_after_days: number;
  os_ending_days: number;
  os_dates_reviewed_on: string;
  os_dates_stale: boolean;
  score_weights: Partial<Record<SecurityCheck, number>>;
  score_min_coverage: number;
  /** Our own rules for programs, against the public list of weaknesses that attackers use. */
  software_rules: { rules: number; listed: number; not_looked_at: number; list_copied_at: string | null; list_stale: boolean };
  totals: PostureCounts;
  clients: (PostureCounts & { organization_id: number; organization_name: string; rmm_stale: boolean })[];
}
export interface SecurityUnmeasured {
  organization_id: number;
  organization_name: string;
  asset_id: number;
  asset_name: string;
  rmm_device_id: string | null;
  reason: string;
}
export interface SecurityFinding {
  check: SecurityCheck;
  organization_id: number;
  organization_name: string;
  asset_id: number;
  asset_name: string;
  asset_kind: string;
  rmm_device_id: string | null;
  severity: string | null;
  message: string | null;
  ticket_id: number | null;
  since: string | null;
  warranty_end: string | null;
  os_version: string | null;
  os_ends: string | null;
  accepted: RiskAcceptance | null;
}
export const securityTabs = (org: string) => [
  { label: "Devices", to: org ? `/security?org=${org}` : "/security" },
  { label: "NIST self-assessment", to: org ? `/security/assessment?org=${org}` : "/security/assessment" },
];
export type ComplianceStatus = "met" | "partly" | "not_met" | "not_applicable";
export const COMPLIANCE_LABEL: Record<ComplianceStatus, string> = { met: "Met", partly: "Partly met", not_met: "Not met", not_applicable: "Not applicable" };
export interface ComplianceControl {
  control: string;
  family: string;
  text: string;
  status: ComplianceStatus | null;
  owner: string;
  note: string;
  evidence: string;
  answered_by: string | null;
  answered_at: string | null;
  hints: { check: string; label: string; problems: number | null; accepted: number; not_measured: number | null }[];
}
export interface Assessment {
  source_url: string;
  devices: number;
  measured_at: string | null;
  out_of_date: boolean;
  total: number;
  counts: Record<string, number>;
  controls: ComplianceControl[];
}
/** Counts only: the portal never lists which devices are weak. null = not measured. */
export interface PortalSecurity {
  as_of: string | null;
  out_of_date: boolean;
  devices: number;
  score: number | null;
  coverage: number | null;
  min_coverage: number;
  checks: { check: string; label: string; problems: number | null; accepted: number; not_measured: number | null }[];
  not_measured: string[];
}
export interface PortalSecurityReport {
  id: number;
  created_at: string;
  score: number | null;
}
export interface SecurityReport extends PortalSecurityReport {
  quarter: string | null;
  created_by_name: string | null;
}
export interface PortalAssets {
  as_of: string;
  total: number;
  counts: Record<WarrantyState, number>;
  devices: { name: string; kind: string; manufacturer: string | null; model: string | null; warranty_end: string | null; warranty_status: WarrantyState }[];
}

// ---- late fees ----
export interface LateFeeRow {
  invoice_id: number;
  invoice_number: string;
  organization_id: number;
  organization_name: string;
  due_date: string;
  days_overdue: number;
  balance_cents: number;
  base_cents: number;
  percent_bp: number;
  percent_fee_cents: number;
  flat_fee_cents: number;
  fee_cents: number;
  fees_so_far: number;
}
export interface LateFeePreview {
  configured: boolean;
  percent_bp: number;
  flat_cents: number;
  grace_days: number;
  max_per_invoice: number;
  rows: LateFeeRow[];
}

// ---- api keys ----
export interface ApiKey {
  id: number;
  name: string;
  prefix: string;
  permissions: string[];
  owner_id: number;
  owner_name: string;
  expires_at: string | null;
  revoked_at: string | null;
  last_used_at: string | null;
  created_at: string;
  state: "active" | "expired" | "revoked";
}
export const listApiKeys = () => api<ApiKey[]>("/api-keys");
export const createApiKey = (json: { name: string; permissions: string[]; expires_in_days: number }) =>
  api<{ key: ApiKey; token: string }>("/api-keys", { method: "POST", json });
export const revokeApiKey = (id: number) => api<ApiKey>(`/api-keys/${id}/revoke`, { method: "POST" });

// ---- webhooks ----
export interface Webhook {
  id: number;
  name: string;
  kind: "generic" | "teams";
  url_host: string;
  url_preview: string;
  events: string[];
  enabled: boolean;
  consecutive_failures: number;
  last_success_at: string | null;
  last_failure_at: string | null;
  created_at: string;
}
export interface WebhookDelivery {
  id: number;
  endpoint_id: number;
  event_id: string;
  event_type: string;
  status: "pending" | "delivered" | "failed";
  attempts: number;
  next_attempt_at: string;
  last_status_code: number | null;
  last_error: string | null;
  delivered_at: string | null;
  created_at: string;
}
export const listWebhooks = () => api<Webhook[]>("/webhooks");
export const createWebhook = (json: { name: string; kind: string; url: string; events: string[] }) =>
  api<{ endpoint: Webhook; secret: string }>("/webhooks", { method: "POST", json });
export const updateWebhook = (id: number, json: Partial<{ name: string; url: string; events: string[]; enabled: boolean }>) =>
  api<Webhook>(`/webhooks/${id}`, { method: "PATCH", json });
export const rotateWebhookSecret = (id: number) =>
  api<{ endpoint: Webhook; secret: string }>(`/webhooks/${id}/rotate-secret`, { method: "POST" });
export const testWebhook = (id: number) => api<{ queued: number }>(`/webhooks/${id}/test`, { method: "POST" });
export const listWebhookDeliveries = (id: number, status?: string, limit = 50) =>
  api<WebhookDelivery[]>(`/webhooks/${id}/deliveries?${status ? `status=${status}&` : ""}limit=${limit}`);
export const retryWebhookDelivery = (id: number) =>
  api<WebhookDelivery>(`/webhooks/deliveries/${id}/retry`, { method: "POST" });

// ---- automation ----
export interface RuleCondition {
  field: string;
  op: string;
  value?: unknown;
}
export interface RuleAction {
  type: string;
  [param: string]: unknown;
}
export interface AutomationRule {
  id: number;
  name: string;
  enabled: boolean;
  trigger: string;
  conditions: RuleCondition[];
  actions: RuleAction[];
  position: number;
  disabled_reason: string | null;
  fire_count: number;
  last_fired_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}
export interface RuleBody {
  name: string;
  trigger: string;
  enabled: boolean;
  conditions: RuleCondition[];
  actions: RuleAction[];
  position: number;
}
export interface TraceCondition {
  field: string | null;
  op: string | null;
  value: unknown;
  actual: unknown;
  matched: boolean;
}
export interface TraceAction {
  type: string;
  params: Record<string, unknown>;
  status: string;
  detail: string;
}
export interface RuleRun {
  id: number;
  rule_id: number;
  event_id: string;
  event_type: string;
  ticket_id: number | null;
  matched: boolean;
  trace: { conditions: TraceCondition[]; actions: TraceAction[] };
  created_at: string;
}
export interface RuleTestResult {
  matched: boolean;
  trigger: string;
  conditions: TraceCondition[];
  actions: TraceAction[];
}
export const listRules = () => api<AutomationRule[]>("/automation/rules");
export const createRule = (json: RuleBody) => api<AutomationRule>("/automation/rules", { method: "POST", json });
export const updateRule = (id: number, json: Partial<RuleBody>) =>
  api<AutomationRule>(`/automation/rules/${id}`, { method: "PATCH", json });
export const archiveRule = (id: number) => api<AutomationRule>(`/automation/rules/${id}/archive`, { method: "POST" });
export const listRuleRuns = (id: number, limit = 50) => api<RuleRun[]>(`/automation/rules/${id}/runs?limit=${limit}`);
export const testRule = (json: { rule_id?: number; rule?: RuleBody; ticket_id: number }) =>
  api<RuleTestResult>("/automation/rules/test", { method: "POST", json });

// ---- projects ----
export type ProjectStatus = "draft" | "active" | "on_hold" | "completed" | "cancelled";
export const PROJECT_STATUSES: ProjectStatus[] = ["draft", "active", "on_hold", "completed", "cancelled"];
export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  draft: "Draft",
  active: "Active",
  on_hold: "On hold",
  completed: "Completed",
  cancelled: "Cancelled",
};
export type BillingMode = "fixed_fee" | "tm";
export interface ProjectSummary {
  id: number;
  organization_id: number;
  organization_name: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  start_date: string | null;
  due_date: string | null;
  owner_id: number | null;
  approved_at: string | null;
  billing_mode: BillingMode | null;
  fixed_fee_cents: number | null;
  budget_cents: number | null;
  taxable: boolean;
  fixed_fee_billed: boolean;
  task_count: number;
  done_count: number;
  created_at: string;
  updated_at: string;
}
export interface ProjectPhase {
  id: number;
  project_id: number;
  name: string;
  position: number;
  due_date: string | null;
  completed_at: string | null;
  task_count: number;
}
export interface ProjectTask {
  id: number;
  project_id: number;
  ticket_id: number;
  ticket_number: number;
  title: string;
  status: TicketStatus;
  status_name: string;
  assignee_id: number | null;
  assignee_name: string | null;
  phase_id: number | null;
  estimate_minutes: number;
  actual_minutes: number;
  start_date: string | null;
  due_date: string | null;
  position: number;
  depends_on: number[];
  blocked: boolean;
}
export interface ProjectBudget {
  estimate_minutes: number;
  actual_minutes: number;
  billable_minutes: number;
  /** Money fields are null for people without invoice:read. */
  cost_at_rates_cents: number | null;
  billed_cents: number | null;
  remaining_cents: number | null;
  over_budget: boolean;
}
export interface Project extends ProjectSummary {
  approved_by_id: number | null;
  phases: ProjectPhase[];
  tasks: ProjectTask[];
  budget: ProjectBudget;
}
export interface ProjectInput {
  organization_id?: number;
  name?: string;
  description?: string | null;
  start_date?: string | null;
  due_date?: string | null;
  owner_id?: number | null;
  billing_mode?: BillingMode | null;
  fixed_fee_cents?: number | null;
  budget_cents?: number | null;
  taxable?: boolean;
}
export interface TaskInput {
  title?: string;
  description?: string | null;
  phase_id?: number | null;
  queue_id?: number | null;
  priority_id?: number | null;
  assignee_id?: number | null;
  status?: TicketStatus;
  status_id?: number;
  estimate_minutes?: number;
  start_date?: string | null;
  due_date?: string | null;
  position?: number;
}

const enc = (q: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};
export const projectsApi = {
  list: (q: { organization_id?: number; status?: ProjectStatus | "" } = {}) =>
    api<ProjectSummary[]>(`/projects${enc(q)}`),
  get: (id: number) => api<Project>(`/projects/${id}`),
  create: (json: ProjectInput) => api<Project>("/projects", { method: "POST", json }),
  update: (id: number, json: ProjectInput) => api<Project>(`/projects/${id}`, { method: "PATCH", json }),
  approve: (id: number) => api<Project>(`/projects/${id}/approve`, { method: "POST" }),
  setStatus: (id: number, status: ProjectStatus) => api<Project>(`/projects/${id}/status`, { method: "POST", json: { status } }),
  budget: (id: number) => api<ProjectBudget>(`/projects/${id}/budget`),
  billFixedFee: (id: number) => api<unknown>(`/projects/${id}/bill-fixed-fee`, { method: "POST" }),
  addPhase: (id: number, json: { name: string; due_date?: string | null }) => api<ProjectPhase>(`/projects/${id}/phases`, { method: "POST", json }),
  updatePhase: (id: number, phase: number, json: { name?: string; due_date?: string | null; completed?: boolean }) =>
    api<ProjectPhase>(`/projects/${id}/phases/${phase}`, { method: "PATCH", json }),
  deletePhase: (id: number, phase: number) => api<void>(`/projects/${id}/phases/${phase}`, { method: "DELETE" }),
  addTask: (id: number, json: TaskInput) => api<ProjectTask>(`/projects/${id}/tasks`, { method: "POST", json }),
  updateTask: (id: number, task: number, json: TaskInput) => api<ProjectTask>(`/projects/${id}/tasks/${task}`, { method: "PATCH", json }),
  addDependency: (id: number, task: number, dep: number) => api<ProjectTask>(`/projects/${id}/tasks/${task}/dependencies/${dep}`, { method: "POST" }),
  removeDependency: (id: number, task: number, dep: number) => api<ProjectTask>(`/projects/${id}/tasks/${task}/dependencies/${dep}`, { method: "DELETE" }),
  attachTicket: (id: number, ticket: number) => api<Ticket>(`/projects/${id}/tickets/${ticket}`, { method: "POST" }),
  detachTicket: (id: number, ticket: number) => api<Ticket>(`/projects/${id}/tickets/${ticket}`, { method: "DELETE" }),
};

// ---- crm ----
export type LeadStatus = "new" | "contacted" | "qualified" | "disqualified" | "converted";
export type OppKind = "new" | "renewal" | "upsell";
export type StageKind = "open" | "won" | "lost";
export type ReminderStatus = "open" | "done" | "dismissed";
export interface Lead {
  id: number;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  source: string | null;
  status: LeadStatus;
  owner_id: number | null;
  owner_name: string | null;
  notes: string | null;
  converted_organization_id: number | null;
  converted_at: string | null;
  created_at: string;
  updated_at: string;
}
export interface LeadInput {
  name?: string;
  company?: string | null;
  email?: string | null;
  phone?: string | null;
  source?: string | null;
  status?: Exclude<LeadStatus, "converted">;
  owner_id?: number | null;
  notes?: string | null;
}
export interface LeadConvertInput {
  name?: string;
  monthly_cents: number;
  term_months: number;
  expected_close_date?: string | null;
  notes?: string | null;
}
export interface Opportunity {
  id: number;
  organization_id: number;
  organization_name: string;
  name: string;
  kind: OppKind;
  stage_id: number;
  stage_name: string;
  stage_kind: StageKind;
  probability_bp: number;
  owner_id: number | null;
  owner_name: string | null;
  /** null = withheld (a renewal, for a viewer without invoice:read); show "withheld", never $0. */
  monthly_cents: number | null;
  term_months: number;
  expected_close_date: string | null;
  quote_id: number | null;
  quote_number: string | null;
  agreement_id: number | null;
  agreement_name: string | null;
  lost_reason: string | null;
  closed_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}
export interface OpportunityInput {
  organization_id?: number;
  name?: string;
  kind?: OppKind;
  stage_id?: number | null;
  owner_id?: number | null;
  monthly_cents?: number;
  term_months?: number;
  expected_close_date?: string | null;
  notes?: string | null;
}
export interface Stage {
  id: number;
  name: string;
  position: number;
  probability_bp: number;
  kind: StageKind;
  active: boolean;
}
export interface StageInput {
  name?: string;
  position?: number;
  probability_bp?: number;
  kind?: StageKind;
  active?: boolean;
}
export interface ForecastBucket {
  key: string;
  label: string;
  count: number;
  monthly_cents: number;
  weighted_monthly_cents: number;
  contract_value_cents: number;
}
export interface Forecast {
  buckets: ForecastBucket[];
  total: ForecastBucket;
  won_this_month: ForecastBucket;
  won_this_quarter: ForecastBucket;
}
export interface RenewalReminder {
  id: number;
  organization_id: number;
  organization_name: string;
  agreement_id: number;
  agreement_name: string;
  lead_days: number;
  due_on: string;
  status: ReminderStatus;
  opportunity_id: number | null;
  created_at: string;
}
export const crmApi = {
  leads: (q: { status?: string; owner_id?: number; q?: string } = {}) => api<Lead[]>(`/crm/leads${enc(q)}`),
  createLead: (json: LeadInput) => api<Lead>("/crm/leads", { method: "POST", json }),
  updateLead: (id: number, json: LeadInput) => api<Lead>(`/crm/leads/${id}`, { method: "PATCH", json }),
  convertLead: (id: number, json: LeadConvertInput) => api<Opportunity>(`/crm/leads/${id}/convert`, { method: "POST", json }),
  opportunities: (q: { stage_id?: number; owner_id?: number; organization_id?: number; kind?: OppKind; open_only?: boolean } = {}) =>
    api<Opportunity[]>(`/crm/opportunities${enc({ ...q, open_only: q.open_only ? "true" : undefined })}`),
  opportunity: (id: number | string) => api<Opportunity>(`/crm/opportunities/${id}`),
  createOpportunity: (json: OpportunityInput) => api<Opportunity>("/crm/opportunities", { method: "POST", json }),
  updateOpportunity: (id: number, json: OpportunityInput) => api<Opportunity>(`/crm/opportunities/${id}`, { method: "PATCH", json }),
  moveStage: (id: number, stage_id: number, lost_reason?: string | null) =>
    api<Opportunity>(`/crm/opportunities/${id}/stage`, { method: "POST", json: { stage_id, lost_reason: lost_reason ?? null } }),
  linkQuote: (id: number, quote_id: number) => api<Opportunity>(`/crm/opportunities/${id}/quote`, { method: "POST", json: { quote_id } }),
  forecast: () => api<Forecast>("/crm/forecast"),
  stages: () => api<Stage[]>("/crm/stages"),
  createStage: (json: StageInput) => api<Stage>("/crm/stages", { method: "POST", json }),
  updateStage: (id: number, json: StageInput) => api<Stage>(`/crm/stages/${id}`, { method: "PATCH", json }),
  renewals: (status?: ReminderStatus) => api<RenewalReminder[]>(`/crm/renewals${enc({ status })}`),
  dismissRenewal: (id: number) => api<RenewalReminder>(`/crm/renewals/${id}/dismiss`, { method: "POST" }),
  reopenRenewal: (id: number) => api<RenewalReminder>(`/crm/renewals/${id}/reopen`, { method: "POST" }),
};

// ---- label maps (S3): one place for the words a status or kind code is shown as ----
export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  new: "New", contacted: "Contacted", qualified: "Qualified", disqualified: "Disqualified", converted: "Converted",
};
export const OPP_KIND_LABEL: Record<OppKind, string> = { new: "New business", renewal: "Renewal", upsell: "Upsell" };
export const STAGE_KIND_LABEL: Record<StageKind, string> = { open: "Open", won: "Won", lost: "Lost" };
export const QUOTE_STATUS_LABEL: Record<QuoteStatus, string> = {
  draft: "Draft", needs_approval: "Needs approval", approved: "Approved", sent: "Sent", accepted: "Accepted", declined: "Declined", cancelled: "Cancelled",
};
export const SURVEY_STATUS_LABEL: Record<Survey["status"], string> = { scheduled: "Scheduled", in_progress: "In progress", completed: "Completed" };
export const PO_STATUS_LABEL: Record<PoStatus, string> = {
  draft: "Draft", ordered: "Ordered", partial: "Partly received", received: "Received", cancelled: "Cancelled",
};
export const CLIENT_STATUS_LABEL: Record<Organization["status"], string> = { active: "Active", inactive: "Inactive", prospect: "Prospect" };

// ---- procurement (money = integer cents, markup = basis points) ----
export type PoStatus = "draft" | "ordered" | "partial" | "received" | "cancelled";
export type InventoryStatus = "in_stock" | "delivered" | "consumed";
export type ProductCategory = "hardware" | "software" | "license" | "other";
export const PRODUCT_CATEGORIES: ProductCategory[] = ["hardware", "software", "license", "other"];
/** basis points -> "15.00%" (always two decimals) */
export const bpPercent = (bp: number) => `${(bp / 100).toFixed(2)}%`;
export interface Vendor {
  id: number;
  name: string;
  account_number: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  notes: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}
export interface VendorInput {
  name?: string;
  account_number?: string | null;
  email?: string | null;
  phone?: string | null;
  website?: string | null;
  notes?: string | null;
  archived?: boolean;
}
export interface PoLineInput {
  product_id?: number | null;
  description?: string | null;
  quantity: number;
  unit_cost_cents?: number | null;
  serialised?: boolean;
  billable?: boolean;
  taxable?: boolean | null;
  markup_bp?: number | null;
}
export interface PoLine {
  id: number;
  purchase_order_id: number;
  position: number;
  product_id: number | null;
  description: string;
  quantity: number;
  unit_cost_cents: number;
  received_quantity: number;
  serialised: boolean;
  billable: boolean;
  taxable: boolean;
  markup_bp: number | null;
}
export interface PurchaseOrderInput {
  vendor_id?: number;
  organization_id?: number | null;
  ordered_on?: string | null;
  expected_on?: string | null;
  vendor_reference?: string | null;
  notes?: string | null;
  lines?: PoLineInput[];
}
export interface PurchaseOrder {
  id: number;
  number: string | null;
  vendor_id: number;
  vendor_name: string | null;
  organization_id: number | null;
  organization_name: string | null;
  /** quantity x unit cost, summed by the server */
  total_cost_cents: number;
  status: PoStatus;
  ordered_on: string | null;
  expected_on: string | null;
  vendor_reference: string | null;
  notes: string | null;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  lines: PoLine[];
}
export interface InventoryItem {
  id: number;
  purchase_order_line_id: number | null;
  product_id: number | null;
  description: string;
  serial_number: string | null;
  quantity: number;
  unit_cost_cents: number;
  status: InventoryStatus;
  organization_id: number | null;
  organization_name: string | null;
  asset_id: number | null;
  delivered_on: string | null;
  markup_bp: number | null;
  product_charge_id: number | null;
  received_on: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}
export interface DeliverInput {
  organization_id: number;
  quantity?: number;
  asset_id?: number | null;
  create_asset?: boolean;
  delivered_on?: string | null;
}
export interface MarkupRule {
  id: number;
  product_id: number | null;
  category: ProductCategory | null;
  markup_bp: number;
  created_at: string;
  updated_at: string;
}
export interface MarkupRuleInput {
  product_id?: number | null;
  category?: ProductCategory | null;
  markup_bp: number;
}
export const procurement = {
  vendors: (include_archived = false) => api<Vendor[]>(`/procurement/vendors${enc({ include_archived: include_archived ? "true" : undefined })}`),
  createVendor: (json: VendorInput) => api<Vendor>("/procurement/vendors", { method: "POST", json }),
  updateVendor: (id: number, json: VendorInput) => api<Vendor>(`/procurement/vendors/${id}`, { method: "PATCH", json }),
  purchaseOrders: (q: { status?: PoStatus | ""; vendor_id?: number; organization_id?: number } = {}) =>
    api<PurchaseOrder[]>(`/procurement/purchase-orders${enc(q)}`),
  purchaseOrder: (id: number | string) => api<PurchaseOrder>(`/procurement/purchase-orders/${id}`),
  createPurchaseOrder: (json: PurchaseOrderInput) => api<PurchaseOrder>("/procurement/purchase-orders", { method: "POST", json }),
  updatePurchaseOrder: (id: number, json: PurchaseOrderInput) => api<PurchaseOrder>(`/procurement/purchase-orders/${id}`, { method: "PATCH", json }),
  addLine: (id: number, json: PoLineInput) => api<PurchaseOrder>(`/procurement/purchase-orders/${id}/lines`, { method: "POST", json }),
  updateLine: (id: number, line: number, json: Partial<PoLineInput>) =>
    api<PurchaseOrder>(`/procurement/purchase-orders/${id}/lines/${line}`, { method: "PATCH", json }),
  deleteLine: (id: number, line: number) => api<void>(`/procurement/purchase-orders/${id}/lines/${line}`, { method: "DELETE" }),
  order: (id: number) => api<PurchaseOrder>(`/procurement/purchase-orders/${id}/order`, { method: "POST" }),
  cancel: (id: number) => api<PurchaseOrder>(`/procurement/purchase-orders/${id}/cancel`, { method: "POST" }),
  receive: (id: number, json: { line_id: number; quantity: number; serials: string[] }) =>
    api<InventoryItem[]>(`/procurement/purchase-orders/${id}/receive`, { method: "POST", json }),
  inventory: (q: { status?: InventoryStatus | ""; organization_id?: number | ""; product_id?: number; q?: string } = {}) =>
    api<InventoryItem[]>(`/procurement/inventory${enc(q)}`),
  item: (id: number) => api<InventoryItem>(`/procurement/inventory/${id}`),
  deliver: (id: number, json: DeliverInput) => api<InventoryItem>(`/procurement/inventory/${id}/deliver`, { method: "POST", json }),
  undoDelivery: (id: number) => api<InventoryItem>(`/procurement/inventory/${id}/undo-delivery`, { method: "POST" }),
  consume: (id: number) => api<InventoryItem>(`/procurement/inventory/${id}/consume`, { method: "POST" }),
  orgInventory: (orgId: number) => api<InventoryItem[]>(`/procurement${clientApiPath(orgId, "inventory")}`),
  markupRules: () => api<MarkupRule[]>("/procurement/markup-rules"),
  createMarkupRule: (json: MarkupRuleInput) => api<MarkupRule>("/procurement/markup-rules", { method: "POST", json }),
  updateMarkupRule: (id: number, markup_bp: number) => api<MarkupRule>(`/procurement/markup-rules/${id}`, { method: "PATCH", json: { markup_bp } }),
  deleteMarkupRule: (id: number) => api<void>(`/procurement/markup-rules/${id}`, { method: "DELETE" }),
};

// ---- management reports and dashboards (money = integer cents, percentages = basis points) ----
/** basis points -> "12.34% (n=56)"; "-" when the percentage is null (nothing to divide by). */
export const pctN = (bp: number | null | undefined, n?: number) =>
  bp === null || bp === undefined ? "-" : `${(bp / 100).toFixed(2)}%${n === undefined ? "" : ` (n=${n})`}`;
/** minutes -> "2h 05m" ("-" when null) */
export const hm = (minutes: number | null | undefined) =>
  minutes === null || minutes === undefined ? "-" : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** First of this month through today (local dates). */
export const thisMonth = () => {
  const now = new Date();
  return { from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), to: ymd(now) };
};
export interface RangeOut {
  start: string;
  end: string;
}
export interface SlaClock {
  met: number;
  breached: number;
  pending: number;
  no_sla: number;
  met_bp: number | null;
  p50_minutes: number | null;
  p90_minutes: number | null;
}
export interface SlaRow {
  key: number | null;
  label: string;
  n: number;
  first_response: SlaClock;
  resolution: SlaClock;
}
export type SlaGroup = "priority" | "organization" | "assignee";
export interface SlaReport {
  range: RangeOut;
  group: SlaGroup;
  rows: SlaRow[];
  totals: { n: number; first_response: SlaClock; resolution: SlaClock };
}
export type SatisfactionGroup = "technician" | "organization";
export interface SatisfactionTotals {
  requested: number;
  responses: number;
  response_bp: number | null;
  average: number | null;
  low: number;
  distribution: Record<string, number>;
}
export interface SatisfactionRow extends SatisfactionTotals {
  key: number | null;
  label: string;
}
export interface LowRating {
  ticket_id: number;
  ticket_number: number;
  ticket_subject: string;
  organization_id: number;
  organization_name: string;
  technician_name: string | null;
  rating: number;
  comment: string | null;
  responded_at: string;
}
export interface SatisfactionReport {
  range: RangeOut;
  group: SatisfactionGroup;
  rows: SatisfactionRow[];
  totals: SatisfactionTotals;
  low_ratings: LowRating[];
}
export interface UtilisationTotals {
  capacity_minutes: number;
  logged_minutes: number;
  billable_minutes: number;
  utilisation_bp: number | null;
  billable_bp: number | null;
}
export interface UtilisationReport {
  range: RangeOut;
  rows: (UtilisationTotals & { automation_minutes: number; user_id: number; name: string })[];
  totals: UtilisationTotals;
}
export interface AgingReport {
  as_of: string;
  rows: AgingRow[];
  totals: AgingRow;
}
export interface ProfitabilityTotals {
  revenue_cents: number;
  labour_cost_cents: number;
  goods_cost_cents: number;
  expense_cost_cents: number;
  cost_cents: number;
  margin_cents: number;
  margin_bp: number | null;
  minutes_without_cost_rate: number;
  charges_without_cost: number;
}
export interface ProfitabilityReport {
  range: RangeOut;
  group?: "client" | "agreement";
  rows: (ProfitabilityTotals & { organization_id: number; organization_name: string; agreement_id?: number | null; agreement_name?: string | null; agreement_type?: string | null })[];
  totals: ProfitabilityTotals;
}
export interface MyDashboard {
  open_tickets: number;
  sla_at_risk: number;
  sla_breached: number;
  appointments_today: number;
  week: { logged_minutes: number; billable_minutes: number; capacity_minutes: number; utilisation_bp: number | null };
}
export interface ManagerDashboard {
  revenue_mtd_cents: number;
  margin_mtd_cents: number;
  margin_mtd_bp: number | null;
  ar_total_cents: number;
  ar_buckets: { current_cents: number; d1_30_cents: number; d31_60_cents: number; d61_90_cents: number; d90_plus_cents: number };
  unbilled_cents: number;
  sla_30d: { first_response_met_bp: number | null; resolution_met_bp: number | null; n: number };
  team_utilisation_last_week_bp: number | null;
}
export type ReportName = "sla" | "utilisation" | "aging" | "profitability";
export const REPORT_NAMES: ReportName[] = ["sla", "utilisation", "aging", "profitability"];
export interface ReportSchedule {
  id: number;
  name: string;
  report: ReportName;
  frequency: "weekly" | "monthly";
  weekday: number | null;
  day_of_month: number | null;
  recipient_user_ids: number[];
  active: boolean;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}
export interface ScheduleInput {
  name?: string;
  report?: ReportName;
  frequency?: "weekly" | "monthly";
  weekday?: number | null;
  day_of_month?: number | null;
  recipient_user_ids?: number[];
  active?: boolean;
}
export interface ScheduleRun {
  id: number;
  schedule_id: number;
  period_start: string;
  period_end: string;
  status: string;
  recipients: string[];
  email_message_id: number | null;
  detail: string | null;
  created_at: string;
}
export interface QuoteReportRow {
  month: string;
  sent: number;
  open: number;
  accepted: number;
  declined: number;
  expired: number;
  withdrawn: number;
  open_cents: number;
  accepted_cents: number;
  win_bp: number | null;
  median_days: number | null;
}
export interface QuoteReport {
  range: { start: string; end: string };
  rows: QuoteReportRow[];
  totals: QuoteReportRow;
}
export const reportsApi = {
  quotes: (q: { from?: string; to?: string }) => api<QuoteReport>(`/reports/quotes${enc(q)}`),
  quotesCsv: (q: { from?: string; to?: string }) => `/api/v1/reports/quotes.csv${enc(q)}`,
  sla: (q: { from?: string; to?: string; group?: SlaGroup }) => api<SlaReport>(`/reports/sla${enc(q)}`),
  utilisation: (q: { from?: string; to?: string }) => api<UtilisationReport>(`/reports/utilisation${enc(q)}`),
  aging: () => api<AgingReport>("/reports/aging"),
  profitability: (q: { from?: string; to?: string; group?: "client" | "agreement" }) => api<ProfitabilityReport>(`/reports/profitability${enc(q)}`),
  satisfaction: (q: { from?: string; to?: string; group?: SatisfactionGroup }) => api<SatisfactionReport>(`/reports/satisfaction${enc(q)}`),
  /** href of the CSV that matches a report page's query */
  csv: (report: ReportName | "satisfaction", q: Record<string, string | undefined> = {}) => `/api/v1/reports/${report}.csv${enc(q)}`,
  myDashboard: () => api<MyDashboard>("/dashboard/me"),
  managerDashboard: () => api<ManagerDashboard>("/reports/dashboard"),
  schedules: () => api<ReportSchedule[]>("/reports/schedules"),
  createSchedule: (json: ScheduleInput) => api<ReportSchedule>("/reports/schedules", { method: "POST", json }),
  updateSchedule: (id: number, json: ScheduleInput) => api<ReportSchedule>(`/reports/schedules/${id}`, { method: "PATCH", json }),
  scheduleRuns: (id: number) => api<ScheduleRun[]>(`/reports/schedules/${id}/runs`),
};
export const getCostRates = () => api<{ user_id: number; cost_rate_cents: number | null }[]>("/users/cost-rates");
export const getCostRate = (userId: number) => api<{ user_id: number; cost_rate_cents: number | null }>(`/users/${userId}/cost-rate`);
export const putCostRate = (userId: number, cost_rate_cents: number | null) =>
  api<{ user_id: number; cost_rate_cents: number | null }>(`/users/${userId}/cost-rate`, { method: "PUT", json: { cost_rate_cents } });

// Hudu articles related to a ticket: links only, the content stays in Hudu.
export interface HuduArticle {
  id: string;
  title: string;
  url: string;
  updated_at: string | null;
  scope: "client" | "global";
}
export interface HuduArticles {
  configured: boolean;
  /** Link to the Hudu search for the ticket's client, when the integration knows its base URL. */
  hudu_url?: string | null;
  articles: HuduArticle[];
  error: string | null;
}

export interface OnboardingStep {
  step: "staff_sso" | "portal_sso" | "mail" | "calendar";
  status: "ok" | "missing" | "error" | "restart_needed";
  message: string;
}
export interface OnboardingStatus {
  steps: OnboardingStep[];
}
export interface OnboardingCreated {
  app_id: string;
  created: boolean;
  powershell?: string;
}
export interface OnboardingConnected {
  kind: "portal" | "mail";
  app_id: string;
  connected: boolean;
  secret_created: boolean;
  differences: string[];
  powershell: string | null;
}

export interface TicketRmmRun {
  id: number;
  ticket_id: number;
  cmd_id: string;
  device_id: string;
  agent_id: string;
  definition_content_id: string;
  title: string;
  status: string;
  reason: string | null;
  started_by: string | null;
  created_at: string;
  finished_at: string | null;
  time_entry_id: number | null;
}
export const listTicketRmmRuns =(ticketId: number) => api<TicketRmmRun[]>(`/tickets/${ticketId}/rmm-runs`);
export const startTicketRmmRun = (ticketId: number, body: { definition_content_id: string; params: Record<string, unknown> }) =>
  api<TicketRmmRun>(`/tickets/${ticketId}/rmm-runs`, { method: "POST", json: body });
