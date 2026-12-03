import "server-only";

import { createClient } from "@/lib/supabase/server";
import { DEFAULT_TIMEZONE } from "@/lib/format";
import type { TaskStatus } from "@/lib/constants";

/**
 * Dashboard data loaders. Every query runs as the signed-in user, so Row
 * Level Security decides what is visible: Management sees the organisation,
 * employees see only their own / assigned records.
 */

export type StatusCounts = Record<TaskStatus, number> & { total: number };

function emptyCounts(): StatusCounts {
  return { total: 0, pending: 0, in_progress: 0, bidding: 0, completed: 0, blocked: 0 };
}

function fail(what: string, error: { message: string } | null) {
  if (error) throw new Error(`Could not load ${what}: ${error.message}`);
}

async function orgContext() {
  const supabase = await createClient();
  const [{ data: settings, error: e1 }, { data: today, error: e2 }] = await Promise.all([
    supabase.from("org_settings").select("timezone, expected_check_in, check_in_alert_time").maybeSingle(),
    supabase.rpc("org_today"),
  ]);
  fail("organisation settings", e1);
  fail("today's date", e2);
  return {
    supabase,
    timezone: settings?.timezone ?? DEFAULT_TIMEZONE,
    today: today as string,
    expectedCheckIn: settings?.expected_check_in ?? "09:30:00",
  };
}

async function taskCountsByEmployee(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data, error } = await supabase.rpc("task_status_counts");
  fail("task counts", error);
  const org = emptyCounts();
  const byEmployee = new Map<string, StatusCounts>();
  for (const row of data ?? []) {
    const n = Number(row.total);
    org[row.status] += n;
    org.total += n;
    const emp = byEmployee.get(row.assigned_to) ?? emptyCounts();
    emp[row.status] += n;
    emp.total += n;
    byEmployee.set(row.assigned_to, emp);
  }
  return { org, byEmployee };
}

const upcomingMeetingsQuery = (supabase: Awaited<ReturnType<typeof createClient>>, today: string) =>
  supabase
    .from("meetings")
    .select("id, title, meeting_date, start_time, end_time, location, status", { count: "exact" })
    .gte("meeting_date", today)
    .in("status", ["scheduled", "in_progress"])
    .order("meeting_date")
    .order("start_time")
    .limit(5);

const announcementsQuery = (supabase: Awaited<ReturnType<typeof createClient>>) =>
  supabase
    .from("announcements")
    .select("id, title, body, published_at")
    .eq("status", "published")
    .lte("publish_at", new Date().toISOString())
    .order("published_at", { ascending: false })
    .limit(4);

// ---------------------------------------------------------------------------
// Management (Super Admin)
// ---------------------------------------------------------------------------
export async function getAdminDashboard() {
  const { supabase, timezone, today, expectedCheckIn } = await orgContext();

  const [
    staffRes,
    counts,
    attendanceRes,
    exceptionsRes,
    financeCountsRes,
    recentFinanceRes,
    meetingsRes,
    activePartnersRes,
    taskUpdatesRes,
    announcementsRes,
    activityRes,
  ] = await Promise.all([
    supabase.from("profiles").select("id, full_name, designation, role, last_active_at").eq("status", "active").order("full_name"),
    taskCountsByEmployee(supabase),
    supabase
      .from("attendance")
      .select("employee_id, check_in_at, lunch_out_at, lunch_in_at, check_out_at, status")
      .eq("work_date", today),
    supabase
      .from("attendance_exceptions")
      .select("employee_id, full_name, work_date, exception_type, status")
      .order("work_date", { ascending: false })
      .limit(8),
    supabase.rpc("finance_status_counts"),
    supabase
      .from("financial_records")
      .select("id, description, amount, currency, status, transaction_date, employee:profiles!financial_records_employee_id_fkey(full_name)")
      .order("created_at", { ascending: false })
      .limit(5),
    upcomingMeetingsQuery(supabase, today),
    supabase.from("b2b_partners").select("id", { count: "exact", head: true }).eq("business_status", "active"),
    supabase
      .from("task_activity_logs")
      .select(
        "id, action, from_status, to_status, created_at, task:tasks!task_activity_logs_task_id_fkey(id, title), actor:profiles!task_activity_logs_actor_id_fkey(full_name)",
      )
      .order("created_at", { ascending: false })
      .limit(8),
    announcementsQuery(supabase),
    supabase
      .from("notification_events")
      .select("id, event_type, category, title, link, created_at, actor:profiles!notification_events_actor_id_fkey(full_name)")
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  fail("staff", staffRes.error);
  fail("attendance", attendanceRes.error);
  fail("attendance exceptions", exceptionsRes.error);
  fail("financial summary", financeCountsRes.error);
  fail("financial records", recentFinanceRes.error);
  fail("meetings", meetingsRes.error);
  fail("B2B partners", activePartnersRes.error);
  fail("task updates", taskUpdatesRes.error);
  fail("announcements", announcementsRes.error);
  fail("activity", activityRes.error);

  const staff = staffRes.data ?? [];
  const employees = staff.filter((s) => s.role === "employee");
  const attendanceByEmployee = new Map((attendanceRes.data ?? []).map((a) => [a.employee_id, a]));

  let financeTotal = 0;
  let financeAwaitingReview = 0;
  for (const row of financeCountsRes.data ?? []) {
    financeTotal += Number(row.total);
    if (row.status === "submitted" || row.status === "pending") financeAwaitingReview += Number(row.total);
  }

  return {
    timezone,
    today,
    expectedCheckIn,
    totals: {
      staff: staff.length,
      tasks: counts.org,
      checkedInToday: employees.filter((e) => attendanceByEmployee.get(e.id)?.check_in_at).length,
      employeeCount: employees.length,
      financeTotal,
      financeAwaitingReview,
      upcomingMeetings: meetingsRes.count ?? 0,
      activePartners: activePartnersRes.count ?? 0,
    },
    employeeSummaries: employees.map((e) => ({
      id: e.id,
      name: e.full_name,
      designation: e.designation,
      lastActiveAt: e.last_active_at,
      counts: counts.byEmployee.get(e.id) ?? emptyCounts(),
      attendance: attendanceByEmployee.get(e.id) ?? null,
    })),
    exceptions: exceptionsRes.data ?? [],
    recentFinance: recentFinanceRes.data ?? [],
    meetings: meetingsRes.data ?? [],
    taskUpdates: taskUpdatesRes.data ?? [],
    announcements: announcementsRes.data ?? [],
    activity: activityRes.data ?? [],
  };
}

// ---------------------------------------------------------------------------
// Employee (Ajay, Bibin, …) – only their own records
// ---------------------------------------------------------------------------
export async function getEmployeeDashboard(userId: string) {
  const { supabase, timezone, today } = await orgContext();

  const [
    counts,
    myTasksRes,
    attendanceRes,
    financeCountsRes,
    recentFinanceRes,
    meetingsRes,
    partnersRes,
    notificationsRes,
    announcementsRes,
    readsRes,
  ] = await Promise.all([
    taskCountsByEmployee(supabase),
    supabase
      .from("tasks")
      .select("id, title, customer_name, status, priority, due_date")
      .eq("assigned_to", userId)
      .neq("status", "completed")
      .order("due_date", { ascending: true, nullsFirst: false })
      .limit(6),
    supabase
      .from("attendance")
      .select("check_in_at, lunch_out_at, lunch_in_at, check_out_at, status")
      .eq("employee_id", userId)
      .eq("work_date", today)
      .maybeSingle(),
    supabase.rpc("finance_status_counts"),
    supabase
      .from("financial_records")
      .select("id, description, amount, currency, status, transaction_date")
      .eq("employee_id", userId)
      .order("created_at", { ascending: false })
      .limit(4),
    upcomingMeetingsQuery(supabase, today),
    supabase
      .from("b2b_partners")
      .select("id, company_name, business_status, follow_up_date", { count: "exact" })
      .eq("assigned_to", userId)
      .order("follow_up_date", { ascending: true, nullsFirst: false })
      .limit(5),
    supabase
      .from("notifications")
      .select("id, title, body, link, read_at, created_at")
      .order("created_at", { ascending: false })
      .limit(5),
    announcementsQuery(supabase),
    supabase.from("announcement_reads").select("announcement_id").eq("profile_id", userId),
  ]);

  fail("tasks", myTasksRes.error);
  fail("attendance", attendanceRes.error);
  fail("financial summary", financeCountsRes.error);
  fail("financial records", recentFinanceRes.error);
  fail("meetings", meetingsRes.error);
  fail("B2B partners", partnersRes.error);
  fail("notifications", notificationsRes.error);
  fail("announcements", announcementsRes.error);
  fail("announcement reads", readsRes.error);

  const finance = { total: 0, pending: 0, submitted: 0, approved: 0, rejected: 0 };
  for (const row of financeCountsRes.data ?? []) {
    if (row.employee_id !== userId) continue;
    finance[row.status] += Number(row.total);
    finance.total += Number(row.total);
  }
  const readIds = new Set((readsRes.data ?? []).map((r) => r.announcement_id));

  return {
    timezone,
    today,
    tasks: counts.byEmployee.get(userId) ?? emptyCounts(),
    openTasks: myTasksRes.data ?? [],
    attendance: attendanceRes.data,
    finance,
    recentFinance: recentFinanceRes.data ?? [],
    meetings: meetingsRes.data ?? [],
    upcomingMeetings: meetingsRes.count ?? 0,
    partners: partnersRes.data ?? [],
    partnerCount: partnersRes.count ?? 0,
    notifications: notificationsRes.data ?? [],
    announcements: (announcementsRes.data ?? []).map((a) => ({ ...a, unread: !readIds.has(a.id) })),
  };
}
