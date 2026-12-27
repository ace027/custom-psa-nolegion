import { useState } from "react";
import { Button, inputCls } from "../../../ui";

/** Editable list of "n days before" chips: 1 to 365 days, at most 5, longest first. */
export default function LeadDays({ label, days, onChange }: { label: string; days: number[]; onChange: (days: number[]) => void }) {
  const [adding, setAdding] = useState<string | null>(null);
  const [bad, setBad] = useState("");
  const add = () => {
    const n = Number(adding);
    if (!Number.isInteger(n) || n < 1 || n > 365) return setBad("Enter a whole number of days between 1 and 365.");
    if (days.includes(n)) return setBad(`${n} days is already in the list.`);
    if (days.length >= 5) return setBad("At most 5 reminders.");
    setBad("");
    onChange([...days, n].sort((a, b) => b - a));
    setAdding(null);
  };
  return (
    <div>
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      <ul aria-label={label} className="flex flex-wrap items-center gap-2">
        {days.map((n) => (
          <li key={n} className="flex items-center gap-1 rounded-full border border-slate-300 py-0.5 pl-3 pr-1 text-sm">
            {n} days
            <button type="button" aria-label={`Remove ${n} days`} className="grid h-7 w-7 place-items-center rounded-full hover:bg-slate-100" onClick={() => onChange(days.filter((d) => d !== n))}>×</button>
          </li>
        ))}
        <li>
          {adding === null ? (
            <button type="button" className="min-h-8 text-sm font-medium text-blue-700 hover:underline" onClick={() => setAdding("")}>+ Add</button>
          ) : (
            <span className="flex items-center gap-1">
              <input aria-label="Days before the end" className={inputCls + " w-20"} inputMode="numeric" autoFocus value={adding} onChange={(e) => setAdding(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
              <Button type="button" variant="secondary" onClick={add}>Add day</Button>
            </span>
          )}
        </li>
      </ul>
      {bad && <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{bad}</p>}
    </div>
  );
}
