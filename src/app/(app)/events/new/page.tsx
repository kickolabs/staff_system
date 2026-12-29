import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { getOrgTimezone, getStaffDirectory } from "@/lib/data/tasks";
import { EventForm } from "@/components/events/event-form";
import { todayIn } from "@/lib/format";

export const metadata = { title: "New event" };

export default async function NewEventPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { profile } = await requireSuperAdmin();
  const { date } = await searchParams;
  const [staff, tz] = await Promise.all([getStaffDirectory(), getOrgTimezone()]);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/events" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to events
      </Link>
      <h2 className="text-lg font-semibold">New event</h2>
      <EventForm
        staff={staff.filter((s) => s.status === "active" && s.id !== profile.id)}
        defaultDate={date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayIn(tz)}
      />
    </div>
  );
}
