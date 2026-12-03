import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getOrgTimezone, getStaffDirectory } from "@/lib/data/tasks";
import { AnnouncementForm } from "@/components/news/announcement-form";
import { todayIn } from "@/lib/format";

export const metadata = { title: "Edit announcement" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditAnnouncementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { profile } = await requireSuperAdmin();
  const supabase = await createClient();
  const [{ data: a }, { data: targets }, staff, timezone] = await Promise.all([
    supabase.from("announcements").select("*").eq("id", id).maybeSingle(),
    supabase.from("announcement_targets").select("profile_id").eq("announcement_id", id),
    getStaffDirectory(),
    getOrgTimezone(),
  ]);
  if (!a) notFound();
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/news/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to announcement
      </Link>
      <h2 className="text-lg font-semibold">Edit announcement</h2>
      <AnnouncementForm
        announcement={a}
        targetIds={(targets ?? []).map((t) => t.profile_id)}
        staff={staff.filter((s) => s.status === "active" && s.id !== profile.id)}
        today={todayIn(timezone)}
      />
    </div>
  );
}
