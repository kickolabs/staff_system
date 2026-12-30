"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fieldErrorsFrom, friendlyDbError, type ActionResult } from "@/lib/action-result";
import { ABSENCE_CLASSIFICATIONS } from "@/lib/salary";
import { PAYMENT_METHODS } from "@/lib/validation/finance";

/*
 * Salary Management – Management (Super Admin) only. RLS on every salary
 * table allows Super Admin only; employees cannot read any salary data.
 * Monthly records, payments and corrections are written only through
 * database functions that check Super Admin and keep history.
 */

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;

const schema = z.object({
  monthly_salary: z
    .string()
    .trim()
    .regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter an amount like 25000 or 25000.50")
    .transform(Number),
  salary_effective_date: z.string().regex(ISO, "Choose the effective date"),
  working_days_per_month: z.coerce.number().int("Whole days only").min(1, "At least 1").max(31, "At most 31"),
  working_hours_per_day: z.coerce.number().gt(0, "More than 0").max(24, "At most 24"),
  remarks: z.string().trim().max(1000).transform((v) => (v === "" ? null : v)),
});

function refresh(employeeId?: string) {
  revalidatePath("/salary");
  if (employeeId) revalidatePath(`/salary/${employeeId}`);
}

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
    working_days_per_month: g("working_days_per_month") || "30",
    working_hours_per_day: g("working_hours_per_day") || "8",
    remarks: g("remarks"),
  });
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase
    .from("employee_salary_details")
    .upsert({ employee_id: employeeId, ...parsed.data }, { onConflict: "employee_id" });
  if (error) return { ok: false, error: friendlyDbError(error, "The salary could not be saved.") };
  refresh(employeeId);
  return { ok: true, data: { id: employeeId }, message: "Salary saved – this month's salary recalculated" };
}

/** Recalculate a month now (also creates the record for a past month that has none). */
export async function recalculateSalary(employeeId: string, month: string): Promise<ActionResult> {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(employeeId).success || !MONTH.test(month)) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("recalculate_salary", { p_employee: employeeId, p_month: `${month}-01` });
  if (error) return { ok: false, error: friendlyDbError(error, "The salary could not be calculated.") };
  refresh(employeeId);
  return { ok: true, message: "Salary recalculated" };
}

const paymentSchema = z.object({
  record_id: z.uuid(),
  employee_id: z.uuid(),
  amount: z.string().trim().regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter the amount paid").transform(Number).refine((v) => v > 0, "Enter the amount paid"),
  paid_on: z.string().regex(ISO, "Choose the payment date"),
  payment_method: z.union([z.enum(PAYMENT_METHODS), z.literal("")]).transform((v) => (v === "" ? null : v)),
  reference: z.string().trim().max(200, "Reference must be 200 characters or fewer"),
  remarks: z.string().trim().max(1000, "Remarks must be 1,000 characters or fewer"),
});

export async function markSalaryPaid(input: Record<string, string>): Promise<ActionResult> {
  await requireSuperAdmin();
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the payment details." };
  const p = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_salary_paid", {
    p_record: p.record_id,
    p_amount: p.amount,
    p_paid_on: p.paid_on,
    // null = "not set" (the SQL parameter accepts null; generated types mark it required)
    p_method: p.payment_method as (typeof PAYMENT_METHODS)[number],
    p_reference: p.reference,
    p_remarks: p.remarks,
  });
  if (error) return { ok: false, error: friendlyDbError(error, "The payment could not be recorded.") };
  refresh(p.employee_id);
  return { ok: true, message: "Salary marked as Paid – reminders stopped" };
}

export async function voidSalaryPayment(paymentId: string, employeeId: string, reason: string): Promise<ActionResult> {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(paymentId).success) return { ok: false, error: "Invalid payment." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("void_salary_payment", { p_payment: paymentId, p_reason: reason });
  if (error) return { ok: false, error: friendlyDbError(error, "The payment could not be voided.") };
  refresh(employeeId);
  return { ok: true, message: "Payment voided – kept in the payment history" };
}

export async function applySalaryCorrection(recordId: string, employeeId: string, reason: string): Promise<ActionResult> {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(recordId).success) return { ok: false, error: "Invalid record." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("apply_salary_correction", { p_record: recordId, p_reason: reason });
  if (error) return { ok: false, error: friendlyDbError(error, "The correction could not be applied.") };
  refresh(employeeId);
  return { ok: true, message: "Correction applied – recorded in the correction history" };
}

/** Classify a missing working day (null clears the classification). */
export async function classifyAbsence(employeeId: string, date: string, classification: string | null, remarks = ""): Promise<ActionResult> {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(employeeId).success || !ISO.test(date)) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  if (classification === null) {
    const { error } = await supabase.from("attendance_absence_reviews").delete().eq("employee_id", employeeId).eq("absence_date", date);
    if (error) return { ok: false, error: friendlyDbError(error, "The review could not be cleared.") };
  } else {
    if (!(ABSENCE_CLASSIFICATIONS as readonly string[]).includes(classification)) return { ok: false, error: "Choose how to classify this day." };
    const { error } = await supabase
      .from("attendance_absence_reviews")
      .upsert({ employee_id: employeeId, absence_date: date, classification, remarks: remarks.trim().slice(0, 500) || null }, { onConflict: "employee_id,absence_date" });
    if (error) return { ok: false, error: friendlyDbError(error, "The day could not be classified.") };
  }
  refresh(employeeId);
  return { ok: true, message: "Day classified – salary recalculated" };
}

const holidaySchema = z.object({
  date: z.string().regex(ISO, "Choose the date"),
  name: z.string().trim().min(2, "Give the holiday a name").max(120),
  notes: z.string().trim().max(500),
});

/** Confirm a company holiday (paid) – or record that a flagged date is NOT one. */
export async function decideCompanyHoliday(input: { date: string; name?: string; notes?: string; holiday: boolean }): Promise<ActionResult> {
  await requireSuperAdmin();
  const parsed = holidaySchema.safeParse({ date: input.date, name: input.holiday ? input.name ?? "" : "Not a holiday", notes: input.notes ?? "" });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the holiday details." };
  const supabase = await createClient();
  const { error } = await supabase.from("company_holidays").insert({
    holiday_date: parsed.data.date,
    name: parsed.data.name,
    notes: parsed.data.notes || null,
    status: input.holiday ? "holiday" : "dismissed",
  });
  if (error) {
    if (error.code === "23505") return { ok: false, error: "A decision for this date already exists. Remove it first." };
    return { ok: false, error: friendlyDbError(error, "The holiday could not be saved.") };
  }
  refresh();
  revalidatePath("/attendance");
  return { ok: true, message: input.holiday ? "Company holiday confirmed – paid, no deduction" : "Marked as not a holiday" };
}

export async function removeHolidayDecision(id: string, reason: string): Promise<ActionResult> {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid holiday." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("company_holidays").update({ status: "removed", removed_reason: reason.trim() }).eq("id", id).select("id");
  if (error) return { ok: false, error: friendlyDbError(error, "The holiday could not be removed.") };
  if (!data?.length) return { ok: false, error: "Holiday not found." };
  refresh();
  revalidatePath("/attendance");
  return { ok: true, message: "Holiday removed – kept in the holiday history" };
}
