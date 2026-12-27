import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ReactNode, useEffect, useRef, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { PortalMe, api } from "../api";
import usePhone from "../components/usePhone";
import { ThemeChoice, useTheme } from "../theme";
import { inputCls } from "../ui";

const NEXT: Record<ThemeChoice, ThemeChoice> = { system: "light", light: "dark", dark: "system" };
const TAP = "min-h-11 min-w-11 sm:min-h-0 sm:min-w-0";

function ThemeButton({ menuitem = false }: { menuitem?: boolean }) {
  const { choice, set } = useTheme();
  const icon = choice === "dark" ? "☾" : "☀";
  if (menuitem)
    return (
      <button type="button" role="menuitem" title="Theme" aria-label="Theme" className="block min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-slate-100" onClick={() => set(NEXT[choice])}>
        <span aria-hidden>{icon}</span> Theme
      </button>
    );
  return (
    <button type="button" title="Theme" aria-label="Theme" className={`${TAP} rounded-lg border border-slate-300 px-2.5 py-1 text-slate-600 hover:bg-slate-100`} onClick={() => set(NEXT[choice])}>
      <span aria-hidden>{icon}</span>
    </button>
  );
}

function MoreMenu({ phone, onSignOut }: { phone: boolean; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label="More" aria-haspopup="menu" aria-expanded={open} className={`${TAP} rounded-lg border border-slate-300 px-2.5 py-1 text-slate-600 hover:bg-slate-100`} onClick={() => setOpen(!open)}>
        <span aria-hidden>⋯</span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-lg border border-slate-200 bg-surface py-1 shadow-lg">
          {phone && <ThemeButton menuitem />}
          <button type="button" role="menuitem" className="block min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-slate-100 sm:min-h-0" onClick={onSignOut}>Sign out</button>
        </div>
      )}
    </div>
  );
}

function Sections({ me, phone }: { me: PortalMe; phone: boolean }) {
  const nav = useNavigate();
  const { pathname } = useLocation();
  const sections = [
    { label: "Tickets", to: "/portal/tickets" },
    { label: "Appointments", to: "/portal/appointments" },
    ...(me.can_see_billing ? [{ label: "Invoices", to: "/portal/invoices" }] : []),
    ...(me.can_sign_quotes ? [{ label: "Proposals", to: "/portal/quotes" }] : []),
    ...(me.can_see_devices ? [{ label: "Devices", to: "/portal/devices" }] : []),
    ...(me.can_see_security ? [{ label: "Security", to: "/portal/security" }] : []),
    { label: "My details", to: "/portal/me" },
  ];
  if (phone)
    return (
      <label className="mb-4 block text-sm">
        <span className="sr-only">Section</span>
        <select className={`${inputCls} min-h-11`} aria-label="Section" value={sections.find((s) => pathname.startsWith(s.to))?.to ?? ""} onChange={(e) => nav(e.target.value)}>
          {sections.map((s) => <option key={s.to} value={s.to}>{s.label}</option>)}
        </select>
      </label>
    );
  const tab = ({ isActive }: { isActive: boolean }) => `rounded-lg px-3.5 py-1.5 text-sm ${isActive ? "bg-blue-50 font-semibold text-blue-700" : "text-slate-500 hover:bg-slate-100"}`;
  return (
    <nav aria-label="Portal sections" className="mb-5 flex flex-wrap gap-1">
      {sections.map((s) => <NavLink key={s.to} to={s.to} className={tab}>{s.label}</NavLink>)}
    </nav>
  );
}

export default function PortalShell({ me, children }: { me: PortalMe; children: ReactNode }) {
  const qc = useQueryClient();
  const phone = usePhone();
  const logout = useMutation({
    mutationFn: () => api("/portal/logout", { method: "POST" }),
    onSuccess: () => { qc.clear(); qc.setQueryData(["portal", "me"], null); },
  });
  const name = me.company_name ? `${me.company_name} client portal` : "Client portal";
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-surface">
        <div className="mx-auto flex max-w-4xl items-center gap-2 px-4 py-2">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 font-bold text-slate-900">
            <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-blue-600 text-sm text-on-accent">{name[0]?.toUpperCase()}</span>
            <span className="truncate">{name}</span>
          </div>
          <span className="max-w-[35%] truncate text-sm text-slate-500">{me.contact_name}</span>
          {!phone && <ThemeButton />}
          <MoreMenu phone={phone} onSignOut={() => logout.mutate()} />
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 p-4 sm:py-6">
        <Sections me={me} phone={phone} />
        {children}
      </main>
      {(me.support_email || me.support_phone) && (
        <footer className="border-t border-slate-200 py-4 text-center text-sm text-slate-500">
          Need help?{" "}
          {me.support_email && <a className="text-blue-700 hover:underline" href={`mailto:${me.support_email}`}>{me.support_email}</a>}
          {me.support_email && me.support_phone && " · "}
          {me.support_phone && <a className="text-blue-700 hover:underline" href={`tel:${me.support_phone}`}>{me.support_phone}</a>}
        </footer>
      )}
    </div>
  );
}
