import { ReactNode, useEffect, useRef } from "react";

/** Details of the row picked in a long list below it. Give it a key per row: it takes the focus, and so scrolls into view, for each. */
export default function PickedPanel({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <section ref={ref} tabIndex={-1} aria-label={label} className="scroll-mt-20 space-y-3 rounded-lg border border-slate-200 p-3 text-sm focus:outline-none">
      {children}
    </section>
  );
}
