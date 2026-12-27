import { ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { inputCls } from "../ui";
import usePhone from "./usePhone";

export type PageTab = { label: string; to: string };

// A tab matches its own path exactly when another tab lives under it (/procurement vs /procurement/vendors),
// otherwise it also matches sub-pages (/crm/opportunities/3 stays under its list tab).
const pathOf = (t: PageTab) => t.to.split("?")[0]; // a tab may carry filters in its query
const isEnd = (t: PageTab, tabs: PageTab[]) => tabs.some((o) => o !== t && pathOf(o).startsWith(`${pathOf(t)}/`));

// S1: one flat row of URL tabs; a labelled select on phones. Separate component so a header without tabs needs no router.
function PageTabs({ tabs }: { tabs: PageTab[] }) {
  const phone = usePhone();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const current = tabs.find((t) => pathname === pathOf(t) || (!isEnd(t, tabs) && pathname.startsWith(`${pathOf(t)}/`)));
  if (phone)
    return (
      <label className="mb-4 block text-sm">
        <span className="mb-1 block font-medium text-slate-700">Page</span>
        <select className={inputCls} value={current?.to ?? ""} onChange={(e) => nav(e.target.value)}>
          {!current && <option value="">Choose a page…</option>}
          {tabs.map((t) => (
            <option key={t.to} value={t.to}>{t.label}</option>
          ))}
        </select>
      </label>
    );
  const tabCls = ({ isActive }: { isActive: boolean }) =>
    `whitespace-nowrap rounded-t px-3 py-1.5 text-sm ${isActive ? "border-b-2 border-blue-600 font-medium" : "text-slate-600 hover:bg-slate-100"}`;
  return (
    <nav aria-label="Page sections" className="mb-4 flex items-end gap-1 overflow-x-auto border-b border-slate-200">
      {tabs.map((t) => (
        <NavLink key={t.to} to={t.to} end={isEnd(t, tabs)} className={tabCls}>
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}

// C1: one row, title left, actions right. On phones the actions stack full width under the title.
export default function PageHeader({
  title,
  subtitle,
  breadcrumb,
  actions,
  tabs,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  breadcrumb?: ReactNode;
  actions?: ReactNode;
  tabs?: PageTab[];
}) {
  return (
    <>
      <header className={`${tabs ? "mb-2" : "mb-4"} flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between`}>
        <div className="min-w-0">
          {breadcrumb && <nav aria-label="Breadcrumb" className="mb-1 text-sm text-slate-500">{breadcrumb}</nav>}
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
        </div>
        {actions && (
          <div className="flex flex-col gap-2 *:w-full sm:shrink-0 sm:flex-row sm:items-center sm:*:w-auto">{actions}</div>
        )}
      </header>
      {tabs && <PageTabs tabs={tabs} />}
    </>
  );
}
