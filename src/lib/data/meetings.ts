import "server-only";

import { createClient } from "@/lib/supabase/server";

/** Meeting queries (RLS: Management sees all; staff see meetings they organise or attend). */

export type MeetingView = "upcoming" | "completed" | "cancelled" | "all";
export const MEETINGS_PAGE_SIZE = 20;

function sanitize(v: string) {
  return v.replace(/[%_*,()\\"'.:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
}

export async function listMeetings(view: MeetingView, q: string | null, page: number, today: string) {
  const supabase = await createClient();
  let query = supabase
    .from("meetings")
    .select("id, title, meeting_date, start_time, end_time, location, meeting_link, status, created_by, meeting_participants(profile_id)", {
      count: "exact",
    });

  if (view === "upcoming") query = query.gte("meeting_date", today).in("status", ["scheduled", "in_progress"]);
  if (view === "completed") query = query.or(`status.eq.completed,and(meeting_date.lt.${today},status.neq.cancelled)`);
  if (view === "cancelled") query = query.eq("status", "cancelled");
  const s = q ? sanitize(q) : "";
  if (s) query = query.or(`title.ilike.%${s}%,description.ilike.%${s}%,location.ilike.%${s}%`);

  const ascending = view === "upcoming";
  const start = (page - 1) * MEETINGS_PAGE_SIZE;
  const { data, error, count } = await query
    .order("meeting_date", { ascending })
    .order("start_time", { ascending })
    .range(start, start + MEETINGS_PAGE_SIZE - 1);
  if (error) throw new Error(`Could not load meetings: ${error.message}`);
  return { meetings: data ?? [], total: count ?? 0 };
}

export async function getMeeting(id: string) {
  const supabase = await createClient();
  const { data: meeting, error } = await supabase.from("meetings").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load meeting: ${error.message}`);
  if (!meeting) return null;
  const [participants, notes, attachments] = await Promise.all([
    supabase.from("meeting_participants").select("profile_id, added_by, created_at").eq("meeting_id", id),
    supabase.from("meeting_notes").select("id, body, author_id, created_at").eq("meeting_id", id).order("created_at", { ascending: false }),
    supabase
      .from("meeting_attachments")
      .select("id, file_name, mime_type, size_bytes, uploaded_by, created_at")
      .eq("meeting_id", id)
      .order("created_at", { ascending: false }),
  ]);
  return {
    meeting,
    participants: participants.data ?? [],
    notes: notes.data ?? [],
    attachments: attachments.data ?? [],
  };
}
