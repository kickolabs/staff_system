import "server-only";

import { createClient } from "@/lib/supabase/server";

/** "2027-02" → "2027-03-01" (exclusive upper bound; avoids invalid dates like Feb 31). */
export function nextMonthStart(month: string): string {
  const d = new Date(`${month}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 10);
}

/** Management only (RLS + calculate_salary checks Super Admin). */
export async function salaryOverview(month: string) {
  const supabase = await createClient();
  const [{ data: staff, error }, { data: saved }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, employee_id, designation, joining_date, status").eq("role", "employee").order("full_name"),
    supabase.from("salary_calculations").select("employee_id, net_salary, updated_at").eq("salary_month", `${month}-01`),
  ]);
  if (error) throw new Error(`Could not load employees: ${error.message}`);
  const savedBy = new Map((saved ?? []).map((s) => [s.employee_id, s]));
  const rows = await Promise.all(
    (staff ?? [])
      .filter((s) => s.status === "active")
      .map(async (s) => {
        const { data, error: e } = await supabase.rpc("calculate_salary", { p_employee: s.id, p_month: `${month}-01` });
        if (e) throw new Error(`Could not calculate salary: ${e.message}`);
        return { employee: s, calc: data?.[0] ?? null, saved: savedBy.get(s.id) ?? null };
      }),
  );
  return rows;
}

export async function salaryForEmployee(employeeId: string, month: string) {
  const supabase = await createClient();
  const [profileRes, detailsRes, historyRes, statementsRes, calcRes, permsRes] = await Promise.all([
    supabase.from("profiles").select("id, full_name, employee_id, designation, joining_date, role").eq("id", employeeId).maybeSingle(),
    supabase.from("employee_salary_details").select("*").eq("employee_id", employeeId).maybeSingle(),
    supabase.from("employee_salary_history").select("*").eq("employee_id", employeeId).order("created_at", { ascending: false }).limit(50),
    supabase.from("salary_calculations").select("*").eq("employee_id", employeeId).order("salary_month", { ascending: false }).limit(24),
    supabase.rpc("calculate_salary", { p_employee: employeeId, p_month: `${month}-01` }),
    supabase
      .from("permission_requests")
      .select("id, permission_date, start_time, end_time, duration_minutes, leave_days, leave_days_override, status")
      .eq("employee_id", employeeId)
      .eq("status", "approved")
      .gte("permission_date", `${month}-01`)
      .lt("permission_date", nextMonthStart(month))
      .order("permission_date"),
  ]);
  if (!profileRes.data) return null;
  return {
    profile: profileRes.data,
    details: detailsRes.data,
    history: historyRes.data ?? [],
    statements: statementsRes.data ?? [],
    calc: calcRes.data?.[0] ?? null,
    permissions: permsRes.data ?? [],
  };
}
