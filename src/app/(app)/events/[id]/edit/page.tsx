import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { getEvent } from "@/lib/data/events";
import { getStaffDirectory } from "@/lib/data/tasks";
import { EventForm } from "@/components/events/event-form";

export const metadata = { title: "Edit event" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { profile } = await requireSuperAdmin();
  const [result, staff] = await Promise.all([getEvent(id), getStaffDirectory()]);
  if (!result) notFound();
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/events/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to event
      </Link>
      <h2 className="text-lg font-semibold">Edit event</h2>
      <EventForm
        event={result.event}
        participantIds={result.participantIds}
        staff={staff.filter((s) => s.status === "active" && s.id !== profile.id)}
        defaultDate={result.event.event_date}
      />
    </div>
  );
}
