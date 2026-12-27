import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { api } from "./api";
import { can, useMe } from "./auth";
import ErrorBoundary from "./components/ErrorBoundary";
import { useToast } from "./components/Toast";
import Audit from "./pages/Audit";
import Agreements from "./pages/billing/Agreements";
import BillingLayout from "./pages/billing/BillingLayout";
import { InvoiceList, InvoicePage } from "./pages/billing/Invoices";
import CreditMemos from "./pages/billing/CreditMemos";
import LateFees from "./pages/billing/LateFees";
import Payments from "./pages/billing/Payments";
import Products from "./pages/billing/Products";
import Rates from "./pages/billing/Rates";
import Receivables from "./pages/billing/Receivables";
import AgingReport from "./pages/reports/AgingReport";
import ProfitabilityReport from "./pages/reports/ProfitabilityReport";
import QuoteReport from "./pages/reports/QuoteReport";
import ReportSchedules from "./pages/reports/ReportSchedules";
import SatisfactionReport from "./pages/reports/SatisfactionReport";
import SlaReport from "./pages/reports/SlaReport";
import UtilisationReport from "./pages/reports/UtilisationReport";
import Forecast from "./pages/crm/Forecast";
import Leads from "./pages/crm/Leads";
import OpportunityPage from "./pages/crm/OpportunityPage";
import Pipeline from "./pages/crm/Pipeline";
import Inventory from "./pages/procurement/Inventory";
import MarkupRules from "./pages/procurement/MarkupRules";
import PurchaseOrderPage from "./pages/procurement/PurchaseOrderPage";
import PurchaseOrders from "./pages/procurement/PurchaseOrders";
import Vendors from "./pages/procurement/Vendors";
import Renewals from "./pages/crm/Renewals";
import Sales from "./pages/crm/Sales";
import CsatPage from "./portal/CsatPage";
import PortalApp from "./portal/PortalApp";
import QuotePage from "./pages/quotes/QuotePage";
import QuotesList from "./pages/quotes/QuotesList";
import RateCard from "./pages/quotes/RateCard";
import SurveyPage from "./pages/quotes/SurveyPage";
import ProjectDetail from "./pages/ProjectDetail";
import Projects from "./pages/Projects";
import Profile from "./pages/Profile";
import Reminders from "./pages/billing/Reminders";
import Reports from "./pages/billing/Reports";
import { RunList, RunPage } from "./pages/billing/Runs";
import Dashboard from "./pages/Dashboard";
import ApiKeys from "./pages/ApiKeys";
import Automation from "./pages/Automation";
import Webhooks from "./pages/Webhooks";
import Integrations from "./pages/Integrations";
import CompliancePage from "./pages/CompliancePage";
import SecurityPage from "./pages/SecurityPage";
import WarrantyReport from "./pages/WarrantyReport";
import OnCall from "./pages/OnCall";
import OnCallWidget from "./OnCallWidget";
import RmmDevice from "./pages/rmm/RmmDevice";
import RmmDevices from "./pages/rmm/RmmDevices";
import RmmEnrollment from "./pages/rmm/RmmEnrollment";
import Login from "./pages/Login";
import OrganizationDetail from "./pages/OrganizationDetail";
import Organizations from "./pages/Organizations";
import Settings, { SettingsLayout } from "./pages/Settings";
import GeneralSettings from "./pages/admin/settings/GeneralSettings";
import MailCalendarSettings from "./pages/admin/settings/MailCalendarSettings";
import TicketSettings from "./pages/admin/settings/TicketSettings";
import BillingSettings from "./pages/admin/settings/BillingSettings";
import PortalSettings from "./pages/admin/settings/PortalSettings";
import SalesSettings from "./pages/admin/settings/SalesSettings";
import SchedulingSettings from "./pages/admin/settings/SchedulingSettings";
import Expenses from "./pages/Expenses";
import Timesheet from "./pages/Timesheet";
import TimerBar from "./pages/TimerBar";
import TicketDetail from "./pages/TicketDetail";
import Search from "./pages/Search";
import Tickets from "./pages/Tickets";
import Users from "./pages/Users";
import Setup from "./pages/admin/Setup";
import AdminLayout from "./nav/AdminLayout";
import AllPages from "./nav/AllPages";
import CommandPalette from "./nav/CommandPalette";
import { NAV_SECTIONS, canOpen, itemForPath, settingsPages, visibleItems } from "./nav/navConfig";
import Rail, { Icon } from "./nav/Rail";
import { useBookmarks } from "./nav/useBookmarks";

// The dispatch board pulls in react-big-calendar, so it is split into its own chunk.
const Dispatch = lazy(() => import("./pages/Dispatch"));
const RmmWebhooks = lazy(() => import("./pages/rmm/RmmWebhooks"));
const RmmCatalog = lazy(() => import("./pages/rmm/RmmCatalog"));
const RmmDraft = lazy(() => import("./pages/rmm/RmmDraft"));
const RmmPatching = lazy(() => import("./pages/rmm/RmmPatching"));
const RmmDrafts = lazy(() => import("./pages/rmm/RmmDrafts"));

function Layout() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const logout = useMutation({
    mutationFn: () => api("/auth/logout", { method: "POST" }),
    onSuccess: () => {
      qc.setQueryData(["me"], null); // App swaps to the login page
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" }); // drop cached client data
    },
  });
  const { pathname, state } = useLocation();
  const showToast = useToast();
  const kbMoved = !!(state as { kbMoved?: boolean } | null)?.kbMoved;
  useEffect(() => {
    if (kbMoved) showToast({ message: "The knowledge base moved to Hudu. Related articles show on each ticket." });
  }, [kbMoved, showToast]);
  const bookmarks = useBookmarks(me);
  const [allOpen, setAllOpen] = useState(false);
  const allButton = useRef<HTMLButtonElement>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const closeAll = useCallback(() => setAllOpen(false), []);
  const [moreOpen, setMoreOpen] = useState(false);
  useEffect(() => {
    closeAll(); // any navigation closes the panel and the phone menu
    setMoreOpen(false);
  }, [pathname, closeAll]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault(); // works inside inputs too; also beats the browser's own Ctrl+K
        setPaletteOpen(true);
      } else if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !typing && !paletteOpen) {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [paletteOpen]);
  const page = itemForPath(pathname);
  const current = page && canOpen(me, page) ? page : undefined;
  const section = NAV_SECTIONS.find((s) => s.id === current?.section);
  const settingsPage = current?.id === "settings" ? settingsPages(me).find((p) => pathname.startsWith(`/admin/settings/${p.path}`)) : undefined;
  const listPage = !!current && (settingsPage != null || pathname.replace(/\/$/, "") === current.route);
  const starred = !!current && bookmarks.isBookmarked(current.id);
  if (!me) return null;
  return (
    <div className="min-h-screen md:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-blue-600 focus:px-3 focus:py-1.5 focus:text-on-accent">
        Skip to content
      </a>
      <Rail
        me={me}
        bookmarks={bookmarks}
        allOpen={allOpen}
        onToggleAll={() => setAllOpen((o) => !o)}
        allButtonRef={allButton}
        onGoTo={() => setPaletteOpen(true)}
      />
      {/* A palette error must not blank the app; its fallback sits over the page, out of the flex layout. */}
      <div className="fixed inset-x-4 top-4 z-50 md:left-24">
        <ErrorBoundary>
          <CommandPalette me={me} bookmarks={bookmarks} open={paletteOpen} onClose={() => setPaletteOpen(false)} />
        </ErrorBoundary>
      </div>
      {allOpen && <AllPages me={me} bookmarks={bookmarks} onClose={closeAll} returnFocus={allButton} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2 md:flex-wrap md:px-8">
          {current && (
            <span className="min-w-0 truncate text-sm text-slate-500">
              <span className="hidden sm:inline">{section?.label} › </span>
              {settingsPage ? <>{current.label} › <b className="font-semibold text-slate-900">{settingsPage.label}</b></> : <b className="font-semibold text-slate-900">{current.label}</b>}
            </span>
          )}
          {/* Detail pages (a ticket, a client) have nothing of their own to bookmark. */}
          {listPage && current && (
            <button
              type="button"
              aria-pressed={starred}
              onClick={() => bookmarks.toggle(current.id)}
              className={`hidden items-center gap-1 rounded-lg border bg-surface px-2 py-0.5 text-xs md:inline-flex ${starred ? "border-amber-700 text-amber-700" : "border-slate-300 text-slate-600 hover:bg-slate-100"}`}
            >
              <Icon name="star" className="h-3.5 w-3.5" filled={starred} />
              {starred ? "Bookmarked" : "Bookmark this page"}
            </button>
          )}
          <div className="ml-auto flex items-center gap-3">
            {can(me, "time:write") && <TimerBar />}
            <div className="hidden [&>section]:mt-0 [&>section]:py-1 sm:block">
              <OnCallWidget />
            </div>
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label="Search"
              onClick={() => setPaletteOpen(true)}
              className="grid h-11 w-11 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 md:hidden"
            >
              <Icon name="search" />
            </button>
            <button
              type="button"
              aria-haspopup="dialog"
              aria-keyshortcuts="Control+K Meta+K"
              onClick={() => setPaletteOpen(true)}
              className="hidden w-64 items-center gap-2 rounded-lg border border-slate-300 bg-surface px-3 py-1.5 text-left text-sm text-slate-500 hover:bg-slate-100 md:flex"
            >
              <Icon name="search" className="h-4 w-4" />
              Go to (Ctrl K)
            </button>
            <button type="button" className="hidden text-sm text-blue-700 hover:underline md:block" onClick={() => logout.mutate()}>Sign out</button>
            <div className="relative md:hidden">
              <button
                type="button"
                aria-label="More"
                aria-haspopup="menu"
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen((o) => !o)}
                className="grid h-11 w-11 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <Icon name="more" />
              </button>
              {moreOpen && (
                <ul
                  role="menu"
                  aria-label="More"
                  className="absolute right-0 top-full z-30 w-48 rounded-lg border border-slate-200 bg-surface p-1 text-slate-700 shadow-card"
                  onKeyDown={(e) => e.key === "Escape" && setMoreOpen(false)}
                >
                  {listPage && current && (
                    <li role="none">
                      <button
                        type="button"
                        role="menuitem"
                        className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-left text-sm hover:bg-slate-100"
                        onClick={() => {
                          bookmarks.toggle(current.id);
                          setMoreOpen(false);
                        }}
                      >
                        <Icon name="star" className="h-4 w-4" filled={starred} />
                        {starred ? "Bookmarked" : "Bookmark this page"}
                      </button>
                    </li>
                  )}
                  <li role="none">
                    <button type="button" role="menuitem" className="flex min-h-11 w-full items-center rounded-md px-3 text-left text-sm hover:bg-slate-100" onClick={() => logout.mutate()}>
                      Sign out
                    </button>
                  </li>
                </ul>
              )}
            </div>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="relative min-w-0 flex-1 overflow-x-auto p-4 pb-24 focus:outline-none md:p-8">
          <div className="mx-auto max-w-6xl">
            {bookmarks.error && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{bookmarks.error}</p>}
            <ErrorBoundary><Outlet /></ErrorBoundary>
          </div>
        </main>
      </div>
    </div>
  );
}

/** Old top-level admin URLs: same page under /admin/, query string kept. */
function KeepSearch({ to }: { to: string }) {
  return <Navigate to={{ pathname: to, search: useLocation().search }} replace />;
}

export default function App() {
  // The client portal has its own sign-in and shell; it never touches the staff session.
  const path = useLocation().pathname;
  if (path === "/csat") return <CsatPage />; // public, opened from an emailed link
  if (path.startsWith("/portal")) return <PortalApp />;
  return <StaffApp />;
}

function StaffApp() {
  const { data: me, isLoading, error } = useMe();
  if (isLoading) return <p className="p-6">Loading…</p>;
  if (error) return <p className="p-6 text-red-700">Cannot reach the API.</p>;
  if (!me) return <Login />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/search" element={<Search />} />
        <Route path="/tickets" element={<Tickets />} />
        <Route path="/tickets/:id" element={<TicketDetail />} />
        {can(me, "ticket:read") && (
          <>
            <Route path="/projects" element={<Projects />} />
            <Route path="/projects/:id" element={<ProjectDetail />} />
          </>
        )}
        <Route
          path="/dispatch"
          element={can(me, "schedule:read") ? <Suspense fallback={<p>Loading…</p>}><Dispatch /></Suspense> : <Navigate to="/" replace />}
        />
        <Route path="/oncall" element={can(me, "schedule:read") ? <OnCall /> : <Navigate to="/" replace />} />
        <Route path="/rmm/devices" element={can(me, "rmm:view") ? <RmmDevices /> : <Navigate to="/" replace />} />
        <Route path="/rmm/devices/:id" element={can(me, "rmm:view") ? <RmmDevice /> : <Navigate to="/" replace />} />
        <Route path="/rmm/patching" element={can(me, "rmm:view") ? <Suspense fallback={<p>Loading…</p>}><RmmPatching tab="devices" /></Suspense> : <Navigate to="/" replace />} />
        <Route path="/rmm/patching/approvals" element={can(me, "rmm:view") ? <Suspense fallback={<p>Loading…</p>}><RmmPatching tab="updates" /></Suspense> : <Navigate to="/" replace />} />
        <Route path="/rmm/patching/schedules" element={can(me, "rmm:view") ? <Suspense fallback={<p>Loading…</p>}><RmmPatching tab="schedules" /></Suspense> : <Navigate to="/" replace />} />
        <Route path="/rmm/patching/history" element={can(me, "rmm:view") ? <Suspense fallback={<p>Loading…</p>}><RmmPatching tab="history" /></Suspense> : <Navigate to="/" replace />} />
        <Route path="/rmm/enrollment" element={can(me, "rmm:view") ? <RmmEnrollment /> : <Navigate to="/" replace />} />
        <Route path="/rmm/keys" element={<Navigate to="/profile#hardware-keys" replace />} />
        <Route path="/rmm/admin/webhooks" element={can(me, "rmm:admin") ? <Suspense fallback={<p>Loading…</p>}><RmmWebhooks /></Suspense> : <Navigate to="/" replace />} />
        <Route path="/rmm/admin/catalog" element={can(me, "rmm:admin") ? <Suspense fallback={<p>Loading…</p>}><RmmCatalog /></Suspense> : <Navigate to="/" replace />} />
        <Route path="/rmm/admin/catalog/drafts" element={can(me, "rmm:admin") ? <Suspense fallback={<p>Loading…</p>}><RmmDrafts /></Suspense> : <Navigate to="/" replace />} />
        <Route path="/rmm/admin/catalog/drafts/new" element={can(me, "rmm:admin") ? <Suspense fallback={<p>Loading…</p>}><RmmDraft /></Suspense> : <Navigate to="/" replace />} />
        <Route path="/rmm/admin/catalog/drafts/:id" element={can(me, "rmm:admin") ? <Suspense fallback={<p>Loading…</p>}><RmmDraft /></Suspense> : <Navigate to="/" replace />} />
        <Route path="/timesheet" element={can(me, "time:write") ? <Timesheet /> : <Navigate to="/" replace />} />
        <Route path="/expenses" element={can(me, "time:write") ? <Expenses /> : <Navigate to="/" replace />} />
        <Route path="/organizations" element={<Organizations />} />
        <Route path="/organizations/:id" element={<OrganizationDetail />} />
        {can(me, "billing:read") && (
          <Route path="/billing" element={<BillingLayout />}>
            <Route index element={<Navigate to={visibleItems(me).find((i) => i.route.startsWith("/billing/"))?.route ?? "/billing/agreements"} replace />} />
            {can(me, "invoice:read") && (
              <>
                <Route path="runs" element={<RunList />} />
                <Route path="runs/:id" element={<RunPage />} />
                <Route path="invoices" element={<InvoiceList />} />
                <Route path="invoices/:id" element={<InvoicePage />} />
                <Route path="receivables" element={<Receivables />} />
                <Route path="reminders" element={<Reminders />} />
                <Route path="payments" element={<Payments />} />
                <Route path="credit-memos" element={<CreditMemos />} />
                <Route path="late-fees" element={<LateFees />} />
              </>
            )}
            <Route path="agreements" element={<Agreements />} />
            <Route path="products" element={<Products />} />
            <Route path="rates" element={<Rates />} />
            <Route path="reports" element={can(me, "report:read") && can(me, "invoice:read") ? <Reports /> : <Navigate to="/billing" replace />} />
            <Route path="*" element={<Navigate to="/billing" replace />} />
          </Route>
        )}
        {can(me, "crm:read") && (
          <>
            <Route path="/crm" element={<Sales />}>
              <Route index element={<Navigate to="pipeline" replace />} />
              <Route path="pipeline" element={<Pipeline />} />
              <Route path="leads" element={<Leads />} />
              <Route path="forecast" element={<Forecast />} />
              <Route path="renewals" element={<Renewals />} />
            </Route>
            <Route path="/crm/opportunities/:id" element={<OpportunityPage />} />
          </>
        )}
        {can(me, "procurement:read") && (
          <>
            <Route path="/procurement" element={<PurchaseOrders />} />
            <Route path="/procurement/vendors" element={<Vendors />} />
            <Route path="/procurement/purchase-orders/:id" element={<PurchaseOrderPage />} />
            <Route path="/procurement/inventory" element={<Inventory />} />
            <Route path="/procurement/markup" element={<MarkupRules />} />
          </>
        )}
        {can(me, "quote:read") && (
          <>
            <Route path="/quotes" element={<QuotesList />} />
            <Route path="/quotes/rates" element={<RateCard />} />
            <Route path="/quotes/surveys/:id" element={<SurveyPage />} />
            <Route path="/quotes/:id" element={<QuotePage />} />
          </>
        )}
        {can(me, "report:read") && (
          <>
            <Route path="/reports/sla" element={<SlaReport />} />
            <Route path="/reports/utilisation" element={<UtilisationReport />} />
            <Route path="/reports/aging" element={<AgingReport />} />
            <Route path="/reports/profitability" element={<ProfitabilityReport />} />
            <Route path="/reports/satisfaction" element={<SatisfactionReport />} />
            <Route path="/reports/quotes" element={<QuoteReport />} />
            <Route path="/reports/schedules" element={<ReportSchedules />} />
          </>
        )}
        <Route path="/warranty" element={can(me, "report:read") ? <WarrantyReport /> : <Navigate to="/" replace />} />
        <Route path="/security/assessment" element={can(me, "org:read") ? <CompliancePage /> : <Navigate to="/" replace />} />
        <Route path="/security" element={can(me, "org:read") ? <SecurityPage /> : <Navigate to="/" replace />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to={visibleItems(me).find((i) => i.section === "admin")?.route ?? "/"} replace />} />
          <Route path="users" element={can(me, "user:manage") ? <Users /> : <Navigate to="/admin" replace />} />
          <Route path="setup" element={can(me, "config:manage") && me.role === "admin" ? <Setup /> : <Navigate to="/admin" replace />} />
          <Route path="integrations" element={can(me, "integration:manage") ? <Integrations /> : <Navigate to="/admin" replace />} />
          <Route path="automation" element={can(me, "automation:manage") ? <Automation /> : <Navigate to="/admin" replace />} />
          <Route path="webhooks" element={can(me, "automation:manage") ? <Webhooks /> : <Navigate to="/admin" replace />} />
          <Route path="api-keys" element={can(me, "apikey:manage") ? <ApiKeys /> : <Navigate to="/admin" replace />} />
          <Route path="audit" element={can(me, "audit:read") ? <Audit /> : <Navigate to="/admin" replace />} />
          <Route
            path="settings"
            element={can(me, "config:manage") || can(me, "service:configure") ? <SettingsLayout /> : <Navigate to="/" replace />}
          >
            <Route index element={<Settings />} />
            {([
              ["tickets", "service:configure", <TicketSettings />],
              ["scheduling", "service:configure", <SchedulingSettings />],
              ["mail", "config:manage", <MailCalendarSettings />],
              ["billing", "config:manage", <BillingSettings />],
              ["portal", "config:manage", <PortalSettings />],
              ["sales", "config:manage", <SalesSettings />],
              ["general", "config:manage", <GeneralSettings />],
            ] as const).map(([path, perm, page]) => (
              <Route key={path} path={path} element={can(me, perm) ? page : <Navigate to="/admin/settings" replace />} />
            ))}
          </Route>
        </Route>
        {/* Moved and removed pages */}
        <Route path="/settings" element={<Navigate to="/admin/settings" replace />} />
        <Route path="/users" element={<Navigate to="/admin/users" replace />} />
        <Route path="/kb/*" element={<Navigate to="/tickets" replace state={{ kbMoved: true }} />} />
        {["integrations", "automation", "webhooks", "api-keys", "audit", "setup"].map((p) => (
          <Route key={p} path={`/${p}`} element={<KeepSearch to={`/admin/${p}`} />} />
        ))}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
