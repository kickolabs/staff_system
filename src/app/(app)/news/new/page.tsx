import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { getOrgTimezone, getStaffDirectory } from "@/lib/data/tasks";
import { AnnouncementForm } from "@/components/news/announcement-form";
import { todayIn } from "@/lib/format";

export const metadata = { title: "New announcement" };

export default async function NewAnnouncementPage() {
  const { profile } = await requireSuperAdmin();
  const [staff, timezone] = await Promise.all([getStaffDirectory(), getOrgTimezone()]);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/news" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to staff news
      </Link>
      <h2 className="text-lg font-semibold">New announcement</h2>
      <AnnouncementForm staff={staff.filter((s) => s.status === "active" && s.id !== profile.id)} today={todayIn(timezone)} />
    </div>
  );
}
