import { ReactNode } from "react";

// C1: one row, title left, actions right. On phones the actions stack full width under the title.
export default function PageHeader({
  title,
  subtitle,
  breadcrumb,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  breadcrumb?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        {breadcrumb && <nav aria-label="Breadcrumb" className="mb-1 text-sm text-slate-500">{breadcrumb}</nav>}
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && (
        <div className="flex flex-col gap-2 *:w-full sm:shrink-0 sm:flex-row sm:items-center sm:*:w-auto">{actions}</div>
      )}
    </header>
  );
}
