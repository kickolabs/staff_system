import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, FileText, NotebookPen, Paperclip, Pencil, Users, Video } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { getMeeting } from "@/lib/data/meetings";
import { getOrgTimezone, staffNameMap } from "@/lib/data/tasks";
import { SectionCard } from "@/components/dashboard/section-card";
import { MeetingStatusBadge } from "@/components/meetings/meeting-status-badge";
import { AddMeetingNote, DeleteMeetingButton, MeetingStatusButtons } from "@/components/meetings/meeting-actions";
import { AttachmentManager } from "@/components/shared/attachment-manager";
import { Button } from "@/components/ui/button";
import { formatClock, formatDateTime, formatDay } from "@/lib/format";
import { getMeetingAttachmentUrl } from "../actions";
import { MEETING_PLATFORM_LABEL, type MeetingPlatform } from "@/lib/validation/meeting";

export const metadata = { title: "Meeting" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { profile, isSuperAdmin } = await requireSession();
  const [result, names, timezone] = await Promise.all([getMeeting(id), staffNameMap(), getOrgTimezone()]);
  if (!result) notFound(); // not found, or not a participant (RLS)
  const { meeting: m, participants, notes, attachments } = result;
  const name = (uid: string | null) => (uid ? names.get(uid) ?? "Staff member" : "System");
  const canManage = isSuperAdmin || m.created_by === profile.id;

  return (
    <div className="mx-auto max-w-[1100px] space-y-4">
      <Link href="/meetings" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to meetings
      </Link>

      <header className="rounded-2xl border bg-card p-5 shadow-soft">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold break-words">{m.title}</h2>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <CalendarDays className="size-4" /> {formatDay(m.meeting_date)} · {formatClock(m.start_time)} – {formatClock(m.end_time)}
              <MeetingStatusBadge status={m.status} />
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Platform: {MEETING_PLATFORM_LABEL[m.platform as MeetingPlatform] ?? m.platform}</p>
            {m.meeting_link && m.status !== "cancelled" && m.status !== "completed" && (
              <Button size="sm" className="bg-brand-gradient mt-3 text-white hover:opacity-95" render={<a href={m.meeting_link} target="_blank" rel="noopener noreferrer" />} nativeButton={false}>
                <Video /> Join Meeting
              </Button>
            )}
          </div>
          {canManage && (
            <div className="flex flex-wrap gap-2">
              <MeetingStatusButtons id={m.id} status={m.status} />
              <Button size="sm" variant="outline" render={<Link href={`/meetings/${m.id}/edit`} />} nativeButton={false}>
                <Pencil /> Edit
              </Button>
              {isSuperAdmin && <DeleteMeetingButton id={m.id} title={m.title} />}
            </div>
          )}
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <SectionCard title="Details" icon={FileText}>
            <dl className="grid gap-x-6 gap-y-3 px-5 py-4 text-sm sm:grid-cols-2">
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted-foreground">Description</dt>
                <dd className="whitespace-pre-wrap">{m.description ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Location</dt>
                <dd className="font-medium text-heading">{m.location ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Meeting Link</dt>
                <dd>
                  {m.meeting_link ? (
                    <a href={m.meeting_link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium break-all text-accent-foreground hover:underline">
                      <Video className="size-3.5 shrink-0" /> Join meeting
                    </a>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Created By</dt>
                <dd className="font-medium text-heading">{name(m.created_by)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Last Updated</dt>
                <dd className="font-medium text-heading">{formatDateTime(m.updated_at, timezone)}</dd>
              </div>
            </dl>
          </SectionCard>

          <SectionCard title="Meeting notes" icon={NotebookPen}>
            <div className="space-y-4 px-5 py-4">
              {notes.length === 0 ? (
                <p className="text-sm text-muted-foreground">No notes yet.</p>
              ) : (
                <ol className="space-y-3">
                  {notes.map((n) => (
                    <li key={n.id} className="rounded-xl border p-4">
                      <p className="mb-1.5 text-xs text-muted-foreground">
                        <span className="font-medium text-heading">{name(n.author_id)}</span> · {formatDateTime(n.created_at, timezone)}
                      </p>
                      <p className="text-sm whitespace-pre-wrap">{n.body}</p>
                    </li>
                  ))}
                </ol>
              )}
              <AddMeetingNote id={m.id} />
            </div>
          </SectionCard>

          <SectionCard title="Meeting documents" icon={Paperclip}>
            <div className="px-5 py-4">
              <AttachmentManager
                kind="meeting"
                parentId={m.id}
                attachments={attachments}
                names={Object.fromEntries(names)}
                timezone={timezone}
                canUpload
                getUrl={getMeetingAttachmentUrl}
                uploadLabel="Upload document"
                emptyText="No documents."
              />
            </div>
          </SectionCard>
        </div>

        <aside>
          <SectionCard title={`Participants (${participants.length})`} icon={Users}>
            <ul className="divide-y">
              {participants.map((p) => (
                <li key={p.profile_id} className="flex items-center justify-between px-5 py-2.5 text-sm">
                  <span className="font-medium text-heading">{name(p.profile_id)}</span>
                  {p.profile_id === m.created_by && <span className="text-xs text-muted-foreground">Organiser</span>}
                </li>
              ))}
            </ul>
          </SectionCard>
        </aside>
      </div>
    </div>
  );
}
