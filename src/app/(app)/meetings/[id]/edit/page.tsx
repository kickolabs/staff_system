import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { getMeeting } from "@/lib/data/meetings";
import { getOrgTimezone, getStaffDirectory } from "@/lib/data/tasks";
import { MeetingForm } from "@/components/meetings/meeting-form";
import { todayIn } from "@/lib/format";
import { loadGoogleConfig } from "@/lib/google-meet";

export const metadata = { title: "Edit meeting" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditMeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { profile, isSuperAdmin } = await requireSession();
  const result = await getMeeting(id);
  if (!result) notFound();
  if (!isSuperAdmin && result.meeting.created_by !== profile.id) redirect(`/meetings/${id}`);
  const [staff, timezone] = await Promise.all([getStaffDirectory(), getOrgTimezone()]);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/meetings/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to meeting
      </Link>
      <h2 className="text-lg font-semibold">Edit meeting</h2>
      <MeetingForm
        mode="edit"
        meeting={result.meeting}
        participantIds={result.participants.map((p) => p.profile_id)}
        staff={staff.filter((s) => s.status === "active")}
        currentUserId={profile.id}
        today={todayIn(timezone)}
        googleReady={loadGoogleConfig() !== null}
      />
    </div>
  );
}
