import "server-only";

import { createClient } from "@/lib/supabase/server";
import { B2B_PAGE_SIZE, type PartnerFilters } from "@/lib/validation/b2b";

/** B2B partner queries (RLS: Management sees all; employees see partners assigned to / created by them). */

function sanitize(v: string) {
  return v.replace(/[%_*,()\\"'.:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
}

function addDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function listPartners(f: PartnerFilters, today: string) {
  const supabase = await createClient();

  const build = (withStatus: boolean) => {
    let q = supabase
      .from("b2b_partners")
      .select(
        "id, company_name, contact_person, contact_number, email, country, partner_type, assigned_to, mou_status, business_status, follow_up_date, updated_at",
        { count: "exact" },
      );
    if (withStatus && f.status !== "all") q = q.eq("business_status", f.status);
    if (f.employee) q = q.eq("assigned_to", f.employee);
    if (f.mou) q = q.eq("mou_status", f.mou);
    const country = f.country ? sanitize(f.country) : "";
    if (country) q = q.ilike("country", `%${country}%`);
    const type = f.type ? sanitize(f.type) : "";
    if (type) q = q.ilike("partner_type", `%${type}%`);
    if (f.followUp === "overdue") q = q.lt("follow_up_date", today).not("business_status", "eq", "closed");
    if (f.followUp === "week") q = q.gte("follow_up_date", today).lte("follow_up_date", addDays(today, 7));
    const s = f.q ? sanitize(f.q) : "";
    if (s) q = q.or(`company_name.ilike.%${s}%,contact_person.ilike.%${s}%,email.ilike.%${s}%,country.ilike.%${s}%`);
    return q;
  };

  const start = (f.page - 1) * B2B_PAGE_SIZE;
  const [pageRes, countRes] = await Promise.all([
    build(true)
      .order("follow_up_date", { ascending: true, nullsFirst: false })
      .order("company_name")
      .range(start, start + B2B_PAGE_SIZE - 1),
    build(false).limit(20000),
  ]);
  if (pageRes.error) throw new Error(`Could not load partners: ${pageRes.error.message}`);
  if (countRes.error) throw new Error(`Could not load partner counts: ${countRes.error.message}`);

  const counts: Record<string, number> = { all: 0 };
  for (const p of countRes.data ?? []) {
    counts[p.business_status] = (counts[p.business_status] ?? 0) + 1;
    counts.all!++;
  }
  return { partners: pageRes.data ?? [], total: pageRes.count ?? 0, counts };
}

export async function getPartner(id: string) {
  const supabase = await createClient();
  const { data: partner, error } = await supabase.from("b2b_partners").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load partner: ${error.message}`);
  if (!partner) return null;
  const [activity, attachments] = await Promise.all([
    supabase.from("b2b_activity_logs").select("id, action, actor_id, details, created_at").eq("partner_id", id).order("created_at", { ascending: false }).limit(100),
    supabase
      .from("b2b_attachments")
      .select("id, file_name, mime_type, size_bytes, uploaded_by, created_at")
      .eq("partner_id", id)
      .order("created_at", { ascending: false }),
  ]);
  return { partner, activity: activity.data ?? [], attachments: attachments.data ?? [] };
}
