import "server-only";

import { createClient } from "@/lib/supabase/server";
import { getOrgTimezone, getStaffDirectory } from "@/lib/data/tasks";
import type { Enums } from "@/lib/types/database";

export type AttendanceStatus = Enums<"attendance_status">;

export const ATTENDANCE_PAGE_SIZE = 31;

const ROW_COLUMNS =
  "id, employee_id, work_date, check_in_at, lunch_out_at, lunch_in_at, check_out_at, status, admin_remarks, verified_at, verified_by";

function fail(what: string, error: { message: string } | null) {
  if (error) throw new Error(`Could not load ${what}: ${error.message}`);
}

async function orgToday(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data, error } = await supabase.rpc("org_today");
  fail("today's date", error);
  return data as string;
}

/** The signed-in employee's attendance for today (org timezone) + events. */
export async function getMyToday(userId: string) {
  const supabase = await createClient();
  const [today, timezone, settingsRes] = await Promise.all([
    orgToday(supabase),
    getOrgTimezone(),
    supabase
      .from("org_settings")
      .select("expected_check_in, expected_lunch_out, expected_lunch_in, expected_check_out")
      .maybeSingle(),
  ]);
  const { data: row, error } = await supabase
    .from("attendance")
    .select(ROW_COLUMNS)
    .eq("employee_id", userId)
    .eq("work_date", today)
    .maybeSingle();
  fail("today's attendance", error);
  return { today, timezone, row, expected: settingsRes.data };
}

export type AttendanceListFilters = {
  employee: string | null;
  from: string | null;
  to: string | null;
  page: number;
};

/** Attendance history. Employees: own rows only (RLS). Management: all / filtered. */
export async function listAttendance(filters: AttendanceListFilters) {
  const supabase = await createClient();
  let q = supabase.from("attendance").select(ROW_COLUMNS, { count: "exact" });
  if (filters.employee) q = q.eq("employee_id", filters.employee);
  if (filters.from) q = q.gte("work_date", filters.from);
  if (filters.to) q = q.lte("work_date", filters.to);
  const start = (filters.page - 1) * ATTENDANCE_PAGE_SIZE;
  const { data, error, count } = await q
    .order("work_date", { ascending: false })
    .order("employee_id")
    .range(start, start + ATTENDANCE_PAGE_SIZE - 1);
  fail("attendance history", error);
  return { rows: data ?? [], total: count ?? 0 };
}

/**
 * Daily sheet for Management: one line per active employee for `date`,
 * including employees with NO record (shown as Not Recorded, never "absent").
 */
export async function getDailySheet(requestedDate: string | null) {
  const supabase = await createClient();
  const today = await orgToday(supabase);
  const date = requestedDate ?? today;
  const [directory, rowsRes] = await Promise.all([
    getStaffDirectory(),
    supabase.from("attendance").select(ROW_COLUMNS).eq("work_date", date),
  ]);
  fail("daily attendance", rowsRes.error);
  const byEmployee = new Map((rowsRes.data ?? []).map((r) => [r.employee_id, r]));
  const employees = directory.filter((d) => d.role === "employee" && d.status === "active");
  return {
    today,
    date,
    lines: employees.map((e) => ({ employee: e, row: byEmployee.get(e.id) ?? null })),
  };
}

export async function listExceptions(employee: string | null) {
  const supabase = await createClient();
  let q = supabase
    .from("attendance_exceptions")
    .select("employee_id, full_name, work_date, attendance_id, check_in_at, lunch_out_at, lunch_in_at, check_out_at, exception_type, status")
    .order("work_date", { ascending: false });
  if (employee) q = q.eq("employee_id", employee);
  const { data, error } = await q;
  fail("attendance exceptions", error);
  return data ?? [];
}

/** Permission requests (RLS: employees get their own; Management gets all). */
export async function listPermissions(f: { employee: string | null; status: string | null; month: string | null; limit?: number }) {
  const supabase = await createClient();
  let q = supabase
    .from("permission_requests")
    .select("id, employee_id, permission_date, start_time, end_time, duration_minutes, leave_days, leave_days_override, reason, status, created_at")
    .order("permission_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(f.limit ?? 200);
  if (f.employee) q = q.eq("employee_id", f.employee);
  if (f.status) q = q.eq("status", f.status as "pending" | "approved" | "rejected" | "cancelled");
  if (f.month) {
    const first = `${f.month}-01`;
    const d = new Date(`${first}T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + 1);
    q = q.gte("permission_date", first).lt("permission_date", d.toISOString().slice(0, 10));
  }
  const { data, error } = await q;
  fail("permission requests", error);
  return (data ?? []).map((r) => ({ ...r, leave_days: Number(r.leave_days), leave_days_override: r.leave_days_override === null ? null : Number(r.leave_days_override) }));
}

/** One day's record with its events; audit trail is returned for Management (RLS). */
export async function getAttendanceRecord(id: string) {
  const supabase = await createClient();
  const { data: row, error } = await supabase.from("attendance").select(ROW_COLUMNS).eq("id", id).maybeSingle();
  fail("attendance record", error);
  if (!row) return null;
  const [eventsRes, auditRes] = await Promise.all([
    supabase
      .from("attendance_events")
      .select("id, event_type, occurred_at, recorded_by, source, notes")
      .eq("attendance_id", id)
      .order("occurred_at"),
    supabase
      .from("audit_logs")
      .select("id, action, actor_id, old_data, new_data, created_at")
      .eq("table_name", "attendance")
      .eq("record_id", id)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  fail("attendance events", eventsRes.error);
  return { row, events: eventsRes.data ?? [], audit: auditRes.data ?? [] };
}
