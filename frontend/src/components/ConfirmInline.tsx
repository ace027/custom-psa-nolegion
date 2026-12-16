import { ReactNode, useId } from "react";
import { Button, inputCls } from "../ui";

// C5: in-page confirmation that names the item ("Void 60 min on #10012? This cannot be undone.").
// Focus starts on Cancel so a stray Enter does nothing harmful; Escape cancels.
export default function ConfirmInline({
  prompt,
  confirmLabel,
  onConfirm,
  onCancel,
  danger,
  summary,
  reason,
}: {
  prompt: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
  summary?: ReactNode;
  reason?: { label: string; value: string; onChange: (v: string) => void; required?: boolean; minLength?: number };
}) {
  const hintId = useId();
  const min = reason?.minLength ?? 1;
  const blocked = !!reason?.required && reason.value.trim().length < min;
  return (
    <div
      role="group"
      aria-label="Confirm"
      onKeyDown={(e) => e.key === "Escape" && onCancel()}
      className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm ${danger ? "border-red-300 bg-red-50" : "border-slate-200 bg-slate-50"}`}
    >
      <div className="mr-auto">
        <span>{prompt}</span>
        {summary && <div className="mt-1 text-xs text-slate-600">{summary}</div>}
      </div>
      {reason && (
        <label className="flex basis-full flex-col gap-1 text-xs font-medium">
          {reason.label}
          <input className={inputCls} value={reason.value} onChange={(e) => reason.onChange(e.target.value)} aria-required={reason.required} />
        </label>
      )}
      <Button
        type="button"
        variant={danger ? "danger" : "primary"}
        onClick={onConfirm}
        disabled={blocked}
        title={blocked ? `Enter a ${reason!.label.toLowerCase()}${min > 1 ? ` of at least ${min} characters` : ""} to enable` : undefined}
        aria-describedby={blocked ? hintId : undefined}
      >
        {confirmLabel}
      </Button>
      {blocked && (
        <span id={hintId} className="sr-only">
          Enter a {reason!.label.toLowerCase()}{min > 1 ? ` of at least ${min} characters` : ""} to enable {confirmLabel}
        </span>
      )}
      <Button type="button" variant="secondary" autoFocus onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}
