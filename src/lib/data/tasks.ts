import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_TIMEZONE, dayStartISO, nextDayStartISO } from "@/lib/format";
import { PAGE_SIZE, type TaskFilters } from "@/lib/validation/task";

/**
 * Task queries. All run as the signed-in user, so Row Level Security limits
 * employees to their own tasks; Management sees every task.
 */

export const getOrgTimezone = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.from("org_settings").select("timezone").maybeSingle();
  return data?.timezone ?? DEFAULT_TIMEZONE;
});

/** Default deadline time for tasks without a due time ("18:30:00"). */
export const getDefaultDueTime = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.from("org_settings").select("default_task_due_time").maybeSingle();
  return data?.default_task_due_time ?? "18:30:00";
});

/** id → name for all staff visible to the user (non-private directory). */
export const getStaffDirectory = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("staff_directory");
  if (error) throw new Error(`Could not load staff directory: ${error.message}`);
  return data ?? [];
});

export async function staffNameMap() {
  const dir = await getStaffDirectory();
  return new Map(dir.map((s) => [s.id, s.full_name]));
}

/** Remove characters with meaning in PostgREST filter syntax / LIKE patterns. */
function sanitizeSearch(value: string): string {
  return value.replace(/[%_*,()\\"'.:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
}

export async function listTasks(filters: TaskFilters) {
  const supabase = await createClient();
  const timezone = await getOrgTimezone();

  let query = supabase
    .from("tasks")
    .select(
      "id, title, customer_name, customer_message, customer_message_at, assigned_to, created_by, priority, status, due_date, due_time, created_at",
      { count: "exact" },
    );

  if (filters.status !== "all") query = query.eq("status", filters.status);
  if (filters.employee) query = query.eq("assigned_to", filters.employee);
  if (filters.priority) query = query.eq("priority", filters.priority);
  if (filters.from) query = query.gte("created_at", dayStartISO(filters.from, timezone));
  if (filters.to) query = query.lt("created_at", nextDayStartISO(filters.to, timezone));

  const customer = filters.customer ? sanitizeSearch(filters.customer) : "";
  if (customer) query = query.ilike("customer_name", `%${customer}%`);

  const q = filters.q ? sanitizeSearch(filters.q) : "";
  if (q) {
    query = query.or(
      `title.ilike.%${q}%,customer_name.ilike.%${q}%,description.ilike.%${q}%,customer_contact.ilike.%${q}%`,
    );
  }

  const from = (filters.page - 1) * PAGE_SIZE;
  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);

  if (error) throw new Error(`Could not load tasks: ${error.message}`);
  return { tasks: data ?? [], total: count ?? 0, timezone };
}

export async function getTask(id: string) {
  const supabase = await createClient();
  const [taskRes, messagesRes, attachmentsRes, activityRes, remindersRes] = await Promise.all([
    supabase.from("tasks").select("*").eq("id", id).maybeSingle(),
    supabase.from("task_messages").select("id, body, author_id, created_at").eq("task_id", id).order("created_at", { ascending: false }),
    supabase
      .from("task_attachments")
      .select("id, file_name, mime_type, size_bytes, uploaded_by, created_at")
      .eq("task_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("task_activity_logs")
      .select("id, action, from_status, to_status, actor_id, details, created_at")
      .eq("task_id", id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("task_reminders").select("id, kind, slot, sent_at, task_status").eq("task_id", id).order("sent_at", { ascending: false }).limit(50),
  ]);

  if (taskRes.error) throw new Error(`Could not load task: ${taskRes.error.message}`);
  if (!taskRes.data) return null; // not found OR not permitted (RLS) – same answer

  return {
    task: taskRes.data,
    messages: messagesRes.data ?? [],
    attachments: attachmentsRes.data ?? [],
    activity: activityRes.data ?? [],
    reminders: remindersRes.data ?? [],
  };
}
