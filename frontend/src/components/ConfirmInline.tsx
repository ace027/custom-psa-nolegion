import { ReactNode } from "react";
import { Button } from "../ui";

// C5: in-page confirmation that names the item ("Void 60 min on #10012? This cannot be undone.").
// Focus starts on Cancel so a stray Enter does nothing harmful; Escape cancels.
export default function ConfirmInline({
  prompt,
  confirmLabel,
  onConfirm,
  onCancel,
  danger,
}: {
  prompt: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label="Confirm"
      onKeyDown={(e) => e.key === "Escape" && onCancel()}
      className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm ${danger ? "border-red-300 bg-red-50" : "border-slate-200 bg-slate-50"}`}
    >
      <span className="mr-auto">{prompt}</span>
      <Button type="button" variant={danger ? "danger" : "primary"} onClick={onConfirm}>
        {confirmLabel}
      </Button>
      <Button type="button" variant="secondary" autoFocus onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}
