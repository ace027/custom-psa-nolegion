import { Fragment, useEffect, useRef, useState } from "react";
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { can, useMe } from "../../auth";
import StatusBadge, { Tone } from "../../components/StatusBadge";
import usePhone from "../../components/usePhone";
import { inputCls } from "../../ui";
import { usePendingNotices } from "./Reminders";
import { useReceivables } from "./Receivables";

const CATALOG_TABS = ["agreements", "products", "rates", "reports"];

type Tab = { to: string; label: string; badge?: { text: string; tone: Tone } };

export default function BillingLayout() {
  const { data: me } = useMe();
  const invoices = can(me, "invoice:read");
  const { pathname } = useLocation();
  const nav = useNavigate();
  const phone = usePhone();
  const rec = useReceivables(invoices);
  const pending = usePendingNotices(invoices).data?.total ?? 0;
  const overdue = rec.data?.totals.overdue_invoice_count ?? 0;
  // shortcut: pages not yet moved to PageHeader (phase 21 wave 3) get the tab name as their h1 here;
  // it disappears by itself once the page renders its own h1. Drop it when every billing page does.
  const outlet = useRef<HTMLDivElement>(null);
  const [ownTitle, setOwnTitle] = useState(true);
  useEffect(() => {
    const el = outlet.current;
    if (!el) return;
    const check = () => setOwnTitle(!!el.querySelector("h1"));
    check();
    const obs = new MutationObserver(check);
    obs.observe(el, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, [pathname]);
  // Catalog-only users (billing:read without invoice:read) land on Agreements; the API refuses
  // invoice data to them anyway.
  if (me && !invoices && !CATALOG_TABS.some((t) => pathname.startsWith(`/billing/${t}`)))
    return <Navigate to="/billing/agreements" replace />;

  // Groups: daily work · month end and corrections · setup · reports (I3 A: dividers, no labels).
  const groups = ([
    invoices
      ? [
          { to: "/billing/invoices", label: "Invoices" },
          { to: "/billing/receivables", label: "Receivables", badge: overdue > 0 ? { text: `${overdue} overdue`, tone: "danger" as const } : undefined },
          { to: "/billing/payments", label: "Payments" },
          { to: "/billing/reminders", label: "Client emails", badge: pending > 0 ? { text: `${pending} to review`, tone: "warning" as const } : undefined },
        ]
      : [],
    invoices
      ? [
          { to: "/billing/runs", label: "Monthly runs" },
          { to: "/billing/credit-memos", label: "Credit memos" },
          { to: "/billing/late-fees", label: "Late fees" },
        ]
      : [],
    [
      { to: "/billing/agreements", label: "Agreements" },
      { to: "/billing/products", label: "Products" },
      { to: "/billing/rates", label: "Rates" },
    ],
    can(me, "report:read") ? [{ to: "/billing/reports", label: "Reports" }] : [],
  ] as Tab[][]).filter((g) => g.length > 0);
  const tabs = groups.flat();
  const current = tabs.find((t) => pathname === t.to || pathname.startsWith(`${t.to}/`));

  const tabCls = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-1.5 whitespace-nowrap rounded-t px-2 py-1.5 text-sm ${isActive ? "border-b-2 border-blue-600 font-medium" : "text-slate-600 hover:bg-slate-100"}`;

  return (
    <div className="space-y-4">
      {phone ? (
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Billing page</span>
          <select className={inputCls} value={current?.to ?? ""} onChange={(e) => nav(e.target.value)}>
            {!current && <option value="">Choose a page…</option>}
            {tabs.map((t) => (
              <option key={t.to} value={t.to}>
                {t.badge ? `${t.label} (${t.badge.text})` : t.label}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <nav aria-label="Billing" className="flex items-end gap-1 overflow-x-auto border-b border-slate-200">
          {groups.map((g, i) => (
            <Fragment key={g[0].to}>
              {i > 0 && <span aria-hidden="true" className="mx-1.5 mb-2 h-5 w-px shrink-0 bg-slate-300" />}
              {g.map((t) => (
                <NavLink key={t.to} to={t.to} className={tabCls}>
                  {t.label}
                  {t.badge && <> <StatusBadge tone={t.badge.tone}>{t.badge.text}</StatusBadge></>}
                </NavLink>
              ))}
            </Fragment>
          ))}
        </nav>
      )}
      {!ownTitle && current?.to === pathname.replace(/\/$/, "") && <h1 className="text-2xl font-bold tracking-tight">{current.label}</h1>}
      <div ref={outlet}>
        <Outlet />
      </div>
    </div>
  );
}
