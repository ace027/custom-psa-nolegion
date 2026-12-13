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
};

export type Group = { user: string; captures: Capture[] };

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
  "service-desk-admin": {
    user: "admin@example.com",
    captures: [{ slug: "dashboard", label: "Dashboard (admin nav)", path: "/dashboard" }, palette],
  },
};
