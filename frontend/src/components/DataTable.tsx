import { ReactNode } from "react";
import { EmptyState } from "./States";

// C2: shared table. Own horizontal scroll, sticky first column, sentence-case headers, faint sort
// icons, right-aligned tabular numbers, one-line cells.

export type Column<T> = {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  sortable?: boolean;
  numeric?: boolean;
  className?: string;
};
export type Sort = { key: string; dir: "asc" | "desc" };

const SKELETON_ROWS = 5;

function SortIcon({ dir }: { dir?: "asc" | "desc" }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 10 14" className={`h-3 w-2.5 ${dir ? "text-slate-700" : "text-slate-300"}`} fill="currentColor">
      {dir !== "desc" && <path d="M5 1 9 6H1z" />}
      {dir !== "asc" && <path d="M5 13 1 8h8z" />}
    </svg>
  );
}

export default function DataTable<T>({
  columns,
  rows,
  sort,
  onSort,
  loading,
  empty = "No results.",
  rowKey,
  caption,
}: {
  columns: Column<T>[];
  rows: T[];
  sort?: Sort;
  /** Called with the next sort: a new column starts ascending, the same column flips. */
  onSort?: (next: Sort) => void;
  loading?: boolean;
  /** A string becomes an EmptyState line; pass an <EmptyState> to add an action. */
  empty?: ReactNode;
  rowKey: (row: T) => string | number;
  caption: string;
}) {
  if (!loading && rows.length === 0) {
    return typeof empty === "string" ? <EmptyState message={empty} /> : <>{empty}</>;
  }

  const cellCls = (c: Column<T>, i: number) =>
    [
      "px-3 py-2",
      i === 0 && "sticky left-0 z-10 bg-surface",
      c.numeric ? "text-right tabular-nums" : "text-left",
      c.className,
    ]
      .filter(Boolean)
      .join(" ");

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-surface">
      <table className="w-full text-sm" aria-busy={loading || undefined}>
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-slate-200 text-slate-500">
          <tr>
            {columns.map((c, i) => {
              const dir = sort?.key === c.key ? sort.dir : undefined;
              const canSort = c.sortable && onSort;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={canSort ? (dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none") : undefined}
                  className={`${cellCls(c, i)} whitespace-nowrap font-semibold normal-case tracking-normal`}
                >
                  {canSort ? (
                    <button
                      type="button"
                      onClick={() => onSort({ key: c.key, dir: dir === "asc" ? "desc" : "asc" })}
                      className={`inline-flex items-center gap-1 hover:text-slate-900 ${c.numeric ? "flex-row-reverse" : ""}`}
                    >
                      {c.header}
                      <SortIcon dir={dir} />
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {loading
            ? Array.from({ length: SKELETON_ROWS }, (_, r) => (
                <tr key={`skeleton-${r}`} aria-hidden="true">
                  {columns.map((c, i) => (
                    <td key={c.key} className={cellCls(c, i)}>
                      <div className="h-4 animate-pulse rounded bg-slate-100" />
                    </td>
                  ))}
                </tr>
              ))
            : rows.map((row) => (
                <tr key={rowKey(row)}>
                  {columns.map((c, i) => {
                    const content = c.cell(row);
                    // shortcut: hover title only for plain text cells; rich cells set their own title.
                    const title = typeof content === "string" || typeof content === "number" ? String(content) : undefined;
                    return (
                      <td key={c.key} title={title} className={`${cellCls(c, i)} max-w-xs truncate whitespace-nowrap`}>
                        {content}
                      </td>
                    );
                  })}
                </tr>
              ))}
        </tbody>
      </table>
      {loading && <span role="status" className="sr-only">Loading…</span>}
    </div>
  );
}
