"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession, requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError, type ActionResult } from "@/lib/action-result";
import { ATTENDANCE_EVENT_LABEL, type AttendanceEventType } from "@/lib/constants";

const eventSchema = z.enum(["check_in", "lunch_out", "lunch_in", "check_out"]);

/**
 * Records an attendance action. The timestamp is taken from the DATABASE
 * clock inside record_attendance() – never from the browser – and the
 * sequence (no Lunch In before Lunch Out, etc.) is enforced there too.
 */
export async function recordAttendance(event: string): Promise<ActionResult<{ occurredAt: string; event: AttendanceEventType }>> {
  await requireSession();
  const parsed = eventSchema.safeParse(event);
  if (!parsed.success) return { ok: false, error: "Unknown attendance action." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_attendance", { p_event: parsed.data });
  if (error || !data) return { ok: false, error: friendlyDbError(error, "Attendance could not be recorded. Please try again.") };

  revalidatePath("/attendance");
  revalidatePath("/overview");
  return {
    ok: true,
    data: { occurredAt: data.occurred_at, event: parsed.data },
    message: `${ATTENDANCE_EVENT_LABEL[parsed.data]} recorded`,
  };
}

const reviewSchema = z.object({
  id: z.uuid(),
  status: z.enum(["verified", "exception", "pending_verification"]),
  remarks: z
    .string()
    .trim()
    .max(2000, "Remarks must be 2,000 characters or fewer")
    .transform((v) => (v === "" ? null : v)),
});

/** Management review: verify (locks the day), flag as exception, or reopen. */
export async function reviewAttendance(input: { id: string; status: string; remarks: string }): Promise<ActionResult> {
  await requireSuperAdmin();
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("attendance")
    .update({ status: parsed.data.status, admin_remarks: parsed.data.remarks })
    .eq("id", parsed.data.id)
    .select("id");
  if (error) return { ok: false, error: friendlyDbError(error, "The review could not be saved.") };
  if (!data?.length) return { ok: false, error: "Attendance record not found." };

  revalidatePath("/attendance");
  revalidatePath(`/attendance/${parsed.data.id}`);
  revalidatePath("/overview");
  return {
    ok: true,
    message: parsed.data.status === "verified" ? "Attendance verified" : parsed.data.status === "exception" ? "Marked as exception" : "Reopened for verification",
  };
}
