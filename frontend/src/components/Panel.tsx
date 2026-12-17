import { ReactNode, useEffect, useRef } from "react";
import { Button } from "../ui";
import usePhone from "./usePhone";

/** Inline bordered card on desktop, full-screen sheet on phones. Escape closes; focus moves to the first field. */
export default function Panel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const phone = usePhone();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("input, select, textarea")?.focus();
  }, []);
  return (
    <section
      ref={ref}
      aria-label={title}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className={phone ? "fixed inset-0 z-50 overflow-y-auto bg-surface p-4" : "rounded-lg border border-slate-200 bg-surface p-4"}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        <Button type="button" variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
      {children}
    </section>
  );
}
