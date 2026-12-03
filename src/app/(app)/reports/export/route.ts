import { getSession } from "@/lib/auth";
import { buildTaskReport } from "@/lib/data/reports";
import { csvResponse, toCsv } from "@/lib/csv";
import { TASK_STATUSES, TASK_STATUS_META } from "@/lib/constants";
import { formatDate, formatDateTime, formatDay } from "@/lib/format";
import { periodLabel } from "@/lib/reports";

/**
 * Report CSV: a summary block (counts) followed by the detailed task list.
 * Runs as the signed-in user – employees can only export their own tasks.
 */
export async function GET(request: Request) {
  if (!(await getSession())) return new Response("Not signed in", { status: 401 });
  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const r = await buildTaskReport(sp);
  if (r.range.error) return new Response(r.range.error, { status: 400 });

  const scope = r.employee ? r.names.get(r.employee) ?? "Employee" : "All employees";
  const rows: (string | number | null)[][] = [
    ["MG-OCC Task Report", periodLabel(r.range.period)],
    ["Period", `${formatDay(r.range.from)} to ${formatDay(r.range.to)}`],
    ["Employee", scope],
    ["Generated", `${formatDateTime(new Date(), r.timezone)} by ${r.generatedBy}`],
    [],
    ["Total Tasks", r.total],
    ...TASK_STATUSES.map((s) => [`${TASK_STATUS_META[s].label} Tasks`, r.counts[s]]),
    [],
    ["Task Title", "Customer Name", "Assigned Employee", "Task Status", "Priority", "Created Date", "Due Date", "Customer Message", "Internal Notes"],
    ...r.tasks.map((t) => [
      t.title,
      t.customer_name,
      r.names.get(t.assigned_to) ?? "Former staff",
      TASK_STATUS_META[t.status].label,
      t.priority,
      formatDate(t.created_at, r.timezone),
      t.due_date ? formatDay(t.due_date) : "",
      t.customer_message,
      t.internal_notes,
    ]),
  ];
  const [header, ...body] = rows;
  const file = `mg-occ-task-report-${r.range.from}-to-${r.range.to}${r.employee ? `-${scope.replace(/\s+/g, "-").toLowerCase()}` : ""}.csv`;
  return csvResponse(toCsv(header as string[], body), file);
}
