import Link from "next/link";
import { Megaphone, Plus, Users } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getOrgTimezone } from "@/lib/data/tasks";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Staff News" };

const ADMIN_TABS = [
  { key: "published", label: "Published" },
  { key: "scheduled", label: "Scheduled" },
  { key: "draft", label: "Drafts" },
  { key: "archived", label: "Archived" },
] as const;

export default async function NewsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { profile, isSuperAdmin } = await requireSession();
  const { tab: rawTab } = await searchParams;
  const tab = ADMIN_TABS.some((t) => t.key === rawTab) ? (rawTab as (typeof ADMIN_TABS)[number]["key"]) : "published";
  const supabase = await createClient();
  const timezone = await getOrgTimezone();
  const now = new Date().toISOString();

  let q = supabase
    .from("announcements")
    .select("id, title, body, status, audience, publish_at, published_at, created_at")
    .order("publish_at", { ascending: false })
    .limit(100);
  if (isSuperAdmin) {
    if (tab === "published") q = q.eq("status", "published").lte("publish_at", now);
    if (tab === "scheduled") q = q.eq("status", "published").gt("publish_at", now);
    if (tab === "draft") q = q.eq("status", "draft");
    if (tab === "archived") q = q.eq("status", "archived");
  }
  // Employees: RLS returns only published announcements meant for them whose date has come.
  const [{ data: items, error }, { data: reads }] = await Promise.all([
    q,
    supabase.from("announcement_reads").select("announcement_id").eq("profile_id", profile.id),
  ]);
  if (error) throw new Error(`Could not load announcements: ${error.message}`);
  const read = new Set((reads ?? []).map((r) => r.announcement_id));

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Staff news & announcements</h2>
          <p className="text-sm text-muted-foreground">{isSuperAdmin ? "Publish news to all staff or selected people." : "Announcements from Management."}</p>
        </div>
        {isSuperAdmin && (
          <Button render={<Link href="/news/new" />} nativeButton={false} className="bg-brand-gradient text-white hover:opacity-95">
            <Plus /> New announcement
          </Button>
        )}
      </div>

      {isSuperAdmin && (
        <nav aria-label="Announcement status" className="flex gap-1">
          {ADMIN_TABS.map((t) => (
            <Link
              key={t.key}
              href={`/news?tab=${t.key}`}
              aria-current={tab === t.key ? "page" : undefined}
              className={cn("inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium", tab === t.key ? "bg-brand-gradient border-transparent text-white" : "bg-card hover:bg-muted")}
            >
              {t.label}
            </Link>
          ))}
        </nav>
      )}

      {!items?.length ? (
        <div className="rounded-2xl border bg-card px-6 py-14 text-center shadow-soft">
          <Megaphone className="mx-auto size-8 text-muted-foreground/60" />
          <p className="mt-3 text-sm text-muted-foreground">No announcements here yet.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((a) => {
            const unread = !isSuperAdmin && !read.has(a.id);
            return (
              <li key={a.id}>
                <Link
                  href={`/news/${a.id}`}
                  className={cn("block rounded-2xl border bg-card p-5 shadow-soft transition-all hover:-translate-y-0.5 hover:border-ring/60", unread && "border-ring/50")}
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-semibold text-heading">{a.title}</h3>
                    {unread && <span className="bg-brand-gradient rounded-full px-2 py-0.5 text-[10px] font-semibold text-white">New</span>}
                  </div>
                  <p className="mt-1 line-clamp-3 text-sm whitespace-pre-line text-muted-foreground">{a.body}</p>
                  <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                    {a.status === "draft" ? "Draft" : `Published ${formatDate(a.publish_at, timezone)}`}
                    {isSuperAdmin && a.audience === "selected" && (
                      <span className="inline-flex items-center gap-1"><Users className="size-3" /> Selected people</span>
                    )}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
