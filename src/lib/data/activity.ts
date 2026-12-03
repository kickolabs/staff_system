import "server-only";

import { createClient } from "@/lib/supabase/server";
import { dayStartISO, nextDayStartISO } from "@/lib/format";

/**
 * Employee Activity Monitor (plan §15A) – Management only (RLS).
 * Tracks legitimate business activity recorded in MG-OCC only.
 */
export async function getActivityMonitor(date: string, timezone: string, employeeId: string | null) {
  const supabase = await createClient();
  const from = dayStartISO(date, timezone);
  const to = nextDayStartISO(date, timezone);

  let empQ = supabase.from("profiles").select("id, full_name, designation, last_active_at, avatar_path").eq("role", "employee").eq("status", "active").order("full_name");
  if (employeeId) empQ = empQ.eq("id", employeeId);
  const { data: employees, error } = await empQ;
  if (error) throw new Error(`Could not load employees: ${error.message}`);
  const ids = (employees ?? []).map((e) => e.id);
  if (!ids.length) return { employees: [], timeline: [] };

  const [attendance, taskLogs, counts, finance, pendingFinance, exceptions, events] = await Promise.all([
    supabase.from("attendance").select("employee_id, id, check_in_at, lunch_out_at, lunch_in_at, check_out_at, status").eq("work_date", date).in("employee_id", ids),
    supabase.from("task_activity_logs").select("actor_id, action").in("action", ["created", "completed"]).in("actor_id", ids).gte("created_at", from).lt("created_at", to),
    supabase.rpc("task_status_counts"),
    supabase.from("financial_records").select("employee_id, amount").in("employee_id", ids).gte("created_at", from).lt("created_at", to),
    supabase.from("financial_records").select("employee_id").in("employee_id", ids).in("status", ["pending", "submitted"]),
    supabase.from("attendance_exceptions").select("employee_id, work_date, exception_type").in("employee_id", ids),
    supabase
      .from("notification_events")
      .select("id, event_type, category, title, body, link, actor_id, subject_profile_id, created_at")
      .or(`actor_id.in.(${ids.join(",")}),subject_profile_id.in.(${ids.join(",")})`)
      .gte("created_at", from)
      .lt("created_at", to)
      .order("created_at", { ascending: true })
      .limit(500),
  ]);
  for (const r of [attendance, taskLogs, counts, finance, pendingFinance, exceptions, events]) {
    if (r.error) throw new Error(`Could not load activity: ${r.error.message}`);
  }

  const summaries = (employees ?? []).map((e) => {
    const c = (counts.data ?? []).filter((r) => r.assigned_to === e.id);
    const count = (s: string) => c.filter((r) => r.status === s).reduce((n, r) => n + Number(r.total), 0);
    const fin = (finance.data ?? []).filter((f) => f.employee_id === e.id);
    return {
      ...e,
      attendance: (attendance.data ?? []).find((a) => a.employee_id === e.id) ?? null,
      tasksCreated: (taskLogs.data ?? []).filter((l) => l.actor_id === e.id && l.action === "created").length,
      tasksCompleted: (taskLogs.data ?? []).filter((l) => l.actor_id === e.id && l.action === "completed").length,
      inProgress: count("in_progress"),
      bidding: count("bidding"),
      blocked: count("blocked"),
      financeSubmissions: fin.length,
      financeAmount: fin.reduce((n, f) => n + Number(f.amount), 0),
      financeAwaitingReview: (pendingFinance.data ?? []).filter((f) => f.employee_id === e.id).length,
      exceptions: (exceptions.data ?? []).filter((x) => x.employee_id === e.id),
      activityCount: (events.data ?? []).filter((ev) => ev.actor_id === e.id).length,
    };
  });

  return { employees: summaries, timeline: events.data ?? [] };
}
