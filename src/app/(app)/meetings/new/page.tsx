import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { getOrgTimezone, getStaffDirectory } from "@/lib/data/tasks";
import { MeetingForm } from "@/components/meetings/meeting-form";
import { todayIn } from "@/lib/format";

export const metadata = { title: "New meeting" };

export default async function NewMeetingPage() {
  const { profile } = await requireSession();
  const [staff, timezone] = await Promise.all([getStaffDirectory(), getOrgTimezone()]);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/meetings" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to meetings
      </Link>
      <h2 className="text-lg font-semibold">New meeting</h2>
      <MeetingForm
        mode="create"
        staff={staff.filter((s) => s.status === "active")}
        currentUserId={profile.id}
        today={todayIn(timezone)}
      />
    </div>
  );
}
