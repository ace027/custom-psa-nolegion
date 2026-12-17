import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import usePhone from "../components/usePhone";
import { useMe } from "../auth";
import { inputCls } from "../ui";
import { settingsPages, visibleItems } from "./navConfig";

/** /admin/*: one side list of the Admin pages this person may open, Settings' sub-pages indented
 *  under Settings. One select on phones. */
export default function AdminLayout() {
  const { data: me } = useMe();
  const phone = usePhone();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const entries = visibleItems(me)
    .filter((i) => i.section === "admin")
    .flatMap((i) => [
      { key: i.id, label: i.label, to: i.route, end: i.id === "settings", sub: false },
      ...(i.id === "settings" ? settingsPages(me).map((p) => ({ key: `settings-${p.id}`, label: `${i.label} › ${p.label}`, to: `/admin/settings/${p.path}`, end: false, sub: true })) : []),
    ]);
  // The longest entry whose path is the page or a parent of it.
  const current = entries.filter((e) => pathname === e.to || pathname.startsWith(`${e.to}/`)).sort((a, b) => b.to.length - a.to.length)[0];
  const link = ({ isActive }: { isActive: boolean }) =>
    `block rounded-lg px-3 py-1.5 text-sm ${isActive ? "bg-blue-50 font-semibold text-blue-700" : "text-slate-600 hover:bg-slate-100"}`;
  return (
    <div className="space-y-4 md:flex md:gap-6 md:space-y-0">
      {entries.length > 0 &&
        (phone ? (
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Admin</span>
            <select className={inputCls} value={current?.to ?? ""} onChange={(e) => nav(e.target.value)}>
              {!current && <option value="">Choose a page…</option>}
              {entries.map((e) => (
                <option key={e.key} value={e.to}>{e.label}</option>
              ))}
            </select>
          </label>
        ) : (
          <nav aria-label="Admin" className="md:w-52 md:shrink-0">
            <ul className="flex flex-col gap-1">
              {entries.map((e) => (
                <li key={e.key} className={e.sub ? "ml-4" : undefined}>
                  <NavLink to={e.to} end={e.end} className={link}>{e.sub ? e.label.replace(/^.* › /, "") : e.label}</NavLink>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      <div className="min-w-0 flex-1">
        <Outlet />
      </div>
    </div>
  );
}
