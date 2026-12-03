import Link from "next/link";
import {
  ListChecks,
  Hourglass,
  PlayCircle,
  Gavel,
  CheckCircle2,
  Ban,
  Clock,
  Wallet,
  CalendarDays,
  Handshake,
  Bell,
  Megaphone,
  ClipboardList,
} from "lucide-react";
import { StatCard } from "./stat-card";
import { SectionCard, EmptyRow } from "./section-card";
import {
  AnnouncementList,
  AttendanceTimes,
  FinanceList,
  MeetingList,
  NotificationList,
  PartnerList,
} from "./widgets";
import { TaskStatusBadge } from "@/components/shared/status-badge";
import { formatDate } from "@/lib/format";
import type { getEmployeeDashboard } from "@/lib/data/dashboard";

type Data = Awaited<ReturnType<typeof getEmployeeDashboard>>;

function attendanceState(a: Data["attendance"]): string {
  if (!a?.check_in_at) return "Not checked in";
  if (a.check_out_at) return "Checked out";
  if (a.lunch_out_at && !a.lunch_in_at) return "On lunch break";
  return "Checked in";
}

/** Dashboard for Ajay / Bibin. Contains ONLY the signed-in employee's own records. */
export function EmployeeDashboard({ data }: { data: Data }) {
  const { tasks, timezone } = data;

  return (
    <div className="space-y-6">
      <section aria-label="My summary" className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3 xl:grid-cols-4">
        <StatCard href="/tasks" label="My Tasks" value={tasks.total} icon={ListChecks} />
        <StatCard href="/tasks?status=pending" label="Pending Tasks" value={tasks.pending} icon={Hourglass} tone="bg-status-pending/10 text-status-pending" />
        <StatCard href="/tasks?status=in_progress" label="In Progress Tasks" value={tasks.in_progress} icon={PlayCircle} tone="bg-status-progress/10 text-status-progress" />
        <StatCard href="/tasks?status=bidding" label="Bidding Tasks" value={tasks.bidding} icon={Gavel} tone="bg-status-bidding/10 text-status-bidding" />
        <StatCard href="/tasks?status=completed" label="Completed Tasks" value={tasks.completed} icon={CheckCircle2} tone="bg-status-completed/10 text-status-completed" />
        <StatCard href="/tasks?status=blocked" label="Blocked Tasks" value={tasks.blocked} icon={Ban} tone="bg-status-blocked/10 text-status-blocked" />
        <StatCard href="/attendance" label="Attendance Today" value={attendanceState(data.attendance)} icon={Clock} />
        <StatCard
          href="/finance"
          label="My Financial Records"
          value={data.finance.total}
          hint={data.finance.submitted + data.finance.pending ? `${data.finance.submitted + data.finance.pending} awaiting review` : undefined}
          icon={Wallet}
        />
        <StatCard href="/meetings" label="Upcoming Meetings" value={data.upcomingMeetings} icon={CalendarDays} />
        <StatCard href="/b2b" label="My B2B Assignments" value={data.partnerCount} icon={Handshake} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="My attendance today" icon={Clock} href="/attendance" linkLabel="Open attendance">
          <div className="space-y-3 p-5">
            <p className="text-xs text-muted-foreground">{formatDate(`${data.today}T12:00:00Z`, timezone)}</p>
            <AttendanceTimes row={data.attendance} timezone={timezone} />
          </div>
        </SectionCard>

        <SectionCard title="My open tasks" icon={ClipboardList} href="/tasks">
          {data.openTasks.length === 0 ? (
            <EmptyRow>No open tasks. Well done!</EmptyRow>
          ) : (
            <ul className="divide-y">
              {data.openTasks.map((task) => (
                <li key={task.id}>
                  <Link href={`/tasks/${task.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/60">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-heading">{task.title}</span>
                      <span className="text-xs text-muted-foreground">
                        {task.customer_name ?? "No customer"}
                        {task.due_date && ` · Due ${formatDate(`${task.due_date}T12:00:00Z`, timezone)}`}
                      </span>
                    </span>
                    <TaskStatusBadge status={task.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Notifications" icon={Bell} href="/notifications">
          <NotificationList notifications={data.notifications} timezone={timezone} />
        </SectionCard>
        <SectionCard title="Staff announcements" icon={Megaphone} href="/news">
          <AnnouncementList announcements={data.announcements} timezone={timezone} />
        </SectionCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <SectionCard title="My financial records" icon={Wallet} href="/finance">
          <FinanceList records={data.recentFinance} timezone={timezone} />
        </SectionCard>
        <SectionCard title="Upcoming meetings" icon={CalendarDays} href="/meetings">
          <MeetingList meetings={data.meetings} />
        </SectionCard>
        <SectionCard title="My B2B assignments" icon={Handshake} href="/b2b">
          <PartnerList partners={data.partners} timezone={timezone} />
        </SectionCard>
      </div>
    </div>
  );
}
