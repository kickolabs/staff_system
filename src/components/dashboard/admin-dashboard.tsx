import Link from "next/link";
import {
  Users,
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
  AlertTriangle,
  History,
  Activity,
  Megaphone,
  UserRound,
} from "lucide-react";
import { StatCard } from "./stat-card";
import { SectionCard, EmptyRow } from "./section-card";
import {
  ActivityFeed,
  AnnouncementList,
  AttendanceTimes,
  FinanceList,
  MeetingList,
  TaskStatusBreakdown,
  TaskUpdateList,
} from "./widgets";
import { formatDate, formatRelative } from "@/lib/format";
import type { getAdminDashboard } from "@/lib/data/dashboard";

type Data = Awaited<ReturnType<typeof getAdminDashboard>>;

const EXCEPTION_LABEL: Record<string, string> = {
  check_in_not_recorded: "Check-in not recorded",
  lunch_in_not_recorded: "Lunch In not recorded",
  check_out_not_recorded: "Check-out not recorded",
  flagged_by_management: "Flagged by Management",
};

export function AdminDashboard({ data }: { data: Data }) {
  const { totals, timezone } = data;
  const t = totals.tasks;

  return (
    <div className="space-y-6">
      {/* Clickable summary cards (plan §6) */}
      <section aria-label="Organisation summary" className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3 xl:grid-cols-4">
        <StatCard href="/staff" label="Total Staff" value={totals.staff} icon={Users} />
        <StatCard href="/tasks" label="Total Tasks" value={t.total} icon={ListChecks} />
        <StatCard href="/tasks?status=pending" label="Pending Tasks" value={t.pending} icon={Hourglass} tone="bg-status-pending/10 text-status-pending" />
        <StatCard href="/tasks?status=in_progress" label="In Progress Tasks" value={t.in_progress} icon={PlayCircle} tone="bg-status-progress/10 text-status-progress" />
        <StatCard href="/tasks?status=bidding" label="Bidding Tasks" value={t.bidding} icon={Gavel} tone="bg-status-bidding/10 text-status-bidding" />
        <StatCard href="/tasks?status=completed" label="Completed Tasks" value={t.completed} icon={CheckCircle2} tone="bg-status-completed/10 text-status-completed" />
        <StatCard href="/tasks?status=blocked" label="Blocked Tasks" value={t.blocked} icon={Ban} tone="bg-status-blocked/10 text-status-blocked" />
        <StatCard
          href="/attendance"
          label="Today's Attendance"
          value={`${totals.checkedInToday} / ${totals.employeeCount}`}
          hint="employees checked in"
          icon={Clock}
        />
        <StatCard
          href="/finance"
          label="Financial Records"
          value={totals.financeTotal}
          hint={totals.financeAwaitingReview ? `${totals.financeAwaitingReview} awaiting review` : "none awaiting review"}
          icon={Wallet}
        />
        <StatCard href="/meetings" label="Upcoming Meetings" value={totals.upcomingMeetings} icon={CalendarDays} />
        <StatCard href="/b2b?status=active" label="Active B2B Partners" value={totals.activePartners} icon={Handshake} />
      </section>

      {/* Per-employee task summary + attendance monitoring */}
      <section aria-label="Employee summaries" className="grid gap-4 lg:grid-cols-2">
        {data.employeeSummaries.length === 0 && (
          <SectionCard title="Employees" icon={UserRound} className="lg:col-span-2">
            <EmptyRow>No active employees yet. Add staff in Staff Management.</EmptyRow>
          </SectionCard>
        )}
        {data.employeeSummaries.map((e) => (
          <SectionCard key={e.id} title={`${e.name} — task summary`} icon={UserRound} href={`/tasks?employee=${e.id}`} linkLabel="All tasks">
            <div className="space-y-4 p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-muted-foreground">
                <span>{e.designation ?? "Employee"}</span>
                <span>Last active: {e.lastActiveAt ? formatRelative(e.lastActiveAt, timezone) : "never"}</span>
              </div>
              <div>
                <p className="mb-2 text-xs font-medium text-heading">
                  Tasks <span className="font-normal text-muted-foreground">· {e.counts.total} total</span>
                </p>
                <TaskStatusBreakdown counts={e.counts} employeeId={e.id} />
              </div>
              <div>
                <p className="mb-2 flex items-center justify-between text-xs font-medium text-heading">
                  Attendance today
                  <Link href={`/attendance?employee=${e.id}`} className="font-normal text-accent-foreground hover:underline">
                    History
                  </Link>
                </p>
                <AttendanceTimes row={e.attendance} timezone={timezone} />
              </div>
            </div>
          </SectionCard>
        ))}
      </section>

      {/* Missing / incomplete attendance (plan §15.5 – never auto-marked absent) */}
      <SectionCard title="Attendance exceptions" icon={AlertTriangle} href="/attendance?view=exceptions">
        {data.exceptions.length === 0 ? (
          <EmptyRow>No missing or incomplete attendance in the last 14 days.</EmptyRow>
        ) : (
          <ul className="divide-y">
            {data.exceptions.map((x) => (
              <li key={`${x.employee_id}-${x.work_date}`}>
                <Link
                  href={`/attendance?employee=${x.employee_id}&date=${x.work_date}`}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 hover:bg-muted/60"
                >
                  <span className="text-sm font-medium text-heading">{x.full_name}</span>
                  <span className="text-xs text-muted-foreground">{formatDate(`${x.work_date}T12:00:00Z`, timezone)}</span>
                  <span className="ml-auto rounded-full border border-status-pending/20 bg-status-pending/10 px-2 py-0.5 text-[11px] font-medium text-status-pending">
                    {EXCEPTION_LABEL[x.exception_type ?? ""] ?? "Pending verification"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Recent task updates" icon={History} href="/tasks">
          <TaskUpdateList updates={data.taskUpdates} timezone={timezone} />
        </SectionCard>
        <SectionCard title="Recent operational activity" icon={Activity} href="/activity">
          <ActivityFeed events={data.activity} timezone={timezone} />
        </SectionCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <SectionCard title="Recent financial records" icon={Wallet} href="/finance">
          <FinanceList records={data.recentFinance} timezone={timezone} showEmployee />
        </SectionCard>
        <SectionCard title="Upcoming meetings" icon={CalendarDays} href="/meetings">
          <MeetingList meetings={data.meetings} />
        </SectionCard>
        <SectionCard title="Staff announcements" icon={Megaphone} href="/news">
          <AnnouncementList announcements={data.announcements} timezone={timezone} />
        </SectionCard>
      </div>
    </div>
  );
}
