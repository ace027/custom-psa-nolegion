import { ReactNode, Ref, useEffect, useRef, useState } from "react";
import { Outlet } from "react-router-dom";
import { PageTab } from "../../components/PageHeader";
import { fmtDate } from "../../format";

// S1: each Sales page renders its own PageHeader (page name as title, primary action) with these tabs.
export const SALES_TABS: PageTab[] = [
  { label: "Pipeline", to: "/crm/pipeline" },
  { label: "Leads", to: "/crm/leads" },
  { label: "Forecast", to: "/crm/forecast" },
  { label: "Renewals", to: "/crm/renewals" },
];

/** C9 date for a YYYY-MM-DD value; noon avoids a time-zone shift to the day before. */
export const fmtDay = (iso: string) => fmtDate(`${iso}T12:00:00`);

export type MenuItem = { label: string; onSelect: () => void };

/**
 * A small action menu. The list is fixed-positioned from the button, so a table's scroll box
 * or a truncating cell cannot clip it. Closes on Escape, on outside focus and on scroll.
 */
export function DropMenu({ children, srLabel, ariaLabel, items, disabled, buttonRef }: {
  children: ReactNode;
  srLabel?: string;
  ariaLabel?: string;
  items: MenuItem[];
  disabled?: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
}) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const own = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    window.addEventListener("scroll", close, true);
    return () => window.removeEventListener("scroll", close, true);
  }, [pos]);
  const open = () => {
    const r = own.current?.getBoundingClientRect();
    setPos(r ? { top: r.bottom + 4, right: window.innerWidth - r.right } : { top: 0, right: 0 });
  };
  const setRef = (el: HTMLButtonElement | null) => {
    own.current = el;
    if (typeof buttonRef === "function") buttonRef(el);
    else if (buttonRef) (buttonRef as { current: HTMLButtonElement | null }).current = el;
  };
  return (
    <div
      className="relative inline-block"
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPos(null); }}
      onKeyDown={(e) => { if (e.key === "Escape" && pos) { e.stopPropagation(); setPos(null); own.current?.focus(); } }}
    >
      <button
        type="button"
        ref={setRef}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={!!pos}
        disabled={disabled}
        onClick={() => (pos ? setPos(null) : open())}
        className="min-h-11 rounded-lg border border-slate-300 bg-surface px-3 py-1.5 text-sm font-medium hover:bg-slate-100 disabled:opacity-50 sm:min-h-0"
      >
        {children}
        {srLabel && <span className="sr-only"> {srLabel}</span>}
      </button>
      {pos && (
        <ul role="menu" style={{ position: "fixed", top: pos.top, right: pos.right }} className="z-50 min-w-40 rounded-lg border border-slate-200 bg-surface py-1 shadow-lg">
          {items.length === 0 && <li className="px-3 py-1.5 text-sm text-slate-500">Nothing to do</li>}
          {items.map((it) => (
            <li key={it.label} role="none">
              <button
                type="button"
                role="menuitem"
                className="block min-h-11 w-full px-3 py-1.5 text-left text-sm hover:bg-slate-100 sm:min-h-0"
                onClick={() => { setPos(null); own.current?.focus(); it.onSelect(); }}
              >
                {it.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Layout route only: every page carries its own header and the shared tabs.
export default function Sales() {
  return <Outlet />;
}
