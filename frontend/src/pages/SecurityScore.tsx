import { SECURITY_CHECK_LABEL, SecurityCheck, SecurityOverview } from "../api";
import { Card } from "../ui";

/** The score with the share that was measured beside it, and how it is worked out. */
export default function SecurityScore({ overview: d }: { overview: SecurityOverview }) {
  const { score, coverage } = d.totals;
  const weights = Object.entries(d.score_weights) as [SecurityCheck, number][];
  return (
    <Card title="Score">
      <p>
        <span className={`text-2xl font-bold ${score === null ? "text-slate-500" : ""}`}>{score ?? "—"}</span>
        <span className="text-sm text-slate-500">
          {score !== null && " out of 100"}
          {coverage === null ? " Not measured" : ` ${score === null ? "No score yet: only" : "with"} ${coverage}% of the checks measured`}
          {score === null && coverage !== null && `. It needs ${d.score_min_coverage}%.`}
        </span>
      </p>
      <details className="mt-2 text-sm text-slate-600">
        <summary className="cursor-pointer">How the score works</summary>
        <p className="mt-2">
          It is the share of measured checks that pass, counted by weight and rounded down. What was not measured lowers the measured share, not the score. An accepted risk still counts as a problem here. Computers and servers without our agent count as not measured. Devices without our agent whose type is network gear or not known are left out.
        </p>
        <ul className="mt-2 list-disc pl-5">
          {weights.map(([k, w]) => <li key={k}>{SECURITY_CHECK_LABEL[k]}: weight {w}</li>)}
        </ul>
        <p className="mt-2">Alerts, check-ins, warranties and programs with a known weakness are not scored. This is our own score, not an outside assessment.</p>
      </details>
    </Card>
  );
}
