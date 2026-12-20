import { RefObject, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Me } from "../api";
import { visibleSections } from "./navConfig";
import { Icon } from "./Rail";
import { BookmarksApi, MAX_BOOKMARKS } from "./useBookmarks";

/** Every page this person may open, by section, with a bookmark star per page. Esc closes it and
 *  returns focus to the All pages button. */
export default function AllPages({
  me,
  bookmarks,
  onClose,
  returnFocus,
}: {
  me: Me;
  bookmarks: BookmarksApi;
  onClose: () => void;
  returnFocus: RefObject<HTMLButtonElement | null>;
}) {
  const sections = visibleSections(me);
  // Collapsed on every open; a lone section starts open so the panel is not empty.
  const [open, setOpen] = useState<Record<string, boolean>>(() => (sections.length === 1 ? { [sections[0].id]: true } : {}));
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      onClose();
      returnFocus.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, returnFocus]);

  return (
    <>
    <div aria-hidden className="fixed inset-x-0 bottom-16 top-0 z-30 bg-slate-900/40 md:hidden" onClick={onClose} />
    <section
      id="all-pages"
      ref={panel}
      tabIndex={-1}
      aria-labelledby="all-pages-title"
      className="fixed inset-x-0 bottom-16 top-14 z-40 overflow-y-auto rounded-t-xl border-slate-200 bg-surface p-5 shadow-card focus:outline-none md:top-0 md:rounded-none md:bottom-0 md:left-20 md:right-auto md:w-[34rem] md:max-w-[calc(100vw-5rem)] md:border-r"
    >
      <div className="flex items-center justify-between">
        <h2 id="all-pages-title" className="text-lg font-semibold">All pages</h2>
        <button
          type="button"
          className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm text-slate-700 hover:bg-slate-100 md:hidden"
          onClick={() => {
            onClose();
            returnFocus.current?.focus();
          }}
        >
          Close
        </button>
      </div>
      <p className="text-sm text-slate-500">Star a page to bookmark it on the rail (up to {MAX_BOOKMARKS}).</p>
      <div className="mt-4 space-y-1">
        {sections.map((s) => (
          <section key={s.id} aria-labelledby={`all-pages-${s.id}`}>
            <h3 id={`all-pages-${s.id}`} className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              <button
                type="button"
                aria-expanded={!!open[s.id]}
                aria-controls={`all-pages-list-${s.id}`}
                className="flex min-h-11 w-full items-center gap-2 rounded-md px-1.5 text-left uppercase hover:bg-slate-100"
                onClick={() => setOpen((o) => ({ ...o, [s.id]: !o[s.id] }))}
              >
                <span className="flex-1">{s.label}</span>
                <span aria-hidden className="font-normal text-slate-500">{s.items.length}</span>
                <span aria-hidden className={`inline-block transition-transform ${open[s.id] ? "rotate-90" : ""}`}>▸</span>
              </button>
            </h3>
            {open[s.id] && <ul id={`all-pages-list-${s.id}`}>
              {s.items.map((it) => {
                const on = bookmarks.isBookmarked(it.id);
                return (
                  <li key={it.id} className="flex items-center gap-1">
                    <Link to={it.route} onClick={onClose} className="flex min-h-11 flex-1 items-center rounded-md px-1.5 text-sm text-slate-700 md:min-h-0 md:py-1 hover:bg-slate-100">
                      {it.label}
                    </Link>
                    <button
                      type="button"
                      aria-pressed={on}
                      aria-label={`Bookmark ${it.label}`}
                      className={`grid h-11 w-11 place-items-center rounded-md hover:bg-slate-100 md:h-auto md:w-auto md:p-1 ${on ? "text-amber-700" : "text-slate-400"}`}
                      onClick={() => bookmarks.toggle(it.id)}
                    >
                      <Icon name="star" className="h-4 w-4" filled={on} />
                    </button>
                  </li>
                );
              })}
            </ul>}
          </section>
        ))}
      </div>
    </section>
    </>
  );
}
