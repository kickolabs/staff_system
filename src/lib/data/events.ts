import "server-only";

import { createClient } from "@/lib/supabase/server";
import { avatarUrls } from "@/lib/data/staff";
import type { EventCategory } from "@/lib/validation/event";

/** Events in a month (RLS: Management sees all; staff see events meant for them). */
export async function listEvents(year: number, month: number, category: EventCategory | null) {
  const supabase = await createClient();
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  let q = supabase
    .from("company_events")
    .select("id, title, category, event_date, start_time, end_time, location, status, assigned_to, audience")
    .gte("event_date", first)
    .lt("event_date", next)
    .order("event_date")
    .order("start_time", { nullsFirst: true });
  if (category) q = q.eq("category", category);
  const { data, error } = await q;
  if (error) throw new Error(`Could not load events: ${error.message}`);
  return data ?? [];
}

/** Birthdays of active staff (name, photo, day/month only) with signed photo URLs. */
export async function getBirthdays() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("staff_birthdays");
  if (error) throw new Error(`Could not load birthdays: ${error.message}`);
  const rows = data ?? [];
  const urls = await avatarUrls(rows.map((r) => r.avatar_path));
  return rows.map((r) => ({ ...r, avatarUrl: r.avatar_path ? urls.get(r.avatar_path) ?? null : null }));
}

export async function getEvent(id: string) {
  const supabase = await createClient();
  const { data: event, error } = await supabase.from("company_events").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load event: ${error.message}`);
  if (!event) return null;
  const { data: participants } = await supabase.from("event_participants").select("profile_id").eq("event_id", id);
  return { event, participantIds: (participants ?? []).map((p) => p.profile_id) };
}
