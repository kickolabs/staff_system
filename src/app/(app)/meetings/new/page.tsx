import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { getOrgTimezone, getStaffDirectory } from "@/lib/data/tasks";
import { MeetingForm } from "@/components/meetings/meeting-form";
import { loadGoogleConfig } from "@/lib/google-meet";
import { todayIn } from "@/lib/format";

export const metadata = { title: "New meeting" };

export default async function NewMeetingPage({ searchParams }: { searchParams: Promise<{ date?: string; start?: string; from?: string }> }) {
  const { profile } = await requireSession();
  const sp = await searchParams;
  const [staff, timezone] = await Promise.all([getStaffDirectory(), getOrgTimezone()]);
  const today = todayIn(timezone);
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const start = sp.start && /^([01]\d|2[0-3]):[0-5]\d$/.test(sp.start) ? sp.start : undefined;
  const back = sp.from === "calendar" ? `/calendar?date=${date}` : "/meetings";
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={back} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to {sp.from === "calendar" ? "calendar" : "meetings"}
      </Link>
      <h2 className="text-lg font-semibold">New meeting</h2>
      <MeetingForm
        mode="create"
        staff={staff.filter((s) => s.status === "active")}
        currentUserId={profile.id}
        today={date}
        defaultStart={start}
        googleReady={loadGoogleConfig() !== null}
      />
    </div>
  );
}
