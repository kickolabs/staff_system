import Link from "next/link";
import { CalendarDays, Clock, MapPin, Plus, Search, Users, Video } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { listMeetings, MEETINGS_PAGE_SIZE, type MeetingView } from "@/lib/data/meetings";
import { staffNameMap } from "@/lib/data/tasks";
import { MeetingStatusBadge } from "@/components/meetings/meeting-status-badge";
import { Pagination } from "@/components/shared/pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatClock, formatDay } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Meetings" };

const VIEWS: { key: MeetingView; label: string }[] = [
  { key: "upcoming", label: "Upcoming" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
  { key: "all", label: "All" },
];

export default async function MeetingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { isSuperAdmin } = await requireSession();
  const sp = await searchParams;
  const view = (VIEWS.some((v) => v.key === sp.view) ? sp.view : "upcoming") as MeetingView;
  const q = sp.q?.trim().slice(0, 100) || null;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  const supabase = await createClient();
  const { data: today } = await supabase.rpc("org_today");
  const [{ meetings, total }, names] = await Promise.all([listMeetings(view, q, page, today as string), staffNameMap()]);

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Meetings</h2>
          <p className="text-sm text-muted-foreground">
            {isSuperAdmin ? "All organisation meetings." : "Meetings you organise or are invited to."}
          </p>
        </div>
        <Button render={<Link href="/meetings/new" />} nativeButton={false} className="bg-brand-gradient text-white hover:opacity-95">
          <Plus /> New meeting
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Meeting views" className="flex gap-1">
          {VIEWS.map((v) => (
            <Link
              key={v.key}
              href={`/meetings?view=${v.key}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
              aria-current={view === v.key ? "page" : undefined}
              className={cn(
                "inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium",
                view === v.key ? "bg-brand-gradient border-transparent text-white" : "bg-card hover:bg-muted",
              )}
            >
              {v.label}
            </Link>
          ))}
        </nav>
        <form method="get" action="/meetings" role="search" className="relative w-full sm:w-72">
          <input type="hidden" name="view" value={view} />
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q ?? ""} placeholder="Search meetings…" className="h-9 pl-8" aria-label="Search meetings" />
        </form>
      </div>

      {meetings.length === 0 ? (
        <div className="rounded-2xl border bg-card px-6 py-14 text-center shadow-soft">
          <CalendarDays className="mx-auto size-8 text-muted-foreground/60" />
          <p className="mt-3 text-sm font-medium text-heading">No {view === "all" ? "" : view} meetings</p>
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {meetings.map((m) => (
            <li key={m.id}>
              <Link
                href={`/meetings/${m.id}`}
                className="flex h-full gap-4 rounded-2xl border bg-card p-4 shadow-soft transition-all hover:-translate-y-0.5 hover:border-ring/60 hover:shadow-md"
              >
                <span className="flex size-14 shrink-0 flex-col items-center justify-center rounded-xl bg-accent text-accent-foreground">
                  <span className="text-lg leading-none font-semibold">{m.meeting_date.slice(8, 10)}</span>
                  <span className="text-[10px] uppercase">{formatDay(m.meeting_date).slice(3, 6)}</span>
                </span>
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-medium text-heading">{m.title}</span>
                    <MeetingStatusBadge status={m.status} />
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Clock className="size-3.5" /> {formatDay(m.meeting_date)} · {formatClock(m.start_time)} – {formatClock(m.end_time)}
                  </span>
                  {(m.location || m.meeting_link) && (
                    <span className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                      {m.meeting_link ? <Video className="size-3.5" /> : <MapPin className="size-3.5" />}
                      {m.location ?? "Online meeting"}
                    </span>
                  )}
                  <span className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                    <Users className="size-3.5" />
                    {m.meeting_participants.map((p) => names.get(p.profile_id) ?? "Staff").join(", ") || "No participants"}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} pageSize={MEETINGS_PAGE_SIZE} total={total} params={{ view, ...(q ? { q } : {}) }} basePath="/meetings" />
    </div>
  );
}
