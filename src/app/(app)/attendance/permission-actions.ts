"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession, requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fieldErrorsFrom, friendlyDbError, type ActionResult } from "@/lib/action-result";

/*
 * Permission requests ("I Need Permission"). Duration and leave are always
 * computed in the database (guard trigger) – never trusted from the browser.
 * Employees submit and may cancel their own PENDING requests; only Management
 * approves, rejects or edits (incl. a leave override).
 */

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time");
const text = (max: number) => z.string().trim().max(max).transform((v) => (v === "" ? null : v));

const requestSchema = z
  .object({
    permission_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the date"),
    start_time: time,
    end_time: time,
    reason: z.string().trim().min(3, "Please give a reason (at least 3 characters)").max(1000),
    remarks: text(2000),
  })
  .refine((v) => v.end_time > v.start_time, { message: "End time must be after start time", path: ["end_time"] });

function refresh(id?: string) {
  revalidatePath("/attendance");
  revalidatePath("/salary");
  if (id) revalidatePath(`/attendance/permissions/${id}`);
}

function read(fd: FormData) {
  const g = (k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
  return { permission_date: g("permission_date"), start_time: g("start_time"), end_time: g("end_time"), reason: g("reason"), remarks: g("remarks") };
}

export async function submitPermission(_prev: ActionResult<{ id: string }> | null, fd: FormData): Promise<ActionResult<{ id: string }>> {
  const { profile } = await requireSession();
  const parsed = requestSchema.safeParse(read(fd));
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("permission_requests")
    .insert({ ...parsed.data, employee_id: profile.id })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: friendlyDbError(error, "The request could not be submitted.") };
  refresh(data.id);
  return { ok: true, data: { id: data.id }, message: "Permission request sent to Management" };
}

export async function cancelPermission(id: string): Promise<ActionResult> {
  await requireSession();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("permission_requests").update({ status: "cancelled" }).eq("id", id).eq("status", "pending").select("id");
  if (error) return { ok: false, error: friendlyDbError(error, "The request could not be cancelled.") };
  if (!data?.length) return { ok: false, error: "Only pending requests can be cancelled." };
  refresh(id);
  return { ok: true, message: "Request cancelled" };
}

const reviewSchema = z
  .object({
    id: z.uuid(),
    decision: z.enum(["approved", "rejected", "pending"]),
    admin_remarks: text(2000),
    leave_days_override: z
      .string()
      .trim()
      .transform((v) => (v === "" ? null : Number(v)))
      .refine((v) => v === null || (Number.isFinite(v) && v >= 0 && v <= 31 && Math.round(v * 2) === v * 2), "Use 0, 0.5, 1, 1.5 …"),
  })
  .refine((v) => v.decision !== "rejected" || Boolean(v.admin_remarks), { message: "Please give a reason when rejecting", path: ["admin_remarks"] });

/** Management: approve / reject / reopen, with remarks and an optional leave override. */
export async function reviewPermission(input: { id: string; decision: string; admin_remarks: string; leave_days_override: string }): Promise<ActionResult> {
  await requireSuperAdmin();
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const { id, decision, ...rest } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.from("permission_requests").update({ status: decision, ...rest }).eq("id", id).select("id");
  if (error) return { ok: false, error: friendlyDbError(error, "The review could not be saved.") };
  if (!data?.length) return { ok: false, error: "Request not found." };
  refresh(id);
  return { ok: true, message: decision === "approved" ? "Permission approved" : decision === "rejected" ? "Permission rejected" : "Reopened as pending" };
}

/** Management: correct the date / times / reason of a request (history is kept). */
export async function editPermission(id: string, _prev: ActionResult<{ id: string }> | null, fd: FormData): Promise<ActionResult<{ id: string }>> {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid request." };
  const parsed = requestSchema.safeParse(read(fd));
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };
  const supabase = await createClient();
  const { data, error } = await supabase.from("permission_requests").update(parsed.data).eq("id", id).select("id");
  if (error) return { ok: false, error: friendlyDbError(error, "The request could not be saved.") };
  if (!data?.length) return { ok: false, error: "Request not found." };
  refresh(id);
  return { ok: true, data: { id }, message: "Permission updated – leave recalculated" };
}
