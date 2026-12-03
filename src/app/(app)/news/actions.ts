"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fieldErrorsFrom, friendlyDbError, type ActionResult } from "@/lib/action-result";
import { dayStartISO } from "@/lib/format";
import { getOrgTimezone } from "@/lib/data/tasks";

/*
 * Announcements – Management creates, edits, publishes and archives (RLS:
 * announcements_admin). Staff only read published ones whose date has come.
 * Order matters when publishing: targets are saved BEFORE the status changes
 * to "published", because the notification is sent to the saved audience.
 */

const schema = z
  .object({
    title: z.string().trim().min(3, "Title must be at least 3 characters").max(200),
    body: z.string().trim().min(1, "Write the announcement").max(20000),
    publish_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the announcement date"),
    audience: z.enum(["all", "selected"]),
    targets: z.array(z.uuid()).max(200),
    intent: z.enum(["draft", "publish"]),
  })
  .refine((v) => v.audience === "all" || v.targets.length > 0, { message: "Select at least one person", path: ["targets"] });

function refresh(id?: string) {
  revalidatePath("/news");
  revalidatePath("/overview");
  if (id) revalidatePath(`/news/${id}`);
}

export async function saveAnnouncement(
  id: string | null,
  _prev: ActionResult<{ id: string }> | null,
  fd: FormData,
): Promise<ActionResult<{ id: string }>> {
  const { profile } = await requireSuperAdmin();
  if (id && !z.uuid().safeParse(id).success) return { ok: false, error: "Invalid announcement." };
  const parsed = schema.safeParse({
    title: fd.get("title"),
    body: fd.get("body"),
    publish_date: fd.get("publish_date"),
    audience: fd.get("audience"),
    targets: fd.getAll("targets").filter((v) => typeof v === "string"),
    intent: fd.get("intent"),
  });
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };
  const v = parsed.data;

  const timezone = await getOrgTimezone();
  // Today (or a past date) → publish now; a future date → becomes visible that morning.
  const dayStart = dayStartISO(v.publish_date, timezone);
  const publishAt = new Date(dayStart) > new Date() ? dayStart : new Date().toISOString();

  const supabase = await createClient();
  const row = { title: v.title, body: v.body, audience: v.audience, publish_at: publishAt };

  // 1) Save as draft (or keep current status while editing)
  let annId = id;
  if (!annId) {
    const { data, error } = await supabase
      .from("announcements")
      .insert({ ...row, status: "draft", created_by: profile.id })
      .select("id")
      .single();
    if (error || !data) return { ok: false, error: friendlyDbError(error, "The announcement could not be saved.") };
    annId = data.id;
  } else {
    const { error } = await supabase.from("announcements").update(row).eq("id", annId);
    if (error) return { ok: false, error: friendlyDbError(error, "The announcement could not be saved.") };
  }

  // 2) Audience
  await supabase.from("announcement_targets").delete().eq("announcement_id", annId);
  if (v.audience === "selected") {
    const { error } = await supabase.from("announcement_targets").insert(v.targets.map((profile_id) => ({ announcement_id: annId!, profile_id })));
    if (error) return { ok: false, error: friendlyDbError(error, "The audience could not be saved.") };
  }

  // 3) Publish (notification goes to the saved audience)
  if (v.intent === "publish") {
    const { error } = await supabase.from("announcements").update({ status: "published" }).eq("id", annId);
    if (error) return { ok: false, error: friendlyDbError(error, "The announcement could not be published.") };
  }

  refresh(annId);
  const scheduled = v.intent === "publish" && new Date(publishAt) > new Date();
  return {
    ok: true,
    data: { id: annId },
    message: v.intent === "draft" ? "Draft saved" : scheduled ? "Scheduled – staff are notified on the announcement date" : "Published – staff notified",
  };
}

export async function setAnnouncementStatus(id: string, status: "published" | "archived" | "draft"): Promise<ActionResult> {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(id).success || !["published", "archived", "draft"].includes(status)) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("announcements").update({ status }).eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, error: friendlyDbError(error, "The announcement could not be updated.") };
  refresh(id);
  return { ok: true, message: status === "archived" ? "Announcement archived" : status === "published" ? "Announcement published" : "Moved back to draft" };
}
