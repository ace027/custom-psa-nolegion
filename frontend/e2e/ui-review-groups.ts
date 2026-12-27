// Review groups for e2e/ui-review.spec.ts. Add a group here for each UI review phase.
export type Capture = {
  slug: string;
  label: string;
  path?: string;
  /** CSS selector of a link to click on the page loaded from `path` (detail pages, so no ids are hard-coded). */
  open?: string;
  /** Key state to capture after load. `click` is the accessible name of a button or link, or a field label. `fill` is [CSS selector, text]. */
  action?: { click?: string; press?: string; fill?: [string, string] };
  /** Capture at this width only (the phone nav exists as a menu only at 390). */
  only?: number;
  /** Captured before sign-in (the portal login page). */
  public?: boolean;
};

/** `portal` groups sign in as this contact through the dev-only link CLI (app.dev_portal_link) instead of staff Dev login. */
export type Group = { user: string; captures: Capture[]; portal?: { email: string; devices?: boolean } };

const palette: Capture = {
  slug: "shell-command-palette",
  label: "Command palette",
  path: "/dashboard",
  action: { press: "Control+K" },
};

export const GROUPS: Record<string, Group> = {
  "service-desk": {
    user: "tech@example.com",
    captures: [
      { slug: "dashboard", label: "Dashboard", path: "/dashboard" },
      // The search box has no label or placeholder, so it is found by CSS.
      { slug: "search", label: "Search results", path: "/search", action: { fill: ["main input", "printer"], press: "Enter" } },
      { slug: "tickets", label: "Ticket list", path: "/tickets" },
      { slug: "ticket-detail", label: "Ticket detail", path: "/tickets", open: 'a[href^="/tickets/"]' },
      // The composer is always rendered; clicking the "Add a note" field is the key state.
      { slug: "ticket-detail-note", label: "Ticket detail, note composer", path: "/tickets", open: 'a[href^="/tickets/"]', action: { click: "Add a note" } },
      { slug: "tickets-new", label: "New ticket dialog", path: "/tickets?new=1" },
      { slug: "dispatch", label: "Dispatch board", path: "/dispatch" },
      // The To schedule panel is desktop only; "Book" on its first ticket opens the prefilled booking dialog.
      { slug: "dispatch-to-schedule", label: "Dispatch, To schedule panel Book", path: "/dispatch", action: { click: "Book #" }, only: 1280 },
      { slug: "oncall", label: "On call", path: "/oncall" },
      { slug: "timesheet", label: "Timesheet", path: "/timesheet" },
      { slug: "expenses", label: "Expenses", path: "/expenses" },
      palette,
      // Phone nav: the bottom bar's "All pages" button opens the full page list.
      { slug: "shell-mobile-nav", label: "Phone nav menu", path: "/dashboard", action: { click: "All pages" }, only: 390 },
    ],
  },
  billing: {
    user: "billing@example.com",
    captures: [
      { slug: "runs", label: "Billing runs", path: "/billing/runs" },
      // The dev seed has last month's finalized run and this month's draft run (app/seed.py seed_invoices).
      { slug: "run-detail", label: "Billing run detail (first run listed)", path: "/billing/runs", open: 'a[href^="/billing/runs/"]' },
      { slug: "invoices", label: "Invoices", path: "/billing/invoices" },
      { slug: "invoice-detail", label: "Invoice detail (draft, first listed)", path: "/billing/invoices", open: 'a[href^="/billing/invoices/"]' },
      // ?pay=open lists only finalized invoices that still owe money (the seed's overdue ones).
      { slug: "invoice-detail-final", label: "Invoice detail (finalized, owes money)", path: "/billing/invoices?pay=open", open: 'a[href^="/billing/invoices/"]' },
      { slug: "receivables", label: "Receivables", path: "/billing/receivables" },
      { slug: "reminders", label: "Client emails", path: "/billing/reminders" },
      { slug: "payments", label: "Payments", path: "/billing/payments" },
      // The record-payment form opens from ?new=1 (the link used on invoices and receivables); nothing is submitted.
      { slug: "payments-new", label: "Payments, record form open", path: "/billing/payments?new=1" },
      // The new agreement and credit memo forms are inline on their pages, so the list captures show them.
      { slug: "credit-memos", label: "Credit memos", path: "/billing/credit-memos" },
      { slug: "late-fees", label: "Late fees", path: "/billing/late-fees" },
      { slug: "agreements", label: "Agreements", path: "/billing/agreements" },
      { slug: "products", label: "Products", path: "/billing/products" },
      { slug: "rates", label: "Rates", path: "/billing/rates" },
      { slug: "reports", label: "Billing reports", path: "/billing/reports" },
      palette,
    ],
  },
  "billing-tech": {
    user: "tech@example.com",
    captures: [
      { slug: "agreements", label: "Agreements (tech)", path: "/billing/agreements" },
      { slug: "products", label: "Products (tech)", path: "/billing/products" },
      { slug: "rates", label: "Rates (tech)", path: "/billing/rates" },
    ],
  },
  "clients-sales": {
    user: "admin@example.com",
    captures: [
      { slug: "organizations", label: "Organizations", path: "/organizations" },
      { slug: "organization-detail", label: "Organization detail (first listed)", path: "/organizations", open: 'a[href^="/organizations/"]' },
      { slug: "crm-pipeline", label: "CRM pipeline", path: "/crm/pipeline" },
      { slug: "crm-leads", label: "CRM leads", path: "/crm/leads" },
      { slug: "crm-forecast", label: "CRM forecast", path: "/crm/forecast" },
      { slug: "crm-renewals", label: "CRM renewals", path: "/crm/renewals" },
      { slug: "quotes", label: "Quotes", path: "/quotes" },
      { slug: "quote-rates", label: "Quote rate card", path: "/quotes/rates" },
      { slug: "procurement", label: "Purchase orders", path: "/procurement" },
      { slug: "inventory", label: "Inventory", path: "/procurement/inventory" },
      { slug: "markup", label: "Markup rules", path: "/procurement/markup" },
      { slug: "warranty", label: "Warranty report", path: "/warranty" },
      { slug: "security", label: "Security", path: "/security" },
      { slug: "opportunity-detail", label: "Opportunity detail (first open deal)", path: "/crm/pipeline", open: 'a[href^="/crm/opportunities/"]' },
      { slug: "quote-detail", label: "Quote detail (first listed)", path: "/quotes", open: 'a[href^="/quotes/"]:not([href^="/quotes/rates"]):not([href^="/quotes/surveys/"])' },
      { slug: "survey", label: "Site survey (first listed)", path: "/quotes", open: 'a[href^="/quotes/surveys/"]' },
      { slug: "po-detail", label: "Purchase order detail (first listed)", path: "/procurement", open: 'a[href^="/procurement/purchase-orders/"]' },
      { slug: "vendors", label: "Vendors", path: "/procurement/vendors" },
    ],
  },
  "clients-sales-tech": {
    user: "tech@example.com",
    captures: [
      { slug: "organizations", label: "Organizations (tech)", path: "/organizations" },
      { slug: "organization-detail", label: "Organization detail (tech)", path: "/organizations", open: 'a[href^="/organizations/"]' },
      { slug: "crm-renewals", label: "CRM renewals (tech)", path: "/crm/renewals" },
      { slug: "quotes", label: "Quotes (tech)", path: "/quotes" },
    ],
  },
  "admin-reports": {
    user: "admin@example.com",
    captures: [
      { slug: "projects", label: "Projects", path: "/projects" },
      { slug: "project-detail", label: "Project detail (first listed)", path: "/projects", open: 'a[href^="/projects/"]' },
      // Tab captures load the first seeded project (id 2) directly: clicking through from the list can look for the tab before the page has rendered.
      { slug: "project-board", label: "Project board", path: "/projects/2", action: { click: "Board" } },
      { slug: "project-budget", label: "Project budget", path: "/projects/2", action: { click: "Budget" } },
      { slug: "reports-sla", label: "SLA report", path: "/reports/sla" },
      { slug: "reports-utilisation", label: "Utilisation report", path: "/reports/utilisation" },
      { slug: "reports-aging", label: "Aging report", path: "/reports/aging" },
      { slug: "reports-satisfaction", label: "Satisfaction report", path: "/reports/satisfaction" },
      { slug: "reports-profitability", label: "Profitability report", path: "/reports/profitability" },
      { slug: "reports-schedules", label: "Report schedules", path: "/reports/schedules" },
      { slug: "audit", label: "Audit log", path: "/admin/audit" },
      { slug: "admin-users", label: "Users", path: "/admin/users" },
      { slug: "settings", label: "Settings", path: "/admin/settings" },
      { slug: "settings-tickets", label: "Settings, tickets", path: "/admin/settings/tickets" },
      { slug: "settings-scheduling", label: "Settings, scheduling", path: "/admin/settings/scheduling" },
      { slug: "settings-mail", label: "Settings, mail", path: "/admin/settings/mail" },
      { slug: "settings-billing", label: "Settings, billing", path: "/admin/settings/billing" },
      { slug: "settings-portal", label: "Settings, portal", path: "/admin/settings/portal" },
      { slug: "settings-sales", label: "Settings, sales", path: "/admin/settings/sales" },
      { slug: "settings-general", label: "Settings, general", path: "/admin/settings/general" },
      { slug: "api-keys", label: "API keys", path: "/admin/api-keys" },
      { slug: "webhooks", label: "Webhooks", path: "/admin/webhooks" },
      { slug: "automation", label: "Automation", path: "/admin/automation" },
      { slug: "integrations", label: "Integrations", path: "/admin/integrations" },
      { slug: "profile", label: "Profile", path: "/profile" },
    ],
  },
  "admin-reports-tech": {
    user: "tech@example.com",
    captures: [
      { slug: "projects", label: "Projects (tech)", path: "/projects" },
      { slug: "project-detail", label: "Project detail (tech)", path: "/projects", open: 'a[href^="/projects/"]' },
      { slug: "project-board", label: "Project board (tech)", path: "/projects/2", action: { click: "Board" } },
      { slug: "project-budget", label: "Project budget (tech)", path: "/projects/2", action: { click: "Budget" } },
      { slug: "profile", label: "Profile (tech)", path: "/profile" },
    ],
  },
  portal: {
    user: "dana@contoso-dental.example.com",
    portal: { email: "dana@contoso-dental.example.com", devices: true },
    captures: [
      { slug: "portal-login", label: "Portal sign-in page", path: "/portal", public: true },
      { slug: "portal-tickets", label: "Portal tickets", path: "/portal/tickets" },
      { slug: "portal-ticket", label: "Portal ticket detail (first listed)", path: "/portal/tickets", open: 'a[href^="/portal/tickets/"]' },
      { slug: "portal-appointments", label: "Portal appointments", path: "/portal/appointments" },
      { slug: "portal-invoices", label: "Portal invoices", path: "/portal/invoices" },
      { slug: "portal-invoice", label: "Portal invoice detail (first listed)", path: "/portal/invoices", open: 'a[href^="/portal/invoices/"]' },
      { slug: "portal-devices", label: "Portal devices", path: "/portal/devices" },
      { slug: "portal-me", label: "Portal my details", path: "/portal/me" },
    ],
  },
  // Sam has no Invoices or Devices routes; /portal/invoices redirects to tickets (checked by the spec).
  "portal-limited": {
    user: "sam@contoso-dental.example.com",
    portal: { email: "sam@contoso-dental.example.com" },
    captures: [
      { slug: "portal-tickets", label: "Portal tickets (limited)", path: "/portal/tickets" },
      { slug: "portal-ticket", label: "Portal ticket detail (limited)", path: "/portal/tickets", open: 'a[href^="/portal/tickets/"]' },
      { slug: "portal-appointments", label: "Portal appointments (limited)", path: "/portal/appointments" },
      { slug: "portal-me", label: "Portal my details (limited)", path: "/portal/me" },
    ],
  },
  "service-desk-admin": {
    user: "admin@example.com",
    captures: [{ slug: "dashboard", label: "Dashboard (admin nav)", path: "/dashboard" }, palette],
  },
};
