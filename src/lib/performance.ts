/**
 * Task performance results (plan "Additional features" §6.2/6.3). Derived in
 * the database (view task_performance) from timestamps, not from status alone.
 * Colours per the requirement: green timely · red late · orange overdue ·
 * yellow pending · grey blocked.
 */
export const PERFORMANCE_RESULTS = ["timely", "late", "pending", "overdue", "blocked"] as const;
export type PerformanceResult = (typeof PERFORMANCE_RESULTS)[number];

export const PERFORMANCE_META: Record<PerformanceResult, { label: string; box: string; badge: string; dot: string }> = {
  timely: {
    label: "Timely Completed",
    box: "border-status-completed/30 bg-status-completed/10 text-status-completed",
    badge: "bg-status-completed/10 text-status-completed border-status-completed/25",
    dot: "bg-status-completed",
  },
  late: {
    label: "Late Completed",
    box: "border-status-blocked/30 bg-status-blocked/10 text-status-blocked",
    badge: "bg-status-blocked/10 text-status-blocked border-status-blocked/25",
    dot: "bg-status-blocked",
  },
  overdue: {
    label: "Overdue",
    box: "border-orange-500/30 bg-orange-500/10 text-orange-600",
    badge: "bg-orange-500/10 text-orange-600 border-orange-500/25",
    dot: "bg-orange-500",
  },
  pending: {
    label: "Pending",
    box: "border-yellow-500/40 bg-yellow-400/15 text-yellow-700",
    badge: "bg-yellow-400/15 text-yellow-700 border-yellow-500/30",
    dot: "bg-yellow-500",
  },
  blocked: {
    label: "Blocked",
    box: "border-border bg-muted text-muted-foreground",
    badge: "bg-muted text-muted-foreground border-border",
    dot: "bg-muted-foreground",
  },
};

export function isPerformanceResult(v: unknown): v is PerformanceResult {
  return typeof v === "string" && (PERFORMANCE_RESULTS as readonly string[]).includes(v);
}

/** "2 d 3 h" / "45 min" for minutes late. */
export function formatLateness(minutes: number): string {
  if (minutes <= 0) return "";
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  if (d) return `${d} d${h ? ` ${h} h` : ""}`;
  if (h) return `${h} h${m ? ` ${m} min` : ""}`;
  return `${m} min`;
}

/** "2026-12" → "December 2026". */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
}
