import "server-only";

import { createClient } from "@/lib/supabase/server";

/** RLS: Management sees all reminders; staff see reminders they receive. */
export async function listReminders(status: "active" | "completed" | "disabled") {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("reminders")
    .select("id, title, category, frequency, custom_interval_days, start_date, remind_time, next_run_at, last_sent_at, status, notify_management, completed_at")
    .eq("status", status)
    .order(status === "active" ? "next_run_at" : "updated_at", { ascending: status === "active", nullsFirst: false })
    .limit(300);
  if (error) throw new Error(`Could not load reminders: ${error.message}`);
  return data ?? [];
}

export async function getReminder(id: string) {
  const supabase = await createClient();
  const { data: reminder, error } = await supabase.from("reminders").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load reminder: ${error.message}`);
  if (!reminder) return null;
  const [recipients, logs] = await Promise.all([
    supabase.from("reminder_recipients").select("profile_id").eq("reminder_id", id),
    supabase.from("reminder_logs").select("id, occurrence, scheduled_for, sent_at, recipients").eq("reminder_id", id).order("sent_at", { ascending: false }).limit(50),
  ]);
  return { reminder, recipientIds: (recipients.data ?? []).map((r) => r.profile_id), logs: logs.data ?? [] };
}
