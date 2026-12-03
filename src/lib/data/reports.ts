import "server-only";

import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getOrgTimezone, getStaffDirectory } from "@/lib/data/tasks";
import { dayStartISO, nextDayStartISO, todayIn } from "@/lib/format";
import { resolveReportRange, type ReportRange } from "@/lib/reports";
import { TASK_STATUSES, type TaskStatus } from "@/lib/constants";

export const REPORT_ROW_LIMIT = 5000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Task report (plan §14). Runs as the signed-in user:
 *   Management → organisation-wide, optionally one employee
 *   Employee   → ALWAYS only tasks assigned to themselves (any employee
 *                parameter is ignored; RLS would block others anyway)
 */
export async function buildTaskReport(sp: Record<string, string | undefined>) {
  const session = await getSession();
  if (!session) throw new Error("Not signed in");
  const { profile, isSuperAdmin } = session;

  const timezone = await getOrgTimezone();
  const today = todayIn(timezone);
  const range: ReportRange = resolveReportRange(sp, today);
  const employee = isSuperAdmin ? (sp.employee && UUID.test(sp.employee) ? sp.employee : null) : profile.id;

  const directory = await getStaffDirectory();
  const names = new Map(directory.map((d) => [d.id, d.full_name]));
  const counts = Object.fromEntries(TASK_STATUSES.map((s) => [s, 0])) as Record<TaskStatus, number>;

  if (range.error) {
    return { range, employee, isSuperAdmin, timezone, names, directory, tasks: [], counts, total: 0, truncated: false, generatedBy: profile.full_name };
  }

  const supabase = await createClient();
  let q = supabase
    .from("tasks")
    .select(
      "id, title, customer_name, assigned_to, status, priority, created_at, due_date, customer_message, customer_message_at, internal_notes",
      { count: "exact" },
    )
    .gte("created_at", dayStartISO(range.from, timezone))
    .lt("created_at", nextDayStartISO(range.to, timezone));
  if (employee) q = q.eq("assigned_to", employee);

  const { data, error, count } = await q.order("created_at", { ascending: true }).limit(REPORT_ROW_LIMIT);
  if (error) throw new Error(`Could not build the report: ${error.message}`);

  // Counts come from a separate count-only query per status so they stay
  // correct even if the detail list is ever truncated.
  const statusCounts = await Promise.all(
    TASK_STATUSES.map(async (s) => {
      let cq = supabase
        .from("tasks")
        .select("id", { count: "exact", head: true })
        .eq("status", s)
        .gte("created_at", dayStartISO(range.from, timezone))
        .lt("created_at", nextDayStartISO(range.to, timezone));
      if (employee) cq = cq.eq("assigned_to", employee);
      const { count: c, error: e } = await cq;
      if (e) throw new Error(`Could not count ${s} tasks: ${e.message}`);
      return [s, c ?? 0] as const;
    }),
  );
  for (const [s, c] of statusCounts) counts[s] = c;

  return {
    range,
    employee,
    isSuperAdmin,
    timezone,
    names,
    directory,
    tasks: data ?? [],
    counts,
    total: count ?? 0,
    truncated: (count ?? 0) > REPORT_ROW_LIMIT,
    generatedBy: profile.full_name,
  };
}

export type TaskReport = Awaited<ReturnType<typeof buildTaskReport>>;
