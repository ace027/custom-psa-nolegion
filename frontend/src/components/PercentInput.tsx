import { useEffect, useId, useState } from "react";
import { inputCls } from "../ui";

/** "15", "15.5", "15 %" -> basis points (1500, 1550, 1500); null when not a non-negative number. */
export function parseBp(text: string): number | null {
  const t = text.trim().replace(/\s*%$/, "");
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

const show = (bp: number) => String(bp / 100);

/** Narrow right-aligned percent field for basis-point values (S2); readOnly shows "N %" as text. */
export default function PercentInput({
  label,
  value,
  onChange,
  error,
  readOnly,
  id,
}: {
  label: string;
  value: number;
  onChange: (bp: number) => void;
  error?: string;
  readOnly?: boolean;
  id?: string;
}) {
  const auto = useId();
  const inputId = id ?? auto;
  const errId = `${inputId}-err`;
  const [text, setText] = useState(show(value));
  const [bad, setBad] = useState(false);
  // Follow outside changes, but leave half-typed text ("15.") alone while it still means the same value.
  useEffect(() => {
    if (parseBp(text) !== value) {
      setText(show(value));
      setBad(false);
    }
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  if (readOnly) {
    return (
      <div>
        <span className="mb-1 block text-sm font-medium">{label}</span>
        <span className="tabular-nums">{show(value)} %</span>
      </div>
    );
  }
  const message = error ?? (bad ? "Enter a percentage like 15 or 15.5" : undefined);
  return (
    <div>
      <label htmlFor={inputId} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      <div className="relative w-28">
        <input
          id={inputId}
          type="text"
          inputMode="decimal"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const bp = parseBp(e.target.value);
            setBad(bp === null);
            if (bp !== null) onChange(bp);
          }}
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? errId : undefined}
          className={`${inputCls} pr-6 text-right tabular-nums`}
        />
        <span aria-hidden className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-sm text-slate-500">
          %
        </span>
      </div>
      {message && (
        <p id={errId} className="mt-1 text-xs text-red-700">
          {message}
        </p>
      )}
    </div>
  );
}
