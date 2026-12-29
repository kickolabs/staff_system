import { getSession } from "@/lib/auth";
import { buildPerformanceReport } from "@/lib/data/performance";
import { csvResponse, toCsv } from "@/lib/csv";
import { TASK_STATUS_META } from "@/lib/constants";
import { PERFORMANCE_META, PERFORMANCE_RESULTS, formatLateness, monthLabel } from "@/lib/performance";
import { formatDateTime, formatDay } from "@/lib/format";

/**
 * Task performance CSV. Runs as the signed-in user: the view is security
 * invoker, so employees only ever export their own tasks; the employee filter
 * is honoured for Management only.
 */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return new Response("Not signed in", { status: 401 });
  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const r = await buildPerformanceReport(sp, session.isSuperAdmin, 20000);
  const f = r.filters;
  if (f.error) return new Response(f.error, { status: 400 });

  const scope = f.employee ? r.names.get(f.employee) ?? "Employee" : session.isSuperAdmin ? "All employees" : r.names.get(session.profile.id) ?? "Me";
  const rows: (string | number | null)[][] = [
    ["MG-OCC Task Performance", f.month ? monthLabel(f.month) : ""],
    ["Assigned between", `${formatDay(f.from)} to ${formatDay(f.to)}`],
    ["Employee", scope],
    ["Filters", [f.status && `Status: ${TASK_STATUS_META[f.status].label}`, f.result && `Result: ${PERFORMANCE_META[f.result].label}`].filter(Boolean).join("; ") || "None"],
    ["Generated", formatDateTime(new Date(), r.timezone)],
    [],
    ["Total Assigned", r.counts.total],
    ...PERFORMANCE_RESULTS.map((k) => [PERFORMANCE_META[k].label, r.counts[k]]),
    [],
    ["Task Title", "Customer Name", "Assigned Employee", "Task Status", "Priority", "Assigned At", "Deadline", "Completed At", "Result", "Time Late"],
    ...r.rows.map((t) => [
      t.title,
      t.customer_name,
      r.names.get(t.assigned_to) ?? "Former staff",
      TASK_STATUS_META[t.status].label,
      t.priority,
      formatDateTime(t.assigned_at, r.timezone),
      t.deadline_at ? formatDateTime(t.deadline_at, r.timezone) : "",
      t.completed_at ? formatDateTime(t.completed_at, r.timezone) : "",
      PERFORMANCE_META[t.result].label,
      formatLateness(t.minutes_late),
    ]),
  ];
  const [header, ...body] = rows;
  return csvResponse(toCsv(header as string[], body), `mg-occ-task-performance-${f.from}-to-${f.to}.csv`);
}
