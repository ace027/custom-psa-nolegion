import type { AuditEntry } from "../api";

/** Past-tense phrase per audit action code, said after the person's name. Unknown codes fall back to the server sentence. */
export const ACTION_LABEL: Record<string, string> = {
  "auth.login": "signed in",
  "auth.login_failed": "failed to sign in",
  "auth.logout": "signed out",
  "auth.sessions_revoked": "signed out all sessions",
  "portal.login": "signed in to the portal",
  "portal.login_failed": "failed to sign in to the portal",
  "survey.photo_add": "added a survey photo",
  "survey.photo_update": "captioned a survey photo",
  "survey.photo_delete": "removed a survey photo",
  "portal.quote_sign": "signed a quote in the portal",
  "portal.quote_decline": "declined a quote in the portal",
  "portal.logout": "signed out of the portal",
  "portal.sso_linked": "linked a portal single sign-on account",
  "api_key.revoked": "revoked an API key",
  "user.create": "added a user",
  "user.update": "updated a user",
  "user.notification_prefs": "changed email alerts",
  "attachment.scan_infected": "found malware in an attachment",
  "attachment.rescan": "asked for an attachment to be scanned again",
  "attachment.scan_failed": "could not check an attachment for malware",
  "email.set_aside": "set aside an email that could not be read",
  "email.set_aside_retry": "asked for a set-aside email to be tried again",
  "email.set_aside_dismiss": "dismissed a set-aside email",
  "settings.update": "changed settings",
  "contact.create": "added a contact",
  "contact.update": "updated a contact",
  "contact.archive": "archived a contact",
  "organization.create": "added a client",
  "organization.update": "updated a client",
  "business_hours.set": "changed a client's business hours",
  "business_hours.cleared": "put a client back on the company hours",
  "lead.create": "added a lead",
  "lead.update": "updated a lead",
  "opportunity_stage.create": "added a sales stage",
  "ticket_status.create": "added a ticket status",
  "custom_field.create": "added a custom field",
  "product.create": "added a product",
  "vendor.create": "added a vendor",
  "markup_rule.create": "added a markup rule",
  "markup_rule.delete": "deleted a markup rule",
  "holiday.create": "added a holiday",
  "holiday.update": "updated a holiday",
  "holiday.delete": "deleted a holiday",
  "internal_time.create": "added an internal time type",
  "report_schedule.create": "created a report schedule",
  "automation.rule_created": "created an automation rule",
  "integration.created": "connected an integration",
  "integration.tested": "tested an integration",
  "integration.sync_requested": "started an integration sync",
  "integration.alerts_poll_requested": "requested an alert check",
  "notice.refresh": "refreshed a billing notice",
  "oncall.override_create": "added an on-call override",
  "oncall.override_delete": "removed an on-call override",
  "oncall.rotation_create": "added an on-call rotation",
  "time_off.create": "booked time off",
  "time_off.cancel": "cancelled time off",
  "timer.start": "started a timer",
  "timer.stop": "stopped a timer",
  "timer.discard": "discarded a timer",
  "onboarding.consent_started": "started onboarding consent",
  "onboarding.consent_granted": "granted onboarding consent",
  "onboarding.consent_failed": "failed onboarding consent",
  "onboarding.portal_app_created": "created the portal app",
  "onboarding.finished": "finished onboarding",
  "csat.respond_failed": "could not record a survey answer",
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Action codes for the Action filter, labelled in sentence case. */
export const ACTION_OPTIONS = Object.entries(ACTION_LABEL)
  .map(([value, phrase]) => ({ value, label: cap(phrase) }))
  .sort((a, b) => a.label.localeCompare(b.label));

export function who(a: AuditEntry): string {
  if (a.actor_name) return a.actor_name;
  if (a.actor_type === "system") return "System";
  if (a.actor_type === "anonymous") return "Someone (not signed in)";
  return `User #${a.actor_id}`;
}

/** What happened, without the person: 'updated a contact for Acme'. */
export function sentence(a: AuditEntry): string {
  const phrase = ACTION_LABEL[a.action];
  if (phrase) return a.organization_name ? `${phrase} for ${a.organization_name}` : phrase;
  const p = who(a);
  return a.summary.startsWith(`${p} `) ? a.summary.slice(p.length + 1) : a.summary;
}

const isEmpty = (v: unknown) => v === null || v === undefined || v === "" || v === "(empty)";
/** A create entry: the codes that end in create/created. */
export const isCreate = (a: AuditEntry) => /(^|[._])created?$/.test(a.action);
/** 'Phone: 2, Name: Bob' for the fields a create entry actually set; '' when none. */
export const createdWith = (a: AuditEntry) => a.changes.filter((c) => !isEmpty(c.after)).map((c) => `${c.label}: ${c.after}`).join(", ");
