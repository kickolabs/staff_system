import Link from "next/link";
import { TASK_STATUSES, TASK_STATUS_META } from "@/lib/constants";
import { formatDate, formatDateTime, formatDay } from "@/lib/format";
import { periodLabel } from "@/lib/reports";
import type { TaskReport } from "@/lib/data/reports";
import { cn } from "@/lib/utils";

/**
 * The report itself – used on screen, in print preview and when printing.
 * White background, neutral grey text (plan §14). Count-based only: no
 * ratios or percentages.
 */
export function ReportDocument({ report, linkCounts = false }: { report: TaskReport; linkCounts?: boolean }) {
  const { range, employee, names, tasks, counts, total, timezone, truncated, generatedBy } = report;
  const scope = employee ? names.get(employee) ?? "Employee" : "All employees (organisation-wide)";
  const countHref = (status?: string) => {
    const sp = new URLSearchParams({ from: range.from, to: range.to });
    if (status) sp.set("status", status);
    if (employee) sp.set("employee", employee);
    return `/tasks?${sp}`;
  };

  return (
    <article className="report-document space-y-6 rounded-2xl border bg-white p-6 text-[#545b66] shadow-soft print:rounded-none print:border-0 print:p-0 print:shadow-none sm:p-8">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
        <div>
          <p className="text-xs tracking-wide text-[#7d8591] uppercase">Maverick Ghouse – Operations Control Centre</p>
          <h2 className="mt-1 text-xl font-semibold text-[#3b414a]">Task Report – {periodLabel(range.period)}</h2>
          <p className="mt-1 text-sm">
            {range.from === range.to ? formatDay(range.from) : `${formatDay(range.from)} to ${formatDay(range.to)}`} · {scope}
          </p>
        </div>
        <div className="text-right text-xs text-[#7d8591]">
          <p>Generated {formatDateTime(new Date(), timezone)}</p>
          <p>by {generatedBy}</p>
          <p>Timezone: {timezone}</p>
        </div>
      </header>

      <section aria-label="Task counts">
        <h3 className="mb-2 text-sm font-semibold text-[#3b414a]">Task counts</h3>
        <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[560px] border-collapse text-sm print:min-w-0">
          <thead>
            <tr>
              {["Total Tasks", ...TASK_STATUSES.map((s) => TASK_STATUS_META[s].label)].map((h) => (
                <th key={h} className="border border-[#e7e8ec] bg-[#f7f7f9] px-3 py-2 text-left text-xs font-medium text-[#545b66]">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              {[{ key: "", value: total }, ...TASK_STATUSES.map((s) => ({ key: s, value: counts[s] }))].map(({ key, value }) => (
                <td key={key || "total"} className="border border-[#e7e8ec] px-3 py-2 text-lg font-semibold text-[#3b414a] tabular-nums" data-count={key || "total"}>
                  {linkCounts ? (
                    <Link href={countHref(key || undefined)} className="hover:underline print:no-underline">{value}</Link>
                  ) : (
                    value
                  )}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
        </div>
        <p className="mt-1.5 text-[11px] text-[#7d8591]">Tasks created in the period; each counted under its status at the time this report was generated.</p>
      </section>

      <section aria-label="Task details">
        <h3 className="mb-2 text-sm font-semibold text-[#3b414a]">Task details ({total})</h3>
        {truncated && (
          <p className="mb-2 text-xs text-[#b7791f]">Showing the first {tasks.length} tasks. Narrow the period or download the CSV for the complete list.</p>
        )}
        {tasks.length === 0 ? (
          <p className="rounded-lg border border-[#e7e8ec] px-4 py-6 text-center text-sm text-[#7d8591]">No tasks were created in this period.</p>
        ) : (
          <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-[900px] border-collapse text-xs print:min-w-0">
            <thead>
              <tr>
                {["#", "Task Title", "Customer Name", "Assigned Employee", "Task Status", "Created Date", "Due Date", "Customer Message", "Internal Notes"].map((h) => (
                  <th key={h} className="border border-[#e7e8ec] bg-[#f7f7f9] px-2 py-1.5 text-left font-medium text-[#545b66]">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tasks.map((t, i) => (
                <tr key={t.id} className="align-top break-inside-avoid">
                  <td className="border border-[#e7e8ec] px-2 py-1.5 tabular-nums">{i + 1}</td>
                  <td className="border border-[#e7e8ec] px-2 py-1.5 font-medium text-[#3b414a]">
                    <Link href={`/tasks/${t.id}`} className="hover:underline print:no-underline">{t.title}</Link>
                  </td>
                  <td className="border border-[#e7e8ec] px-2 py-1.5">{t.customer_name ?? "—"}</td>
                  <td className="border border-[#e7e8ec] px-2 py-1.5">{names.get(t.assigned_to) ?? "Former staff"}</td>
                  <td className="border border-[#e7e8ec] px-2 py-1.5 whitespace-nowrap">
                    <span className={cn("mr-1 inline-block size-1.5 rounded-full align-middle", TASK_STATUS_META[t.status].dot)} />
                    {TASK_STATUS_META[t.status].label}
                  </td>
                  <td className="border border-[#e7e8ec] px-2 py-1.5 whitespace-nowrap tabular-nums">{formatDate(t.created_at, timezone)}</td>
                  <td className="border border-[#e7e8ec] px-2 py-1.5 whitespace-nowrap tabular-nums">{t.due_date ? formatDay(t.due_date) : "—"}</td>
                  <td className="min-w-48 border border-[#e7e8ec] px-2 py-1.5 break-words whitespace-pre-wrap">{t.customer_message ?? "—"}</td>
                  <td className="min-w-40 border border-[#e7e8ec] px-2 py-1.5 break-words whitespace-pre-wrap">{t.internal_notes ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </section>
      <footer className="border-t pt-3 text-[10px] text-[#7d8591]">
        MG-OCC · Confidential – for internal use by Maverick Ghouse staff only.
      </footer>
    </article>
  );
}
