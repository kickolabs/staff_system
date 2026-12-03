import "server-only";

import { createClient } from "@/lib/supabase/server";

/** Short-lived signed URLs for profile photos (private "avatars" bucket). */
export async function avatarUrls(paths: (string | null)[]): Promise<Map<string, string>> {
  const list = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  if (!list.length) return new Map();
  const supabase = await createClient();
  const { data } = await supabase.storage.from("avatars").createSignedUrls(list, 60 * 60);
  return new Map((data ?? []).flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl]] : [])));
}

/** Management only (RLS): all staff profiles. */
export async function listStaff() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("*").order("role", { ascending: false }).order("full_name");
  if (error) throw new Error(`Could not load staff: ${error.message}`);
  return data ?? [];
}

export async function getStaffMember(id: string) {
  const supabase = await createClient();
  const { data: profile, error } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load staff member: ${error.message}`);
  if (!profile) return null;
  const [activityRes, countsRes, auditRes] = await Promise.all([
    supabase
      .from("notification_events")
      .select("id, event_type, category, title, link, created_at")
      .eq("actor_id", id)
      .order("created_at", { ascending: false })
      .limit(15),
    supabase.rpc("task_status_counts"),
    supabase
      .from("audit_logs")
      .select("id, action, actor_id, old_data, new_data, created_at")
      .eq("table_name", "profiles")
      .eq("record_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  const counts: Record<string, number> = { total: 0 };
  for (const r of countsRes.data ?? []) {
    if (r.assigned_to !== id) continue;
    counts[r.status] = (counts[r.status] ?? 0) + Number(r.total);
    counts.total! += Number(r.total);
  }
  return { profile, activity: activityRes.data ?? [], taskCounts: counts, audit: auditRes.data ?? [] };
}
