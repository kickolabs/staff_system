import Link from "next/link";
import { Gauge } from "lucide-react";
import { cn } from "@/lib/utils";
import { PERFORMANCE_META, type PerformanceResult } from "@/lib/performance";
import type { PerformanceCounts } from "@/lib/data/performance";

const ORDER: PerformanceResult[] = ["timely", "late", "pending", "overdue", "blocked"];

/**
 * Task performance boxes for the dashboard (tasks assigned this month).
 * Each box opens the performance report filtered to that result.
 */
export function PerformancePanel({
  counts,
  month,
  monthLabel,
  personal,
}: {
  counts: PerformanceCounts;
  month: string;
  monthLabel: string;
  /** Employee view ("My …" wording, adds a Completed box). */
  personal: boolean;
}) {
  const href = (extra = "") => `/reports/performance?month=${month}${extra}`;
  const boxes: { key: string; label: string; value: number; href: string; className: string }[] = [
    { key: "total", label: personal ? "My Assigned Tasks" : "Total Assigned", value: counts.total, href: href(), className: "bg-card text-heading" },
    ...(personal
      ? [{ key: "completed", label: "Completed", value: counts.completed, href: href("&status=completed"), className: "border-status-completed/30 bg-status-completed/5 text-heading" }]
      : []),
    ...ORDER.map((r) => ({ key: r, label: PERFORMANCE_META[r].label, value: counts[r], href: href(`&result=${r}`), className: PERFORMANCE_META[r].box })),
  ];

  return (
    <section aria-labelledby="perf-heading" className="rounded-2xl border bg-card p-4 shadow-soft">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 id="perf-heading" className="flex items-center gap-2 text-sm font-semibold">
          <Gauge className="size-4 text-muted-foreground" />
          {personal ? "My task performance" : "Task performance"}
          <span className="font-normal text-muted-foreground">· assigned in {monthLabel}</span>
        </h3>
        <Link href={href()} className="text-xs font-medium text-accent-foreground hover:underline">
          {personal ? "My performance history" : "Performance report"}
        </Link>
      </div>
      <div className={cn("grid grid-cols-2 gap-2.5 sm:grid-cols-3", personal ? "lg:grid-cols-7" : "lg:grid-cols-6")}>
        {boxes.map((b) => (
          <Link
            key={b.key}
            href={b.href}
            aria-label={`${b.label}: ${b.value}`}
            className={cn("rounded-xl border px-3 py-2.5 transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", b.className)}
          >
            <span className="block text-[11px] font-medium opacity-90">{b.label}</span>
            <span className="mt-0.5 block text-xl font-semibold tabular-nums">{b.value}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
