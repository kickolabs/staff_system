import { cn } from "@/lib/utils";
import { PERFORMANCE_META, formatLateness, isPerformanceResult } from "@/lib/performance";

export function PerformanceBadge({ result, minutesLate, className }: { result: string | null; minutesLate?: number | null; className?: string }) {
  if (!isPerformanceResult(result)) return null;
  const m = PERFORMANCE_META[result];
  const late = (result === "late" || result === "overdue") && minutesLate ? ` · ${formatLateness(minutesLate)}` : "";
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap", m.badge, className)}>
      <span className={cn("size-1.5 rounded-full", m.dot)} aria-hidden />
      {m.label}
      {late}
    </span>
  );
}
