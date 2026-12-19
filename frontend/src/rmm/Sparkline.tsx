const W = 160;
const H = 32;

/** Avg values as a polyline scaled to the box; no chart dependency. */
export default function Sparkline({ points, label = "Trend over the last 24 hours" }: { points: { t: string; avg: number }[]; label?: string }) {
  const vals = points.map((p) => p.avg);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = hi - lo || 1;
  const step = points.length > 1 ? W / (points.length - 1) : 0;
  const pts = points.map((p, i) => `${(i * step).toFixed(1)},${(H - 2 - ((p.avg - lo) / span) * (H - 4)).toFixed(1)}`).join(" ");
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} className="h-8 w-40 max-w-full text-blue-600">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}
