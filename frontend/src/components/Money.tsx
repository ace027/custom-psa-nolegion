import { money } from "../money";

/** Right-aligned tabular amount. null -> dash, zero greyed, `credit` shows a negative as 'Credit $x'. */
export default function Money({ cents, credit, className = "" }: { cents: number | null; credit?: boolean; className?: string }) {
  const text = cents === null ? "—" : credit && cents < 0 ? `Credit ${money(-cents)}` : money(cents);
  const grey = cents === 0 ? " text-slate-400" : "";
  return <span className={`block text-right tabular-nums${grey} ${className}`.trim()}>{text}</span>;
}
