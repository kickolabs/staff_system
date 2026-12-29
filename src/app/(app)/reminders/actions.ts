"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSession, requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fieldErrorsFrom, friendlyDbError, type ActionResult } from "@/lib/action-result";
import { reminderFormSchema } from "@/lib/validation/reminder";

/*
 * General reminders – created and edited by Management (RLS). They are sent
 * by the server (process_due_reminders, every 5 minutes) through the existing
 * notification system, and repeat until marked completed or disabled.
 */

function read(fd: FormData) {
  const g = (k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
  return {
    title: g("title"),
    category: g("category") || "other",
    notes: g("notes"),
    link: g("link"),
    start_date: g("start_date"),
    remind_time: g("remind_time"),
    frequency: g("frequency") || "once",
    custom_interval_days: g("custom_interval_days"),
    notify_management: fd.get("notify_management") === "on",
    recipients: [...new Set(fd.getAll("recipients").filter((v): v is string => typeof v === "string"))],
  };
}

function refresh(id?: string) {
  revalidatePath("/reminders");
  if (id) revalidatePath(`/reminders/${id}`);
}

export async function saveReminder(
  id: string | null,
  _prev: ActionResult<{ id: string }> | null,
  fd: FormData,
): Promise<ActionResult<{ id: string }>> {
  const { profile } = await requireSuperAdmin();
  if (id && !z.uuid().safeParse(id).success) return { ok: false, error: "Invalid reminder." };
  const parsed = reminderFormSchema.safeParse(read(fd));
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };
  const { recipients, ...row } = parsed.data;
  if (row.frequency !== "custom") row.custom_interval_days = null;

  const supabase = await createClient();
  let reminderId = id;
  if (!reminderId) {
    const { data, error } = await supabase.from("reminders").insert({ ...row, created_by: profile.id }).select("id").single();
    if (error || !data) return { ok: false, error: friendlyDbError(error, "The reminder could not be created.") };
    reminderId = data.id;
  } else {
    const { data, error } = await supabase.from("reminders").update(row).eq("id", reminderId).select("id");
    if (error) return { ok: false, error: friendlyDbError(error, "The reminder could not be saved.") };
    if (!data?.length) return { ok: false, error: "Reminder not found." };
  }
  await supabase.from("reminder_recipients").delete().eq("reminder_id", reminderId);
  if (recipients.length) {
    const { error } = await supabase.from("reminder_recipients").insert(recipients.map((profile_id) => ({ reminder_id: reminderId!, profile_id })));
    if (error) return { ok: false, error: friendlyDbError(error, "Recipients could not be saved.") };
  }
  refresh(reminderId);
  return { ok: true, data: { id: reminderId }, message: id ? "Reminder updated" : "Reminder created" };
}

export async function setReminderStatus(id: string, status: "active" | "disabled"): Promise<ActionResult> {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(id).success || !["active", "disabled"].includes(status)) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("reminders").update({ status }).eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, error: friendlyDbError(error, "The reminder could not be updated.") };
  refresh(id);
  return { ok: true, message: status === "active" ? "Reminder re-activated" : "Reminder disabled – no more notifications" };
}

/** Recipients or Management mark it done; all further reminders stop. */
export async function completeReminder(id: string): Promise<ActionResult> {
  await requireSession();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid reminder." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("complete_reminder", { p_id: id });
  if (error) return { ok: false, error: friendlyDbError(error, "The reminder could not be completed.") };
  refresh(id);
  return { ok: true, message: "Marked as completed – reminders stopped" };
}

export async function deleteReminder(id: string): Promise<ActionResult> {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid reminder." };
  const supabase = await createClient();
  const { error } = await supabase.from("reminders").delete().eq("id", id);
  if (error) return { ok: false, error: friendlyDbError(error, "The reminder could not be deleted.") };
  refresh();
  redirect("/reminders");
}
