"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/action-result";

/** RLS: people can only see and mark their OWN notifications. */
export async function markNotificationRead(id: string, read = true): Promise<ActionResult> {
  await requireSession();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid notification." };
  const supabase = await createClient();
  const { error } = await supabase.from("notifications").update({ read_at: read ? new Date().toISOString() : null }).eq("id", id);
  if (error) return { ok: false, error: "Could not update the notification." };
  revalidatePath("/notifications");
  return { ok: true };
}

export async function markAllNotificationsRead(): Promise<ActionResult> {
  await requireSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("mark_all_notifications_read");
  if (error) return { ok: false, error: "Could not mark notifications as read." };
  revalidatePath("/notifications");
  return { ok: true, message: `${data ?? 0} marked as read` };
}
