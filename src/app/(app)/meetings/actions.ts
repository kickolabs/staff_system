"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSession, requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fieldErrorsFrom, friendlyDbError, type ActionResult } from "@/lib/action-result";
import { MEETING_STATUSES, meetingFormSchema } from "@/lib/validation/meeting";
import { attachmentDownloadUrl, registerAttachment } from "@/lib/attachments";
import { createGoogleMeet, loadGoogleConfig } from "@/lib/google-meet";
import { getOrgTimezone } from "@/lib/data/tasks";

/*
 * Meeting actions. RLS: anyone active can create a meeting; only its creator
 * or Management can change it or its participants; participants can view it
 * and add notes. Participant changes notify the people involved (DB triggers).
 */

function readForm(fd: FormData) {
  const get = (k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
  return {
    title: get("title"),
    description: get("description"),
    meeting_date: get("meeting_date"),
    start_time: get("start_time"),
    end_time: get("end_time"),
    location: get("location"),
    meeting_link: get("meeting_link"),
    status: get("status") || "scheduled",
    platform: get("platform") || "in_person",
    participants: [...new Set(fd.getAll("participants").filter((v): v is string => typeof v === "string"))],
  };
}

/**
 * Overlap check (plan "Additional features" §3.4): warns when any person in
 * the meeting already has an active meeting at that time. The organiser can
 * then confirm ("Schedule anyway"). Cancelled/completed meetings are ignored.
 */
async function overlapWarning(
  supabase: Supabase,
  m: { meeting_date: string; start_time: string; end_time: string; status: string },
  people: string[],
  excludeId: string | null,
  confirmed: boolean,
): Promise<ActionResult<{ id: string }> | null> {
  if (confirmed || m.status === "cancelled" || m.status === "completed" || !people.length) return null;
  const { data } = await supabase.rpc("meeting_conflicts", {
    p_date: m.meeting_date,
    p_start: m.start_time,
    p_end: m.end_time,
    p_participants: people,
    ...(excludeId ? { p_exclude: excludeId } : {}),
  });
  if (!data?.length) return null;
  const byMeeting = new Map<string, { title: string; time: string; who: string[] }>();
  for (const c of data) {
    const e = byMeeting.get(c.meeting_id) ?? { title: c.title, time: `${c.start_time.slice(0, 5)}–${c.end_time.slice(0, 5)}`, who: [] };
    e.who.push(c.full_name);
    byMeeting.set(c.meeting_id, e);
  }
  const list = [...byMeeting.values()].map((c) => `${c.title} (${c.time}: ${c.who.join(", ")})`).join("; ");
  return {
    ok: false,
    error: `Scheduling conflict: ${list}. Change the time or tick "Schedule anyway".`,
    fieldErrors: { overlap: list },
  };
}

function refresh(id?: string) {
  revalidatePath("/meetings");
  revalidatePath("/overview");
  if (id) revalidatePath(`/meetings/${id}`);
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Only active staff can be invited. */
async function validParticipants(supabase: Supabase, ids: string[]) {
  if (!ids.length) return [];
  const { data } = await supabase.rpc("staff_directory");
  const active = new Set((data ?? []).filter((d) => d.status === "active").map((d) => d.id));
  return ids.filter((id) => active.has(id));
}

export async function createMeeting(
  _prev: ActionResult<{ id: string }> | null,
  fd: FormData,
): Promise<ActionResult<{ id: string }>> {
  const { profile } = await requireSession();
  const parsed = meetingFormSchema.safeParse(readForm(fd));
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };
  const { participants, ...meeting } = parsed.data;

  const supabase = await createClient();
  const invitees = (await validParticipants(supabase, participants)).filter((p) => p !== profile.id);
  const conflict = await overlapWarning(supabase, meeting, [profile.id, ...invitees], null, fd.get("confirm_overlap") === "on");
  if (conflict) return conflict;

  const googleEventId = typeof fd.get("google_event_id") === "string" ? (fd.get("google_event_id") as string).slice(0, 1024) || null : null;
  const { data, error } = await supabase
    .from("meetings")
    .insert({ ...meeting, created_by: profile.id, google_event_id: googleEventId })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: friendlyDbError(error, "The meeting could not be created.") };

  const rows = [profile.id, ...invitees].map((profile_id) => ({ meeting_id: data.id, profile_id }));
  const { error: pErr } = await supabase.from("meeting_participants").insert(rows);
  if (pErr) return { ok: false, error: friendlyDbError(pErr, "The meeting was created but participants could not be added.") };

  refresh(data.id);
  return { ok: true, data: { id: data.id }, message: "Meeting created" };
}

export async function updateMeeting(
  id: string,
  _prev: ActionResult<{ id: string }> | null,
  fd: FormData,
): Promise<ActionResult<{ id: string }>> {
  await requireSession();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid meeting." };
  const parsed = meetingFormSchema.safeParse(readForm(fd));
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };
  const { participants, ...meeting } = parsed.data;

  const supabase = await createClient();
  const { data: current } = await supabase.from("meetings").select("created_by").eq("id", id).maybeSingle();
  if (!current) return { ok: false, error: "Meeting not found." };

  const people = [...new Set([current.created_by, ...(await validParticipants(supabase, participants))])];
  const conflict = await overlapWarning(supabase, meeting, people, id, fd.get("confirm_overlap") === "on");
  if (conflict) return conflict;

  const { data, error } = await supabase.from("meetings").update(meeting).eq("id", id).select("id");
  if (error) return { ok: false, error: friendlyDbError(error, "The meeting could not be saved.") };
  if (!data?.length) return { ok: false, error: "Only the organiser or Management can edit this meeting." };

  // Participant diff (organiser always stays)
  const wanted = new Set([current.created_by, ...(await validParticipants(supabase, participants))]);
  const { data: existing } = await supabase.from("meeting_participants").select("profile_id").eq("meeting_id", id);
  const have = new Set((existing ?? []).map((p) => p.profile_id));
  const add = [...wanted].filter((p) => !have.has(p)).map((profile_id) => ({ meeting_id: id, profile_id }));
  const remove = [...have].filter((p) => !wanted.has(p));
  if (add.length) {
    const { error: aErr } = await supabase.from("meeting_participants").insert(add);
    if (aErr) return { ok: false, error: friendlyDbError(aErr, "Participants could not be added.") };
  }
  if (remove.length) {
    const { error: rErr } = await supabase.from("meeting_participants").delete().eq("meeting_id", id).in("profile_id", remove);
    if (rErr) return { ok: false, error: friendlyDbError(rErr, "Participants could not be removed.") };
  }

  refresh(id);
  return { ok: true, data: { id }, message: "Meeting updated" };
}

export async function setMeetingStatus(id: string, status: string): Promise<ActionResult> {
  await requireSession();
  const s = z.enum(MEETING_STATUSES).safeParse(status);
  if (!z.uuid().safeParse(id).success || !s.success) return { ok: false, error: "Invalid status." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("meetings").update({ status: s.data }).eq("id", id).select("id");
  if (error) return { ok: false, error: friendlyDbError(error, "The status could not be changed.") };
  if (!data?.length) return { ok: false, error: "Only the organiser or Management can change this meeting." };
  refresh(id);
  return { ok: true, message: s.data === "cancelled" ? "Meeting cancelled – participants notified" : "Meeting status updated" };
}

export async function addMeetingNote(id: string, body: string): Promise<ActionResult> {
  const { profile } = await requireSession();
  const text = z.string().trim().min(1, "Write a note first").max(20000, "Note is too long").safeParse(body);
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid meeting." };
  if (!text.success) return { ok: false, error: text.error.issues[0]!.message };
  const supabase = await createClient();
  const { error } = await supabase.from("meeting_notes").insert({ meeting_id: id, body: text.data, author_id: profile.id });
  if (error) return { ok: false, error: friendlyDbError(error, "The note could not be saved.") };
  refresh(id);
  return { ok: true, message: "Meeting notes added" };
}

export async function deleteMeeting(id: string): Promise<ActionResult> {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid meeting." };
  const supabase = await createClient();
  const { data: files } = await supabase.from("meeting_attachments").select("storage_path").eq("meeting_id", id);
  const { error } = await supabase.from("meetings").delete().eq("id", id);
  if (error) return { ok: false, error: friendlyDbError(error, "The meeting could not be deleted.") };
  if (files?.length) await supabase.storage.from("meeting-documents").remove(files.map((f) => f.storage_path));
  refresh();
  redirect("/meetings");
}

/** Is automatic Google Meet generation configured on the server? (boolean only) */
export async function googleMeetAvailable(): Promise<boolean> {
  return loadGoogleConfig() !== null;
}

const meetRequestSchema = z.object({
  title: z.string().trim().min(3, "Add a meeting title first").max(200),
  meeting_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the meeting date first"),
  start_time: z.string().regex(/^\d{2}:\d{2}/, "Choose the start time first"),
  end_time: z.string().regex(/^\d{2}:\d{2}/, "Choose the end time first"),
  description: z.string().max(5000).optional(),
});

/** Creates a Google Calendar event with Meet and returns the link (when configured). */
export async function generateGoogleMeetLink(input: unknown): Promise<ActionResult<{ link: string; eventId: string }>> {
  await requireSession();
  const cfg = loadGoogleConfig(process.env, await getOrgTimezone());
  if (!cfg) return { ok: false, error: "Google Calendar is not connected. Create a link at meet.google.com and paste it here." };
  const parsed = meetRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  if (parsed.data.end_time <= parsed.data.start_time) return { ok: false, error: "End time must be after start time." };
  const res = await createGoogleMeet(cfg, {
    title: parsed.data.title,
    description: parsed.data.description,
    date: parsed.data.meeting_date,
    start: parsed.data.start_time.slice(0, 5),
    end: parsed.data.end_time.slice(0, 5),
    requestId: crypto.randomUUID(),
  });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, data: { link: res.meetLink, eventId: res.eventId }, message: "Google Meet link created" };
}

export async function registerMeetingAttachment(input: unknown): Promise<ActionResult> {
  await requireSession();
  const res = await registerAttachment("meeting", input);
  if (res.ok) refresh((input as { parentId?: string })?.parentId);
  return res;
}

export async function getMeetingAttachmentUrl(attachmentId: string): Promise<ActionResult<{ url: string }>> {
  await requireSession();
  return attachmentDownloadUrl("meeting", attachmentId);
}
