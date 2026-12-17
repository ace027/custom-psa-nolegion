import { ReactNode, useId, useState } from "react";

// C3: filters in a row on desktop; on phones a "Filters (n)" toggle reveals them. Keep the search
// box outside FilterBar so it stays visible on phones.
export default function FilterBar({
  children,
  activeCount,
  onReset,
}: {
  children: ReactNode;
  activeCount: number;
  onReset: () => void;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
      <div className="flex items-center gap-3 sm:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
          className="min-h-11 rounded-lg border border-slate-300 bg-surface px-3 text-sm font-medium"
        >
          Filters{activeCount > 0 ? ` (${activeCount})` : ""}
        </button>
      </div>
      <div id={id} className={`${open ? "flex" : "hidden"} flex-col gap-2 sm:flex sm:flex-row sm:flex-wrap sm:items-end`}>
        {children}
      </div>
      {activeCount > 0 && (
        <button type="button" onClick={onReset} className="self-start text-sm text-blue-600 underline hover:text-blue-800 sm:self-end sm:pb-1.5">
          Reset filters
        </button>
      )}
    </div>
  );
}
