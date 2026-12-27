import { can, useMe } from "../../auth";
import type { PageTab } from "../../components/PageHeader";

/** M4: the Reports tab row. Pass to PageHeader's `tabs` prop on each report page. */
export const reportTabs: PageTab[] = [
  { label: "SLA", to: "/reports/sla" },
  { label: "Utilisation", to: "/reports/utilisation" },
  { label: "Aging", to: "/reports/aging" },
  { label: "Profitability", to: "/reports/profitability" },
  { label: "Satisfaction", to: "/reports/satisfaction" },
  { label: "Quotes", to: "/reports/quotes" },
  { label: "Schedules", to: "/reports/schedules" },
];

/** The tabs this person may open: every report route needs report:read. */
export default function ReportsTabs(): PageTab[] {
  const { data: me } = useMe();
  return can(me, "report:read") ? reportTabs : [];
}
