"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fieldErrorsFrom, friendlyDbError, type ActionResult } from "@/lib/action-result";
import { eventFormSchema } from "@/lib/validation/event";

/*
 * Company events – created, edited and cancelled by Management only (RLS:
 * company_events_admin). Staff are notified via notify_company_event() after
 * the event and its participant list are saved.
 */

function read(fd: FormData) {
  const g = (k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
  return {
    title: g("title"),
    category: g("category"),
    description: g("description"),
    event_date: g("event_date"),
    start_time: g("start_time"),
    end_time: g("end_time"),
    location: g("location"),
    assigned_to: g("assigned_to"),
    audience: g("audience") || "all",
    participants: [...new Set(fd.getAll("participants").filter((v): v is string => typeof v === "string"))],
    status: g("status") || "scheduled",
    remarks: g("remarks"),
  };
}

function refresh(id?: string) {
  revalidatePath("/events");
  revalidatePath("/overview");
  if (id) revalidatePath(`/events/${id}`);
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

async function saveParticipants(supabase: Supabase, eventId: string, audience: string, ids: string[]) {
  await supabase.from("event_participants").delete().eq("event_id", eventId);
  if (audience === "selected" && ids.length) {
    const { error } = await supabase.from("event_participants").insert(ids.map((profile_id) => ({ event_id: eventId, profile_id })));
    if (error) return error;
  }
  return null;
}

export async function saveEvent(
  id: string | null,
  _prev: ActionResult<{ id: string }> | null,
  fd: FormData,
): Promise<ActionResult<{ id: string }>> {
  const { profile } = await requireSuperAdmin();
  if (id && !z.uuid().safeParse(id).success) return { ok: false, error: "Invalid event." };
  const parsed = eventFormSchema.safeParse(read(fd));
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };
  const { participants, ...row } = parsed.data;

  const supabase = await createClient();
  let eventId = id;
  let previousStatus: string | null = null;
  if (!eventId) {
    const { data, error } = await supabase.from("company_events").insert({ ...row, created_by: profile.id }).select("id").single();
    if (error || !data) return { ok: false, error: friendlyDbError(error, "The event could not be created.") };
    eventId = data.id;
  } else {
    const { data: cur } = await supabase.from("company_events").select("status").eq("id", eventId).maybeSingle();
    if (!cur) return { ok: false, error: "Event not found." };
    previousStatus = cur.status;
    const { error } = await supabase.from("company_events").update(row).eq("id", eventId);
    if (error) return { ok: false, error: friendlyDbError(error, "The event could not be saved.") };
  }

  const pErr = await saveParticipants(supabase, eventId, row.audience, participants);
  if (pErr) return { ok: false, error: friendlyDbError(pErr, "Participants could not be saved.") };

  const kind = !id ? "created" : row.status === "cancelled" && previousStatus !== "cancelled" ? "cancelled" : "updated";
  await supabase.rpc("notify_company_event", { p_event_id: eventId, p_kind: kind });

  refresh(eventId);
  return { ok: true, data: { id: eventId }, message: !id ? "Event created – staff notified" : kind === "cancelled" ? "Event cancelled – staff notified" : "Event updated" };
}

export async function setEventStatus(id: string, status: "scheduled" | "completed" | "cancelled"): Promise<ActionResult> {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(id).success || !["scheduled", "completed", "cancelled"].includes(status)) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("company_events").update({ status }).eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, error: friendlyDbError(error, "The event could not be updated.") };
  if (status === "cancelled") await supabase.rpc("notify_company_event", { p_event_id: id, p_kind: "cancelled" });
  refresh(id);
  return { ok: true, message: status === "cancelled" ? "Event cancelled – staff notified" : status === "completed" ? "Marked as completed" : "Event restored" };
}

export async function deleteEvent(id: string): Promise<ActionResult> {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid event." };
  const supabase = await createClient();
  const { error } = await supabase.from("company_events").delete().eq("id", id);
  if (error) return { ok: false, error: friendlyDbError(error, "The event could not be deleted.") };
  refresh();
  redirect("/events");
}
