// Word labels for permission codes, grouped by area, for the API key form (S3). The code stays visible in small grey text.

/** An API key can never carry these, whatever its owner's role (backend KEY_FORBIDDEN). */
export const KEY_FORBIDDEN = ["user:manage", "apikey:manage", "portal:manage", "config:manage", "audit:read", "risk:accept"];

export const PERMISSION_LABELS: Record<string, string> = {
  "ticket:read": "See tickets",
  "ticket:write": "Create and edit tickets",
  "time:write": "Log time",
  "timesheet:approve": "Approve timesheets",
  "schedule:read": "See the schedule",
  "schedule:write": "Book appointments",
  "timeoff:approve": "Approve time off",
  "project:write": "Edit projects",
  "project:cancel": "Cancel projects",
  "org:read": "See clients",
  "org:write": "Edit clients, sites and contacts",
  "org:archive": "Archive clients",
  "billing:read": "See agreements, products and rates",
  "billing:write": "Edit agreements and draft invoices",
  "billing:finalize": "Finalize and void invoices",
  "invoice:read": "See invoices and payments",
  "payment:write": "Record payments",
  "charge:write": "Add product charges",
  "report:read": "See reports",
  "procurement:read": "See vendors, orders and stock",
  "procurement:write": "Edit orders and stock",
  "quote:read": "See quotes",
  "quote:write": "Build and send quotes",
  "quote:manage": "Approve quotes and edit the rate card",
  "crm:read": "See leads and opportunities",
  "crm:write": "Edit leads and opportunities",
  "user:read": "See staff",
  "integration:manage": "Manage integrations",
  "service:configure": "Edit queues, priorities and statuses",
  "automation:manage": "Manage automation and webhooks",
};

export const PERMISSION_GROUPS: { title: string; perms: string[] }[] = [
  { title: "Tickets", perms: ["ticket:read", "ticket:write", "time:write", "timesheet:approve", "schedule:read", "schedule:write", "timeoff:approve", "project:write", "project:cancel"] },
  { title: "Clients", perms: ["org:read", "org:write", "org:archive"] },
  { title: "Billing", perms: ["billing:read", "billing:write", "billing:finalize", "invoice:read", "payment:write", "charge:write", "report:read", "procurement:read", "procurement:write"] },
  { title: "Sales", perms: ["quote:read", "quote:write", "quote:manage", "crm:read", "crm:write"] },
  { title: "Admin", perms: ["user:read", "integration:manage", "service:configure", "automation:manage"] },
];

const AREAS: Record<string, string> = {
  ticket: "Tickets", time: "Time", timesheet: "Timesheets", schedule: "Schedule", timeoff: "Time off", project: "Projects",
  org: "Clients", billing: "Billing", invoice: "Invoices", payment: "Payments", charge: "Charges", report: "Reports",
  procurement: "Procurement", quote: "Quotes", crm: "Sales", user: "Staff", integration: "Integrations",
  service: "Service settings", automation: "Automation",
};

/** 'Tickets: read, write · Reports: read' */
export function summarizePermissions(perms: string[]): string {
  const byArea = new Map<string, string[]>();
  for (const p of [...perms].sort()) {
    const [area, action = ""] = p.split(":");
    const name = AREAS[area] ?? area;
    byArea.set(name, [...(byArea.get(name) ?? []), action]);
  }
  return [...byArea].map(([name, actions]) => `${name}: ${actions.join(", ")}`).join(" · ") || "None";
}
