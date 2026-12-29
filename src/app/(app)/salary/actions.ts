"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fieldErrorsFrom, friendlyDbError, type ActionResult } from "@/lib/action-result";

/*
 * Salary Management – Management (Super Admin) only. RLS on every salary
 * table allows Super Admin only; employees cannot read any salary data.
 * Every change is versioned (employee_salary_history) and audited.
 */

const schema = z.object({
  monthly_salary: z
    .string()
    .trim()
    .regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter an amount like 25000 or 25000.50")
    .transform(Number),
  salary_effective_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the effective date"),
  working_days_per_month: z.coerce.number().int("Whole days only").min(1, "At least 1").max(31, "At most 31"),
  working_hours_per_day: z.coerce.number().gt(0, "More than 0").max(24, "At most 24"),
  remarks: z.string().trim().max(1000).transform((v) => (v === "" ? null : v)),
});

export async function saveSalaryDetails(
  employeeId: string,
  _prev: ActionResult<{ id: string }> | null,
  fd: FormData,
): Promise<ActionResult<{ id: string }>> {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(employeeId).success) return { ok: false, error: "Invalid employee." };
  const g = (k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
  const parsed = schema.safeParse({
    monthly_salary: g("monthly_salary"),
    salary_effective_date: g("salary_effective_date"),
    working_days_per_month: g("working_days_per_month"),
    working_hours_per_day: g("working_hours_per_day") || "8",
    remarks: g("remarks"),
  });
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase
    .from("employee_salary_details")
    .upsert({ employee_id: employeeId, ...parsed.data }, { onConflict: "employee_id" });
  if (error) return { ok: false, error: friendlyDbError(error, "The salary could not be saved.") };
  revalidatePath("/salary");
  revalidatePath(`/salary/${employeeId}`);
  return { ok: true, data: { id: employeeId }, message: "Salary saved – history updated" };
}

/** Saves (or re-saves) the month's salary statement from the live calculation. */
export async function saveSalaryStatement(employeeId: string, month: string): Promise<ActionResult> {
  const { profile } = await requireSuperAdmin();
  if (!z.uuid().safeParse(employeeId).success || !/^\d{4}-\d{2}$/.test(month)) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("calculate_salary", { p_employee: employeeId, p_month: `${month}-01` });
  const c = data?.[0];
  if (error || !c) return { ok: false, error: friendlyDbError(error, "The salary could not be calculated.") };
  if (!c.has_salary) return { ok: false, error: "Set this employee's salary first." };
  const { error: saveErr } = await supabase.from("salary_calculations").upsert(
    {
      employee_id: employeeId,
      salary_month: `${month}-01`,
      monthly_salary: c.monthly_salary,
      working_days_per_month: c.working_days_per_month,
      daily_salary: c.daily_salary,
      leave_days: c.leave_days,
      total_deduction: c.total_deduction,
      net_salary: c.net_salary,
      permission_ids: c.permission_ids,
      calculated_by: profile.id,
    },
    { onConflict: "employee_id,salary_month" },
  );
  if (saveErr) return { ok: false, error: friendlyDbError(saveErr, "The statement could not be saved.") };
  revalidatePath("/salary");
  revalidatePath(`/salary/${employeeId}`);
  return { ok: true, message: "Salary statement saved" };
}
