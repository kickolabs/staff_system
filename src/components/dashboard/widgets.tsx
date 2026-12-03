import Link from "next/link";
import { Clock, CalendarDays, Megaphone, Circle } from "lucide-react";
import { TaskStatusBadge, FinanceStatusBadge } from "@/components/shared/status-badge";
import { EmptyRow } from "./section-card";
import { TASK_STATUSES, TASK_STATUS_META, TASK_ACTIVITY_LABEL, humanize, type TaskStatus, type FinanceStatus } from "@/lib/constants";
import { formatDate, formatINR, formatRelative, formatTime } from "@/lib/format";
import type { StatusCounts } from "@/lib/data/dashboard";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Task status breakdown – each count links to the filtered task list
// ---------------------------------------------------------------------------
export function TaskStatusBreakdown({ counts, employeeId }: { counts: StatusCounts; employeeId?: string }) {
  const base = employeeId ? `/tasks?employee=${employeeId}&` : "/tasks?";
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {TASK_STATUSES.map((s) => (
        <Link
          key={s}
          href={`${base}status=${s}`}
          className="rounded-lg border bg-background px-1 py-2 text-center transition-colors hover:border-ring/60 hover:bg-accent/40"
        >
          <span className="block text-lg leading-tight font-semibold text-heading tabular-nums">{counts[s]}</span>
          <span className="flex items-center justify-center gap-1 text-[10px] text-muted-foreground">
            <span className={cn("size-1.5 rounded-full", TASK_STATUS_META[s].dot)} aria-hidden />
            <span className="truncate">{TASK_STATUS_META[s].label}</span>
          </span>
        </Link>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Attendance times for one day
// ---------------------------------------------------------------------------
type AttendanceTimesRow = {
  check_in_at: string | null;
  lunch_out_at: string | null;
  lunch_in_at: string | null;
  check_out_at: string | null;
} | null;

export function AttendanceTimes({ row, timezone }: { row: AttendanceTimesRow; timezone: string }) {
  const items: [string, string | null | undefined][] = [
    ["Check-in", row?.check_in_at],
    ["Lunch Out", row?.lunch_out_at],
    ["Lunch In", row?.lunch_in_at],
    ["Check-out", row?.check_out_at],
  ];
  return (
    <dl className="grid grid-cols-4 gap-1.5">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-lg border bg-background px-2 py-1.5 text-center">
          <dt className="text-[10px] text-muted-foreground">{label}</dt>
          <dd className={cn("text-xs font-medium tabular-nums", value ? "text-heading" : "text-muted-foreground/60")}>
            {value ? formatTime(value, timezone) : "—"}
          </dd>
        </div>
      ))}
    </dl>
  );
}

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------
export function MeetingList({
  meetings,
}: {
  meetings: { id: string; title: string; meeting_date: string; start_time: string; end_time: string; location: string | null }[];
}) {
  if (!meetings.length) return <EmptyRow>No upcoming meetings.</EmptyRow>;
  return (
    <ul className="divide-y">
      {meetings.map((m) => (
        <li key={m.id}>
          <Link href={`/meetings/${m.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/60">
            <span className="flex size-10 shrink-0 flex-col items-center justify-center rounded-lg bg-accent text-accent-foreground">
              <span className="text-sm leading-none font-semibold">{m.meeting_date.slice(8, 10)}</span>
              <span className="text-[9px] uppercase">{formatDate(`${m.meeting_date}T12:00:00Z`, "UTC").slice(3, 6)}</span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-heading">{m.title}</span>
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="size-3" />
                {fmtClock(m.start_time)} – {fmtClock(m.end_time)}
                {m.location && <span className="truncate">· {m.location}</span>}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** "14:30:00" → "02:30 PM" (meeting times are stored as local wall-clock times). */
function fmtClock(t: string) {
  const [h, m] = t.split(":").map(Number);
  const hh = ((h! + 11) % 12) + 1;
  return `${String(hh).padStart(2, "0")}:${String(m).padStart(2, "0")} ${h! < 12 ? "AM" : "PM"}`;
}

export function FinanceList({
  records,
  timezone,
  showEmployee,
}: {
  records: {
    id: string;
    description: string;
    amount: number;
    status: FinanceStatus;
    transaction_date: string;
    employee?: { full_name: string } | null;
  }[];
  timezone: string;
  showEmployee?: boolean;
}) {
  if (!records.length) return <EmptyRow>No financial records yet.</EmptyRow>;
  return (
    <ul className="divide-y">
      {records.map((r) => (
        <li key={r.id}>
          <Link href={`/finance/${r.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/60">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-heading">{r.description}</span>
              <span className="text-xs text-muted-foreground">
                {showEmployee && r.employee ? `${r.employee.full_name} · ` : ""}
                {formatDate(`${r.transaction_date}T12:00:00Z`, timezone)}
              </span>
            </span>
            <span className="text-right">
              <span className="block text-sm font-medium text-heading tabular-nums">{formatINR(Number(r.amount))}</span>
              <FinanceStatusBadge status={r.status} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function AnnouncementList({
  announcements,
  timezone,
}: {
  announcements: { id: string; title: string; body: string; published_at: string | null; unread?: boolean }[];
  timezone: string;
}) {
  if (!announcements.length) return <EmptyRow>No announcements yet.</EmptyRow>;
  return (
    <ul className="divide-y">
      {announcements.map((a) => (
        <li key={a.id}>
          <Link href={`/news/${a.id}`} className="flex gap-3 px-5 py-3 hover:bg-muted/60">
            <Megaphone className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="truncate text-sm font-medium text-heading">{a.title}</span>
                {a.unread && (
                  <span className="bg-brand-gradient rounded-full px-1.5 py-px text-[10px] font-semibold text-white">New</span>
                )}
              </span>
              <span className="line-clamp-2 text-xs text-muted-foreground">{a.body}</span>
              {a.published_at && (
                <span className="mt-0.5 block text-[11px] text-muted-foreground">{formatDate(a.published_at, timezone)}</span>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function TaskUpdateList({
  updates,
  timezone,
}: {
  updates: {
    id: string;
    action: string;
    from_status: TaskStatus | null;
    to_status: TaskStatus | null;
    created_at: string;
    task: { id: string; title: string } | null;
    actor: { full_name: string } | null;
  }[];
  timezone: string;
}) {
  if (!updates.length) return <EmptyRow>No task activity yet.</EmptyRow>;
  return (
    <ul className="divide-y">
      {updates.map((u) => (
        <li key={u.id}>
          <Link href={u.task ? `/tasks/${u.task.id}` : "/tasks"} className="block px-5 py-3 hover:bg-muted/60">
            <p className="text-sm">
              <span className="font-medium text-heading">{u.actor?.full_name ?? "System"}</span>{" "}
              {TASK_ACTIVITY_LABEL[u.action] ?? humanize(u.action).toLowerCase()}
            </p>
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <span className="truncate">{u.task?.title ?? "Deleted task"}</span>
              {u.to_status && <TaskStatusBadge status={u.to_status} />}
              <span>· {formatRelative(u.created_at, timezone)}</span>
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const CATEGORY_DOT: Record<string, string> = {
  task: "text-status-progress",
  attendance: "text-status-completed",
  finance: "text-status-pending",
  meeting: "text-status-bidding",
  b2b: "text-chart-2",
  staff: "text-chart-1",
  announcement: "text-chart-1",
  system: "text-muted-foreground",
};

export function ActivityFeed({
  events,
  timezone,
}: {
  events: {
    id: string;
    event_type: string;
    category: string;
    link: string | null;
    created_at: string;
    actor: { full_name: string } | null;
  }[];
  timezone: string;
}) {
  if (!events.length) return <EmptyRow>No operational activity yet.</EmptyRow>;
  return (
    <ul className="divide-y">
      {events.map((e) => {
        const [, action = e.event_type] = e.event_type.split(".");
        const content = (
          <>
            <Circle className={cn("mt-1.5 size-2 shrink-0 fill-current", CATEGORY_DOT[e.category] ?? "text-muted-foreground")} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm">
                <span className="font-medium text-heading">{e.actor?.full_name ?? "System"}</span>{" "}
                <span className="text-muted-foreground">·</span> {humanize(e.category)}: {humanize(action)}
              </span>
              <span className="text-xs text-muted-foreground">
                {formatDate(e.created_at, timezone)}, {formatTime(e.created_at, timezone)}
              </span>
            </span>
          </>
        );
        return (
          <li key={e.id}>
            {e.link ? (
              <Link href={e.link} className="flex gap-3 px-5 py-2.5 hover:bg-muted/60">
                {content}
              </Link>
            ) : (
              <div className="flex gap-3 px-5 py-2.5">{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function NotificationList({
  notifications,
  timezone,
}: {
  notifications: { id: string; title: string; body: string; link: string | null; read_at: string | null; created_at: string }[];
  timezone: string;
}) {
  if (!notifications.length) return <EmptyRow>No notifications yet.</EmptyRow>;
  return (
    <ul className="divide-y">
      {notifications.map((n) => (
        <li key={n.id}>
          <Link href={n.link ?? "/notifications"} className={cn("flex gap-3 px-5 py-3 hover:bg-muted/60", !n.read_at && "bg-accent/30")}>
            <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-border" : "bg-brand-gradient")} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-heading">{n.title}</span>
              <span className="line-clamp-1 text-xs text-muted-foreground">{n.body}</span>
              <span className="text-[11px] text-muted-foreground">{formatRelative(n.created_at, timezone)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function PartnerList({
  partners,
  timezone,
}: {
  partners: { id: string; company_name: string; business_status: string; follow_up_date: string | null }[];
  timezone: string;
}) {
  if (!partners.length) return <EmptyRow>No B2B partners assigned to you.</EmptyRow>;
  return (
    <ul className="divide-y">
      {partners.map((p) => (
        <li key={p.id}>
          <Link href={`/b2b/${p.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/60">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-heading">{p.company_name}</span>
              <span className="text-xs text-muted-foreground">{humanize(p.business_status)}</span>
            </span>
            {p.follow_up_date && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <CalendarDays className="size-3" /> {formatDate(`${p.follow_up_date}T12:00:00Z`, timezone)}
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
