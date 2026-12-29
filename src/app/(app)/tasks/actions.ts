"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSession, requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { taskFormSchema, taskStatusSchema } from "@/lib/validation/task";
import { attachmentDownloadUrl, registerAttachment } from "@/lib/attachments";
import { fieldErrorsFrom, friendlyDbError, type ActionResult } from "@/lib/action-result";

/*
 * Task server actions. Every write runs as the signed-in user, so the database
 * (RLS + guard triggers) is the final authority: an employee cannot assign a
 * task to someone else or reassign one, even with a hand-crafted request.
 */

function readTaskForm(formData: FormData) {
  const get = (k: string) => {
    const v = formData.get(k);
    return typeof v === "string" ? v : "";
  };
  return {
    title: get("title"),
    description: get("description"),
    customer_name: get("customer_name"),
    customer_contact: get("customer_contact"),
    assigned_to: get("assigned_to"),
    priority: get("priority"),
    status: get("status"),
    due_date: get("due_date"),
    due_time: get("due_time"),
    customer_message: get("customer_message"),
    internal_notes: get("internal_notes"),
  };
}

function refresh(id?: string) {
  revalidatePath("/tasks");
  revalidatePath("/overview");
  if (id) revalidatePath(`/tasks/${id}`);
}

export async function createTask(_prev: ActionResult<{ id: string }> | null, formData: FormData): Promise<ActionResult<{ id: string }>> {
  const { profile, isSuperAdmin } = await requireSession();
  const raw = readTaskForm(formData);
  if (!isSuperAdmin) raw.assigned_to = profile.id; // employees create their own tasks

  const parsed = taskFormSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tasks")
    .insert({ ...parsed.data, created_by: profile.id })
    .select("id")
    .single();

  if (error || !data) return { ok: false, error: friendlyDbError(error, "The task could not be created.") };
  refresh(data.id);
  return { ok: true, data: { id: data.id }, message: "Task created" };
}

export async function updateTask(
  id: string,
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const { isSuperAdmin } = await requireSession();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid task." };

  const supabase = await createClient();
  const { data: current } = await supabase.from("tasks").select("assigned_to").eq("id", id).maybeSingle();
  if (!current) return { ok: false, error: "Task not found or you don't have access to it." };

  const raw = readTaskForm(formData);
  if (!isSuperAdmin) raw.assigned_to = current.assigned_to; // only Management reassigns

  const parsed = taskFormSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const { data, error } = await supabase.from("tasks").update(parsed.data).eq("id", id).select("id");
  if (error) return { ok: false, error: friendlyDbError(error, "The task could not be saved.") };
  if (!data?.length) return { ok: false, error: "You don't have permission to edit this task." };
  refresh(id);
  return { ok: true, message: "Task saved" };
}

export async function updateTaskStatus(id: string, status: string): Promise<ActionResult> {
  await requireSession();
  const parsedId = z.uuid().safeParse(id);
  const parsedStatus = taskStatusSchema.safeParse(status);
  if (!parsedId.success || !parsedStatus.success) return { ok: false, error: "Invalid status change." };

  const supabase = await createClient();
  const { data, error } = await supabase.from("tasks").update({ status: parsedStatus.data }).eq("id", id).select("id");
  if (error) return { ok: false, error: friendlyDbError(error, "The status could not be changed.") };
  if (!data?.length) return { ok: false, error: "You don't have permission to change this task." };
  refresh(id);
  return { ok: true, message: "Status updated" };
}

export async function addCustomerMessage(id: string, message: string): Promise<ActionResult> {
  await requireSession();
  const body = z.string().trim().min(1, "Enter a message").max(20000, "Message is too long").safeParse(message);
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid task." };
  if (!body.success) return { ok: false, error: body.error.issues[0]!.message };

  const supabase = await createClient();
  // Updating customer_message stores the latest message and (via trigger)
  // appends it to task_messages history + the activity log.
  const { data, error } = await supabase.from("tasks").update({ customer_message: body.data }).eq("id", id).select("id");
  if (error) return { ok: false, error: friendlyDbError(error, "The message could not be saved.") };
  if (!data?.length) return { ok: false, error: "You don't have permission to update this task." };
  refresh(id);
  return { ok: true, message: "Customer message added" };
}

export async function submitTaskForReview(id: string): Promise<ActionResult> {
  await requireSession();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid task." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tasks")
    .update({ submitted_for_review_at: new Date().toISOString() })
    .eq("id", id)
    .select("id");
  if (error) return { ok: false, error: friendlyDbError(error, "The task could not be submitted.") };
  if (!data?.length) return { ok: false, error: "You don't have permission to submit this task." };
  refresh(id);
  return { ok: true, message: "Submitted to Management for review" };
}

/** Records an attachment after the browser uploaded it to private Storage. */
export async function registerTaskAttachment(input: unknown): Promise<ActionResult> {
  await requireSession();
  const res = await registerAttachment("task", input);
  if (res.ok) refresh((input as { parentId?: string })?.parentId);
  return res;
}

/** Short-lived download link; Storage RLS checks access to the parent task. */
export async function getTaskAttachmentUrl(attachmentId: string): Promise<ActionResult<{ url: string }>> {
  await requireSession();
  return attachmentDownloadUrl("task", attachmentId);
}

export async function deleteTask(id: string): Promise<ActionResult> {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid task." };
  const supabase = await createClient();
  const { data: files } = await supabase.from("task_attachments").select("storage_path").eq("task_id", id);
  const { error } = await supabase.from("tasks").delete().eq("id", id);
  if (error) return { ok: false, error: friendlyDbError(error, "The task could not be deleted.") };
  if (files?.length) await supabase.storage.from("task-attachments").remove(files.map((f) => f.storage_path));
  refresh();
  redirect("/tasks");
}
