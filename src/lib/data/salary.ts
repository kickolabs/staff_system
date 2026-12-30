import "server-only";

import { createClient } from "@/lib/supabase/server";

/** "2027-02" → "2027-03-01" (exclusive upper bound; avoids invalid dates like Feb 31). */
export function nextMonthStart(month: string): string {
  const d = new Date(`${month}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 10);
}

function monthEnd(month: string): string {
  const d = new Date(`${nextMonthStart(month)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Monthly summary for every active employee (Management only – RLS and the
 * salary functions check Super Admin). `calc` is the live calculation; `record`
 * the stored monthly record with its payment status (frozen once Paid).
 */
export async function salaryOverview(month: string) {
  const supabase = await createClient();
  const first = `${month}-01`;
  const [{ data: staff, error }, { data: records }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, employee_id, designation, company_name, joining_date, status").eq("role", "employee").order("full_name"),
    supabase.from("salary_calculations").select("*").eq("salary_month", first),
  ]);
  if (error) throw new Error(`Could not load employees: ${error.message}`);
  const recordBy = new Map((records ?? []).map((r) => [r.employee_id, r]));
  const rows = await Promise.all(
    (staff ?? [])
      .filter((s) => s.status === "active" || recordBy.has(s.id))
      .map(async (s) => {
        const { data, error: e } = await supabase.rpc("calculate_salary", { p_employee: s.id, p_month: first });
        if (e) throw new Error(`Could not calculate salary: ${e.message}`);
        return { employee: s, calc: data?.[0] ?? null, record: recordBy.get(s.id) ?? null };
      }),
  );
  return rows;
}

/** Company holiday decisions in a month (+ dates flagged for review). */
export async function holidaysForMonth(month: string) {
  const supabase = await createClient();
  const [{ data: decisions }, { data: possible }] = await Promise.all([
    supabase
      .from("company_holidays")
      .select("id, holiday_date, name, status, notes, created_by, created_at, removed_by, removed_at, removed_reason")
      .gte("holiday_date", `${month}-01`)
      .lt("holiday_date", nextMonthStart(month))
      .order("holiday_date")
      .order("created_at"),
    supabase.rpc("possible_company_holidays", { p_from: `${month}-01`, p_to: monthEnd(month) }),
  ]);
  return { decisions: decisions ?? [], possible: (possible ?? []).map((p) => p.day) };
}

export async function salaryForEmployee(employeeId: string, month: string) {
  const supabase = await createClient();
  const first = `${month}-01`;
  const [profileRes, detailsRes, historyRes, recordsRes, calcRes, daysRes, permsRes] = await Promise.all([
    supabase.from("profiles").select("id, full_name, employee_id, designation, company_name, joining_date, role").eq("id", employeeId).maybeSingle(),
    supabase.from("employee_salary_details").select("*").eq("employee_id", employeeId).maybeSingle(),
    supabase.from("employee_salary_history").select("*").eq("employee_id", employeeId).order("created_at", { ascending: false }).limit(50),
    supabase.from("salary_calculations").select("*").eq("employee_id", employeeId).order("salary_month", { ascending: false }).limit(36),
    supabase.rpc("calculate_salary", { p_employee: employeeId, p_month: first }),
    supabase.rpc("salary_month_days", { p_employee: employeeId, p_month: first }),
    supabase
      .from("permission_requests")
      .select("id, permission_date, start_time, end_time, duration_minutes, leave_days, leave_days_override, status")
      .eq("employee_id", employeeId)
      .eq("status", "approved")
      .gte("permission_date", first)
      .lt("permission_date", nextMonthStart(month))
      .order("permission_date"),
  ]);
  if (!profileRes.data) return null;
  const records = recordsRes.data ?? [];
  const record = records.find((r) => r.salary_month === first) ?? null;
  const [paymentsRes, correctionsRes, reviewsRes] = await Promise.all([
    record
      ? supabase.from("salary_payments").select("*").eq("salary_record_id", record.id).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as never[] }),
    record
      ? supabase.from("salary_corrections").select("*").eq("salary_record_id", record.id).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as never[] }),
    supabase
      .from("attendance_absence_reviews")
      .select("absence_date, classification, remarks, reviewed_by, reviewed_at")
      .eq("employee_id", employeeId)
      .gte("absence_date", first)
      .lt("absence_date", nextMonthStart(month)),
  ]);
  return {
    profile: profileRes.data,
    details: detailsRes.data,
    history: historyRes.data ?? [],
    records,
    record,
    calc: calcRes.data?.[0] ?? null,
    days: daysRes.data ?? [],
    permissions: permsRes.data ?? [],
    payments: paymentsRes.data ?? [],
    corrections: correctionsRes.data ?? [],
    reviews: new Map((reviewsRes.data ?? []).map((r) => [r.absence_date, r])),
  };
}

/** Day type for the attendance pages: weekly holiday / company holiday / working day. */
export async function dayType(date: string) {
  const supabase = await createClient();
  const [{ data: settings }, { data: holiday }] = await Promise.all([
    supabase.from("org_settings").select("working_days").maybeSingle(),
    supabase.from("company_holidays").select("id, name").eq("holiday_date", date).eq("status", "holiday").maybeSingle(),
  ]);
  const isoDow = ((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1; // 1 = Mon … 7 = Sun
  const working = (settings?.working_days ?? [1, 2, 3, 4, 5, 6]).includes(isoDow);
  if (!working) return { kind: "weekly_holiday" as const, name: null };
  if (holiday) return { kind: "company_holiday" as const, name: holiday.name, id: holiday.id };
  return { kind: "working" as const, name: null };
}
