import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCheck, Pencil } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getOrgTimezone, getStaffDirectory } from "@/lib/data/tasks";
import { SectionCard } from "@/components/dashboard/section-card";
import { AnnouncementStatusButtons } from "@/components/news/announcement-status";
import { Button } from "@/components/ui/button";
import { formatDate, formatDateTime } from "@/lib/format";

export const metadata = { title: "Announcement" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AnnouncementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { profile, isSuperAdmin } = await requireSession();
  const supabase = await createClient();
  const [{ data: a }, timezone] = await Promise.all([supabase.from("announcements").select("*").eq("id", id).maybeSingle(), getOrgTimezone()]);
  if (!a) notFound(); // missing, or not visible to this person yet (RLS)

  if (!isSuperAdmin) {
    // Opening it marks it as read (clears the "New" badge).
    await supabase.from("announcement_reads").upsert({ announcement_id: id, profile_id: profile.id }, { ignoreDuplicates: true });
  }

  let readers: { name: string; at: string }[] = [];
  let audienceSize = 0;
  if (isSuperAdmin) {
    const [{ data: reads }, { data: targets }, directory] = await Promise.all([
      supabase.from("announcement_reads").select("profile_id, read_at").eq("announcement_id", id).order("read_at"),
      supabase.from("announcement_targets").select("profile_id").eq("announcement_id", id),
      getStaffDirectory(),
    ]);
    const names = new Map(directory.map((d) => [d.id, d.full_name]));
    readers = (reads ?? []).map((r) => ({ name: names.get(r.profile_id) ?? "Staff", at: r.read_at }));
    audienceSize = a.audience === "all" ? directory.filter((d) => d.status === "active" && d.id !== a.created_by).length : (targets ?? []).length;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/news" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to staff news
      </Link>
      <article className="overflow-hidden rounded-2xl border bg-card shadow-soft">
        <div className="bg-brand-gradient h-1" />
        <div className="p-6">
          <p className="text-xs text-muted-foreground">
            {a.status === "draft" ? "Draft" : a.status === "archived" ? "Archived" : `Published ${formatDate(a.publish_at, timezone)}`}
            {isSuperAdmin && ` · ${a.audience === "all" ? "Organisation-wide" : "Selected people"}`}
          </p>
          <h2 className="mt-1 text-xl font-semibold">{a.title}</h2>
          <div className="mt-4 text-sm leading-relaxed whitespace-pre-wrap">{a.body}</div>
          {isSuperAdmin && (
            <div className="mt-6 flex flex-wrap gap-2 border-t pt-4">
              <Button size="sm" variant="outline" render={<Link href={`/news/${a.id}/edit`} />} nativeButton={false}>
                <Pencil /> Edit
              </Button>
              <AnnouncementStatusButtons id={a.id} status={a.status} />
            </div>
          )}
        </div>
      </article>

      {isSuperAdmin && a.status !== "draft" && (
        <SectionCard title={`Read by ${readers.length} of ${audienceSize}`} icon={CheckCheck}>
          {readers.length === 0 ? (
            <p className="px-5 py-6 text-sm text-muted-foreground">Nobody has opened it yet.</p>
          ) : (
            <ul className="divide-y">
              {readers.map((r) => (
                <li key={r.name + r.at} className="flex justify-between px-5 py-2.5 text-sm">
                  <span className="font-medium text-heading">{r.name}</span>
                  <span className="text-xs text-muted-foreground">{formatDateTime(r.at, timezone)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      )}
    </div>
  );
}
