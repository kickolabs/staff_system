import Link from "next/link";
import { AlertCircle, Download, SlidersHorizontal } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { PERFORMANCE_LIST_LIMIT, buildPerformanceReport, performanceQuery } from "@/lib/data/performance";
import { PrintButton } from "@/components/reports/report-controls";
import { ReportTabs } from "@/components/reports/report-tabs";
import { PerformanceBadge } from "@/components/shared/performance-badge";
import { TaskStatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/shared/form-fields";
import { TASK_STATUSES, TASK_STATUS_META } from "@/lib/constants";
import { PERFORMANCE_META, PERFORMANCE_RESULTS } from "@/lib/performance";
import { formatDateTime, formatDay } from "@/lib/format";
import { monthLabel } from "@/lib/performance";
import { cn } from "@/lib/utils";

export const metadata = { title: "Task performance" };

export default async function PerformanceReportPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { isSuperAdmin } = await requireSession();
  const r = await buildPerformanceReport(await searchParams, isSuperAdmin);
  const { filters: f, counts, timezone, names } = r;
  const qs = performanceQuery(f);
  const employees = isSuperAdmin ? r.directory.filter((d) => d.role === "employee") : [];
  const period = f.month ? monthLabel(f.month) : `${formatDay(f.from)} – ${formatDay(f.to)}`;
  const boxes = [
    { key: "all", label: "Total Assigned", value: counts.total, className: "bg-card text-heading", href: `/reports/performance?${performanceQuery(f, { result: null, status: null })}` },
    ...PERFORMANCE_RESULTS.map((k) => ({
      key: k,
      label: PERFORMANCE_META[k].label,
      value: counts[k],
      className: PERFORMANCE_META[k].box,
      href: `/reports/performance?${performanceQuery(f, { result: k, status: null })}`,
    })),
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <ReportTabs active="performance" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Task performance</h2>
          <p className="text-sm text-muted-foreground">
            {isSuperAdmin ? "Timely and late completion for every employee." : "Your task completion history."} Tasks assigned in {period}.
          </p>
        </div>
        {!f.error && (
          <div className="no-print flex flex-wrap gap-2">
            <Button variant="outline" render={<a href={`/reports/performance/export?${qs}`} />} nativeButton={false}>
              <Download /> Download CSV
            </Button>
            <PrintButton />
          </div>
        )}
      </div>

      <form method="get" action="/reports/performance" className="no-print rounded-2xl border bg-card p-4 shadow-soft" role="search">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <label className="text-xs font-medium text-heading">
            Month
            <Input type="month" name="month" defaultValue={f.month ?? ""} className="mt-1 h-9" />
          </label>
          <label className="text-xs font-medium text-heading">
            Or from
            <Input type="date" name="from" defaultValue={f.month ? "" : f.from} className="mt-1 h-9" />
          </label>
          <label className="text-xs font-medium text-heading">
            To
            <Input type="date" name="to" defaultValue={f.month ? "" : f.to} className="mt-1 h-9" />
          </label>
          {isSuperAdmin && (
            <label className="text-xs font-medium text-heading">
              Employee
              <NativeSelect name="employee" defaultValue={f.employee ?? ""} className="mt-1">
                <option value="">All employees</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.full_name}
                  </option>
                ))}
              </NativeSelect>
            </label>
          )}
          <label className="text-xs font-medium text-heading">
            Task status
            <NativeSelect name="status" defaultValue={f.status ?? ""} className="mt-1">
              <option value="">Any status</option>
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {TASK_STATUS_META[s].label}
                </option>
              ))}
            </NativeSelect>
          </label>
          <label className="text-xs font-medium text-heading">
            Result
            <NativeSelect name="result" defaultValue={f.result ?? ""} className="mt-1">
              <option value="">Any result</option>
              {PERFORMANCE_RESULTS.map((k) => (
                <option key={k} value={k}>
                  {PERFORMANCE_META[k].label}
                </option>
              ))}
            </NativeSelect>
          </label>
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">A date range overrides the month. Leave both dates empty to use the month.</p>
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="ghost" size="sm" render={<Link href="/reports/performance" />} nativeButton={false}>
            Reset
          </Button>
          <Button type="submit" size="sm" variant="outline">
            <SlidersHorizontal /> Apply
          </Button>
        </div>
      </form>

      {f.error ? (
        <p role="alert" className="flex items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          <AlertCircle className="size-4" /> {f.error}
        </p>
      ) : (
        <>
          <section aria-label="Performance summary" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {boxes.map((b) => (
              <Link
                key={b.key}
                href={b.href}
                aria-label={`${b.label}: ${b.value}`}
                className={cn("rounded-xl border px-3 py-2.5 shadow-soft hover:shadow-md", b.className, (f.result ?? "all") === b.key && "ring-2 ring-ring")}
              >
                <span className="block text-[11px] font-medium">{b.label}</span>
                <span className="mt-0.5 block text-xl font-semibold tabular-nums">{b.value}</span>
              </Link>
            ))}
          </section>

          <div className="overflow-x-auto rounded-2xl border bg-card shadow-soft">
            <table className="w-full text-sm">
              <caption className="sr-only">Task completion timeline</caption>
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Task</th>
                  {isSuperAdmin && <th className="px-4 py-2.5 font-medium">Employee</th>}
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Assigned</th>
                  <th className="px-4 py-2.5 font-medium">Deadline</th>
                  <th className="px-4 py-2.5 font-medium">Completed</th>
                  <th className="px-4 py-2.5 font-medium">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {r.rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-sm text-muted-foreground">
                      No tasks match these filters.
                    </td>
                  </tr>
                ) : (
                  r.rows.map((t) => (
                    <tr key={t.id} className="align-top">
                      <td className="max-w-72 px-4 py-2.5">
                        <Link href={`/tasks/${t.id}`} className="font-medium text-heading hover:underline">
                          {t.title}
                        </Link>
                        {t.customer_name && <span className="block text-xs text-muted-foreground">{t.customer_name}</span>}
                      </td>
                      {isSuperAdmin && <td className="px-4 py-2.5 text-xs">{names.get(t.assigned_to) ?? "Former staff"}</td>}
                      <td className="px-4 py-2.5">
                        <TaskStatusBadge status={t.status} />
                      </td>
                      <td className="px-4 py-2.5 text-xs tabular-nums">{formatDateTime(t.assigned_at, timezone)}</td>
                      <td className="px-4 py-2.5 text-xs tabular-nums">{t.deadline_at ? formatDateTime(t.deadline_at, timezone) : "—"}</td>
                      <td className="px-4 py-2.5 text-xs tabular-nums">{t.completed_at ? formatDateTime(t.completed_at, timezone) : "—"}</td>
                      <td className="px-4 py-2.5">
                        <PerformanceBadge result={t.result} minutesLate={t.minutes_late} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {r.truncated && (
            <p className="text-xs text-muted-foreground">Showing the latest {PERFORMANCE_LIST_LIMIT} tasks. Narrow the period to see the rest; the CSV includes all of them.</p>
          )}
        </>
      )}
    </div>
  );
}
