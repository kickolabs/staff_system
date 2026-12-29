import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarHeart, Pencil, Users } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { getEvent } from "@/lib/data/events";
import { getOrgTimezone, staffNameMap } from "@/lib/data/tasks";
import { SectionCard } from "@/components/dashboard/section-card";
import { EventCategoryBadge, EventStatusBadge } from "@/components/events/event-badges";
import { DeleteEventButton, EventStatusButtons } from "@/components/events/event-controls";
import { Button } from "@/components/ui/button";
import { formatClock, formatDateTime, formatDay } from "@/lib/format";

export const metadata = { title: "Event" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { isSuperAdmin } = await requireSession();
  const [result, names, timezone] = await Promise.all([getEvent(id), staffNameMap(), getOrgTimezone()]);
  if (!result) notFound(); // missing, or not meant for this person (RLS)
  const { event: e, participantIds } = result;
  const name = (uid: string | null) => (uid ? names.get(uid) ?? "Staff member" : "—");
  const [y, m] = e.event_date.split("-");

  return (
    <div className="mx-auto max-w-[1000px] space-y-4">
      <Link href={`/events?year=${y}&month=${Number(m)}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to events
      </Link>
      <header className="rounded-2xl border bg-card p-5 shadow-soft">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold break-words">{e.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatDay(e.event_date)} · {e.start_time ? `${formatClock(e.start_time)}${e.end_time ? ` – ${formatClock(e.end_time)}` : ""}` : "All day"}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <EventCategoryBadge category={e.category} />
              <EventStatusBadge status={e.status} />
            </div>
          </div>
          {isSuperAdmin && (
            <div className="flex flex-wrap gap-2">
              <EventStatusButtons id={e.id} status={e.status} />
              <Button size="sm" variant="outline" render={<Link href={`/events/${e.id}/edit`} />} nativeButton={false}>
                <Pencil /> Edit
              </Button>
              <DeleteEventButton id={e.id} title={e.title} />
            </div>
          )}
        </div>
      </header>
      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <SectionCard title="Details" icon={CalendarHeart}>
          <dl className="grid gap-x-6 gap-y-3 px-5 py-4 text-sm sm:grid-cols-2">
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted-foreground">Description</dt>
              <dd className="whitespace-pre-wrap">{e.description ?? "—"}</dd>
            </div>
            {[
              ["Location", e.location ?? "—"],
              ["Assigned Employee", name(e.assigned_to)],
              ["Created By", name(e.created_by)],
              ["Last Updated", formatDateTime(e.updated_at, timezone)],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="font-medium text-heading">{v}</dd>
              </div>
            ))}
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted-foreground">Remarks</dt>
              <dd className="whitespace-pre-wrap">{e.remarks ?? "—"}</dd>
            </div>
          </dl>
        </SectionCard>
        <SectionCard title="Participants" icon={Users}>
          {e.audience === "all" ? (
            <p className="px-5 py-4 text-sm">All staff</p>
          ) : (
            <ul className="divide-y">
              {participantIds.map((pid) => (
                <li key={pid} className="px-5 py-2.5 text-sm font-medium text-heading">{name(pid)}</li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
