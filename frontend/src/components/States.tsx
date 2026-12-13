import { ReactNode } from "react";
import { Button, ErrorMsg } from "../ui";

// C4: skeletons while loading (never "No ..." before data), one empty pattern, errors with a retry.

export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div role="status" className="space-y-2">
      <span className="sr-only">Loading…</span>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} aria-hidden="true" className={`h-4 animate-pulse rounded bg-slate-100 ${i === lines - 1 && lines > 1 ? "w-2/3" : "w-full"}`} />
      ))}
    </div>
  );
}

export function EmptyState({ message, action }: { message: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 py-3 text-sm text-slate-500">
      <p>{message}</p>
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <div className="space-y-2">
      <ErrorMsg error={error} />
      {onRetry && (
        <Button type="button" variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
