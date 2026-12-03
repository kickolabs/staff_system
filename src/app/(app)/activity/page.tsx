import Link from "next/link";
import { AlertTriangle, ChevronLeft, ChevronRight, Clock, ListChecks, ShieldCheck, Wallet } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { getActivityMonitor } from "@/lib/data/activity";
import { avatarUrls } from "@/lib/data/staff";
import { getOrgTimezone, getStaffDirectory } from "@/lib/data/tasks";
import { SectionCard } from "@/components/dashboard/section-card";
import { AttendanceTimes } from "@/components/dashboard/widgets";
import { UserAvatar } from "@/components/shared/user-avatar";
import { NativeSelect } from "@/components/shared/form-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDay, formatINR, formatRelative, formatTime, todayIn } from "@/lib/format";
import { humanize } from "@/lib/constants";
import { cn } from "@/lib/utils";

export const metadata = { title: "Employee Activity Monitor" };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EXCEPTION_LABEL: Record<string, string> = {
  check_in_not_recorded: "Check-in not recorded",
  lunch_in_not_recorded: "Lunch In not recorded",
  check_out_not_recorded: "Check-out not recorded",
  flagged_by_management: "Flagged by Management",
};
const CATEGORY_COLOR: Record<string, string> = {
  task: "bg-status-progress",
  attendance: "bg-status-completed",
  finance: "bg-status-pending",
  meeting: "bg-status-bidding",
  b2b: "bg-chart-2",
  staff: "bg-chart-1",
  announcement: "bg-chart-1",
};

function shift(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default async function ActivityMonitorPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireSuperAdmin(); // Management only — enforced server-side
  const sp = await searchParams;
  const timezone = await getOrgTimezone();
  const today = todayIn(timezone);
  const date = sp.date && ISO.test(sp.date) && sp.date <= today ? sp.date : today;
  const employee = sp.employee && UUID.test(sp.employee) ? sp.employee : null;

  const [{ employees, timeline }, directory] = await Promise.all([getActivityMonitor(date, timezone, employee), getStaffDirectory()]);
  const names = new Map(directory.map((d) => [d.id, d.full_name]));
  const avatars = await avatarUrls(employees.map((e) => e.avatar_path));
  const q = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ date: date === today ? null : date, employee, ...patch })) if (v) p.set(k, v);
    return p.toString() ? `/activity?${p}` : "/activity";
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Employee activity monitor</h2>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <ShieldCheck className="size-4" /> Business activity recorded in MG-OCC only – no device or personal monitoring.
          </p>
        </div>
        <form method="get" action="/activity" className="flex flex-wrap items-center gap-2">
          <Button size="icon-sm" variant="outline" aria-label="Previous day" render={<Link href={q({ date: shift(date, -1) })} />} nativeButton={false}>
            <ChevronLeft />
          </Button>
          <Input type="date" name="date" defaultValue={date} max={today} className="h-8 w-40" aria-label="Date" />
          <Button size="icon-sm" variant="outline" aria-label="Next day" disabled={date >= today} render={<Link href={q({ date: shift(date, 1) })} />} nativeButton={false}>
            <ChevronRight />
          </Button>
          <NativeSelect name="employee" defaultValue={employee ?? ""} className="w-44" aria-label="Employee">
            <option value="">All employees</option>
            {directory.filter((d) => d.role === "employee").map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
          </NativeSelect>
          <Button type="submit" size="sm" variant="outline">Apply</Button>
        </form>
      </div>

      {employees.length === 0 && (
        <p className="rounded-2xl border bg-card px-6 py-10 text-center text-sm text-muted-foreground shadow-soft">No active employees.</p>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        {employees.map((e) => (
          <section key={e.id} className="rounded-2xl border bg-card shadow-soft">
            <header className="flex items-center gap-3 border-b px-5 py-3.5">
              <UserAvatar name={e.full_name} url={e.avatar_path ? avatars.get(e.avatar_path) : null} size={38} />
              <div className="min-w-0 flex-1">
                <Link href={`/staff/${e.id}`} className="font-semibold text-heading hover:underline">{e.full_name}</Link>
                <p className="truncate text-xs text-muted-foreground">{e.designation}</p>
              </div>
              <p className="text-right text-xs text-muted-foreground">
                Last active
                <span className="block font-medium text-heading">{e.last_active_at ? formatRelative(e.last_active_at, timezone) : "Never"}</span>
              </p>
            </header>
            <div className="space-y-4 p-5">
              <div>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-heading">
                  <Clock className="size-3.5" /> Attendance · {formatDay(date)}
                </p>
                <AttendanceTimes row={e.attendance} timezone={timezone} />
              </div>
              <dl className="grid grid-cols-3 gap-2 text-center sm:grid-cols-6">
                {[
                  ["Created", e.tasksCreated, `/tasks?employee=${e.id}`],
                  ["Completed", e.tasksCompleted, `/tasks?employee=${e.id}&status=completed`],
                  ["In Progress", e.inProgress, `/tasks?employee=${e.id}&status=in_progress`],
                  ["Bidding", e.bidding, `/tasks?employee=${e.id}&status=bidding`],
                  ["Blocked", e.blocked, `/tasks?employee=${e.id}&status=blocked`],
                  ["Finance", e.financeSubmissions, `/finance?employee=${e.id}`],
                ].map(([label, value, href]) => (
                  <Link key={label as string} href={href as string} className="rounded-lg border bg-background py-2 hover:border-ring/60">
                    <dd className="text-lg leading-tight font-semibold text-heading tabular-nums">{value as number}</dd>
                    <dt className="text-[10px] text-muted-foreground">{label as string}</dt>
                  </Link>
                ))}
              </dl>
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1"><ListChecks className="size-3.5" /> Tasks created / completed are for {formatDay(date)}; status counts are current.</span>
                <span className="inline-flex items-center gap-1"><Wallet className="size-3.5" /> {formatINR(e.financeAmount)} submitted · {e.financeAwaitingReview} awaiting review</span>
              </p>
              {e.exceptions.length > 0 && (
                <div className="rounded-xl border border-status-pending/30 bg-status-pending/5 p-3">
                  <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-status-pending">
                    <AlertTriangle className="size-3.5" /> Attendance exceptions (last 14 days)
                  </p>
                  <ul className="space-y-0.5 text-xs">
                    {e.exceptions.slice(0, 5).map((x) => (
                      <li key={x.work_date!}>
                        <Link href={`/attendance?view=daily&date=${x.work_date}`} className="hover:underline">
                          {formatDay(x.work_date!)} – {EXCEPTION_LABEL[x.exception_type ?? ""] ?? "Pending verification"}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>
        ))}
      </div>

      <SectionCard title={`Chronological activity timeline · ${formatDay(date)}`}>
        {timeline.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">No recorded activity on this day.</p>
        ) : (
          <ol className="divide-y">
            {timeline.map((ev) => {
              const who = ev.actor_id ? names.get(ev.actor_id) ?? "Staff" : ev.subject_profile_id ? `System · ${names.get(ev.subject_profile_id) ?? "Staff"}` : "System";
              const action = humanize(ev.event_type.split(".").slice(1).join(" ") || ev.event_type);
              const content = (
                <>
                  <span className="w-24 shrink-0 text-xs text-muted-foreground tabular-nums">{formatTime(ev.created_at, timezone, true)}</span>
                  <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", CATEGORY_COLOR[ev.category] ?? "bg-muted-foreground")} aria-hidden />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="font-medium text-heading">{who}</span>{" "}
                    <span className="text-muted-foreground">·</span> {ev.category === "b2b" ? "B2B" : humanize(ev.category)}: {action}
                    <span className="block truncate text-xs text-muted-foreground">{ev.body.split("\n").find((l) => /^(Task|Partner|Description|Meeting|Alert):/.test(l)) ?? ""}</span>
                  </span>
                </>
              );
              return (
                <li key={ev.id}>
                  {ev.link ? (
                    <Link href={ev.link} className="flex items-start gap-3 px-5 py-2.5 hover:bg-muted/60">{content}</Link>
                  ) : (
                    <div className="flex items-start gap-3 px-5 py-2.5">{content}</div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </SectionCard>
    </div>
  );
}
