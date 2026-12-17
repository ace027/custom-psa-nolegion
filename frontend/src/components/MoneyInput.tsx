import { useId } from "react";
import { inputCls } from "../ui";

/** Narrow right-aligned dollar amount field; the error sits under it and is linked by aria-describedby. */
export default function MoneyInput({
  label,
  value,
  onChange,
  error,
  id,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  id?: string;
}) {
  const auto = useId();
  const inputId = id ?? auto;
  const errId = `${inputId}-err`;
  return (
    <div>
      <label htmlFor={inputId} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      <div className="relative w-32">
        <span aria-hidden className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-sm text-slate-500">
          $
        </span>
        <input
          id={inputId}
          type="text"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errId : undefined}
          className={`${inputCls} pl-6 text-right tabular-nums`}
        />
      </div>
      {error && (
        <p id={errId} className="mt-1 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
