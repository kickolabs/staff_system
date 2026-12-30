import Link from "next/link";
import { AlertTriangle, CalendarClock, CalendarDays, ChevronLeft, ChevronRight, History, SlidersHorizontal } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { getOrgTimezone, getStaffDirectory } from "@/lib/data/tasks";
import {
  ATTENDANCE_PAGE_SIZE,
  getDailySheet,
  getMyToday,
  listAttendance,
  listExceptions,
  listPermissions,
} from "@/lib/data/attendance";
import { AttendancePanel } from "@/components/attendance/attendance-panel";
import { AttendanceTable, type AttendanceLine } from "@/components/attendance/attendance-table";
import { AttendanceStatusBadge } from "@/components/attendance/attendance-status-badge";
import { PermissionRequestButton } from "@/components/attendance/permission-form";
import { PermissionTable } from "@/components/attendance/permission-table";
import { Pagination } from "@/components/shared/pagination";
import { NativeSelect } from "@/components/shared/form-fields";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatDay } from "@/lib/format";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/server";
import { DayTypeBanner } from "@/components/attendance/day-type-banner";
import { MarkHolidayDialog, NotHolidayButton } from "@/components/salary/holiday-manager";
import { dayType } from "@/lib/data/salary";

export const metadata = { title: "Attendance" };

type SP = Record<string, string | string[] | undefined>;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function param(sp: SP, k: string) {
  const v = sp[k];
  return (Array.isArray(v) ? v[0] : v)?.trim() || null;
}

function shiftDay(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function possibleHoliday(date: string) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("possible_company_holidays", { p_from: date, p_to: date });
  return (data ?? []).length > 0;
}

export default async function AttendancePage({ searchParams }: { searchParams: Promise<SP> }) {
  const { profile, isSuperAdmin } = await requireSession();
  const sp = await searchParams;
  const from = param(sp, "from");
  const to = param(sp, "to");
  const pageNum = Math.max(1, Number.parseInt(param(sp, "page") ?? "1", 10) || 1);
  const filters = {
    from: from && ISO.test(from) ? from : null,
    to: to && ISO.test(to) ? to : null,
    page: pageNum,
  };

  if (!isSuperAdmin) {
    // ------------------------------------------------------------ employee
    const [{ today, timezone, row, expected }, history, myPermissions] = await Promise.all([
      getMyToday(profile.id),
      listAttendance({ employee: profile.id, ...filters }),
      listPermissions({ employee: profile.id, status: null, month: null, limit: 50 }),
    ]);
    const lines: AttendanceLine[] = history.rows.map((r) => ({ key: r.id, date: r.work_date, employeeId: r.employee_id, row: r }));
    const todayType = await dayType(today);
    return (
      <div className="mx-auto max-w-[1200px] space-y-6">
        <DayTypeBanner date={today} kind={todayType.kind} name={todayType.name} today />
        <AttendancePanel
          today={today}
          timezone={timezone}
          initial={row}
          expected={{
            check_in: expected?.expected_check_in,
            lunch_out: expected?.expected_lunch_out,
            lunch_in: expected?.expected_lunch_in,
            check_out: expected?.expected_check_out,
          }}
        />
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <CalendarClock className="size-4 text-muted-foreground" /> My permission requests
            </h2>
            <PermissionRequestButton today={today} />
          </div>
          <PermissionTable rows={myPermissions} timezone={timezone} showEmployee={false} emptyText="You have not requested any permission yet." />
        </section>
        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <History className="size-4 text-muted-foreground" /> My attendance history
            </h2>
            <DateRangeForm from={filters.from} to={filters.to} />
          </div>
          <AttendanceTable lines={lines} timezone={timezone} showEmployee={false} />
          <Pagination page={filters.page} pageSize={ATTENDANCE_PAGE_SIZE} total={history.total} params={plain(sp)} basePath="/attendance" />
        </section>
      </div>
    );
  }

  // -------------------------------------------------------------- Management
  const timezone = await getOrgTimezone();
  const employeeParam = param(sp, "employee");
  const employee = employeeParam && UUID.test(employeeParam) ? employeeParam : null;
  const dateParam = param(sp, "date");
  const requestedView = param(sp, "view");
  const view =
    requestedView === "history" || requestedView === "exceptions" || requestedView === "daily" || requestedView === "permissions"
      ? requestedView
      : employee && !dateParam
        ? "history"
        : "daily";
  const directory = (await getStaffDirectory()).filter((d) => d.role === "employee");
  const nameOf = new Map(directory.map((d) => [d.id, d.full_name]));

  const tabs = [
    { key: "daily", label: "Daily view", icon: CalendarDays },
    { key: "history", label: "History", icon: History },
    { key: "exceptions", label: "Exceptions", icon: AlertTriangle },
    { key: "permissions", label: "Permissions", icon: CalendarClock },
  ] as const;

  let body: React.ReactNode;
  if (view === "permissions") {
    const statusParam = param(sp, "status");
    const status = ["pending", "approved", "rejected", "cancelled"].includes(statusParam ?? "") ? statusParam : null;
    const monthParam = param(sp, "month");
    const month = monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : null;
    const rows = await listPermissions({ employee, status, month });
    const pendingCount = (await listPermissions({ employee: null, status: "pending", month: null })).length;
    body = (
      <>
        <form method="get" action="/attendance" className="flex flex-wrap items-end gap-2 rounded-2xl border bg-card p-4 shadow-soft">
          <input type="hidden" name="view" value="permissions" />
          <label className="space-y-1 text-xs text-muted-foreground">
            Status
            <NativeSelect name="status" defaultValue={status ?? ""} className="w-40">
              <option value="">All statuses</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="cancelled">Cancelled</option>
            </NativeSelect>
          </label>
          <label className="min-w-44 flex-1 space-y-1 text-xs text-muted-foreground sm:flex-none">
            Employee
            <NativeSelect name="employee" defaultValue={employee ?? ""}>
              <option value="">All employees</option>
              {directory.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
            </NativeSelect>
          </label>
          <label className="space-y-1 text-xs text-muted-foreground">
            Month
            <Input type="month" name="month" defaultValue={month ?? ""} className="h-9 w-44" />
          </label>
          <Button type="submit" variant="outline" size="sm" className="h-9">
            <SlidersHorizontal /> Apply
          </Button>
          {pendingCount > 0 && (
            <Link href="/attendance?view=permissions&status=pending" className="ml-auto self-center rounded-full border border-status-pending/30 bg-status-pending/10 px-3 py-1 text-xs font-medium text-status-pending">
              {pendingCount} awaiting approval
            </Link>
          )}
        </form>
        <PermissionTable rows={rows} names={nameOf} timezone={timezone} showEmployee emptyText="No permission requests match these filters." />
      </>
    );
  } else if (view === "daily") {
    const sheet = await getDailySheet(dateParam && ISO.test(dateParam) ? dateParam : null);
    const date = sheet.date;
    const lines: AttendanceLine[] = sheet.lines
      .filter((l) => !employee || l.employee.id === employee)
      .map((l) => ({ key: l.employee.id, date, employeeId: l.employee.id, employeeName: l.employee.full_name, row: l.row }));
    const checkedIn = sheet.lines.filter((l) => l.row?.check_in_at).length;
    const [type, flagged] = await Promise.all([dayType(date), date < sheet.today && checkedIn === 0 ? possibleHoliday(date) : false]);
    body = (
      <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button size="icon-sm" variant="outline" aria-label="Previous day" render={<Link href={`/attendance?view=daily&date=${shiftDay(date, -1)}`} />} nativeButton={false}>
              <ChevronLeft />
            </Button>
            <form method="get" action="/attendance" className="flex items-center gap-2">
              <input type="hidden" name="view" value="daily" />
              <Input type="date" name="date" defaultValue={date} className="h-8 w-40" aria-label="Date" />
              <Button type="submit" size="sm" variant="outline">Go</Button>
            </form>
            <Button
              size="icon-sm"
              variant="outline"
              aria-label="Next day"
              disabled={date >= sheet.today}
              render={<Link href={`/attendance?view=daily&date=${shiftDay(date, 1)}`} />}
              nativeButton={false}
            >
              <ChevronRight />
            </Button>
            {date !== sheet.today && (
              <Link href="/attendance?view=daily" className="text-xs font-medium text-accent-foreground hover:underline">
                Today
              </Link>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-heading">{checkedIn}</span> of {sheet.lines.length} employees checked in on {formatDay(date)}
          </p>
        </div>
        <DayTypeBanner date={date} kind={type.kind} name={type.name} today={date === sheet.today} />
        {flagged && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-yellow-500/30 bg-yellow-400/10 px-4 py-3 text-sm text-yellow-800">
            <span className="min-w-0 flex-1">
              <span className="font-semibold">No employee recorded attendance on {formatDay(date)}.</span>
              <span className="block text-xs">Was it a company holiday? Until you decide, nobody&apos;s salary is deducted for this day.</span>
            </span>
            <MarkHolidayDialog date={date} />
            <NotHolidayButton date={date} />
          </div>
        )}
        <AttendanceTable lines={lines} timezone={timezone} showEmployee showDate={false} emptyText="No active employees." />
      </>
    );
  } else if (view === "history") {
    const history = await listAttendance({ employee, ...filters });
    const lines: AttendanceLine[] = history.rows.map((r) => ({
      key: r.id,
      date: r.work_date,
      employeeId: r.employee_id,
      employeeName: nameOf.get(r.employee_id) ?? "Former staff",
      row: r,
    }));
    body = (
      <>
        <form method="get" action="/attendance" className="flex flex-wrap items-end gap-2 rounded-2xl border bg-card p-4 shadow-soft">
          <input type="hidden" name="view" value="history" />
          <label className="min-w-44 flex-1 space-y-1 text-xs text-muted-foreground">
            Employee
            <NativeSelect name="employee" defaultValue={employee ?? ""}>
              <option value="">All employees</option>
              {directory.map((d) => (
                <option key={d.id} value={d.id}>{d.full_name}</option>
              ))}
            </NativeSelect>
          </label>
          <label className="space-y-1 text-xs text-muted-foreground">
            From
            <Input type="date" name="from" defaultValue={filters.from ?? ""} className="h-9" />
          </label>
          <label className="space-y-1 text-xs text-muted-foreground">
            To
            <Input type="date" name="to" defaultValue={filters.to ?? ""} className="h-9" />
          </label>
          <Button type="submit" variant="outline" size="sm" className="h-9">
            <SlidersHorizontal /> Apply
          </Button>
        </form>
        <AttendanceTable lines={lines} timezone={timezone} showEmployee />
        <Pagination page={filters.page} pageSize={ATTENDANCE_PAGE_SIZE} total={history.total} params={plain(sp)} basePath="/attendance" />
      </>
    );
  } else {
    const exceptions = await listExceptions(employee);
    body = (
      <section className="overflow-hidden rounded-2xl border bg-card shadow-soft">
        <p className="border-b px-5 py-3 text-xs text-muted-foreground">
          Missing or incomplete attendance in the last 14 working days. Nobody is marked absent automatically – review each
          day and verify it or mark it as an exception.
        </p>
        {exceptions.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted-foreground">No attendance exceptions. 🎉</p>
        ) : (
          <ul className="divide-y">
            {exceptions.map((x) => (
              <li key={`${x.employee_id}-${x.work_date}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
                <span className="min-w-32 text-sm font-medium text-heading">{x.full_name}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{formatDay(x.work_date!)}</span>
                <span className="text-xs text-heading">{EXCEPTION_LABEL[x.exception_type ?? ""] ?? "Pending verification"}</span>
                <span className="ml-auto flex items-center gap-2">
                  <AttendanceStatusBadge status={x.attendance_id ? x.status : null} />
                  {x.attendance_id ? (
                    <Link href={`/attendance/${x.attendance_id}`} className="text-xs font-medium text-accent-foreground hover:underline">
                      Review
                    </Link>
                  ) : (
                    <Link href={`/attendance?view=daily&date=${x.work_date}`} className="text-xs font-medium text-accent-foreground hover:underline">
                      View day
                    </Link>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Attendance monitoring</h2>
        <p className="text-sm text-muted-foreground">Check-in, lunch and check-out times recorded by staff ({timezone}).</p>
      </div>
      <nav aria-label="Attendance views" className="flex gap-1 overflow-x-auto">
        {tabs.map(({ key, label, icon: Icon }) => (
          <Link
            key={key}
            href={`/attendance?view=${key}${employee ? `&employee=${employee}` : ""}`}
            aria-current={view === key ? "page" : undefined}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium",
              view === key ? "bg-brand-gradient border-transparent text-white" : "bg-card hover:bg-muted",
            )}
          >
            <Icon className="size-3.5" /> {label}
          </Link>
        ))}
      </nav>
      {body}
    </div>
  );
}

const EXCEPTION_LABEL: Record<string, string> = {
  check_in_not_recorded: "Check-in not recorded",
  lunch_in_not_recorded: "Lunch In not recorded",
  check_out_not_recorded: "Check-out not recorded",
  flagged_by_management: "Flagged by Management",
};

function plain(sp: SP): Record<string, string> {
  return Object.fromEntries(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" && v && k !== "page" ? [[k, v]] : [])));
}

function DateRangeForm({ from, to }: { from: string | null; to: string | null }) {
  return (
    <form method="get" action="/attendance" className="flex flex-wrap items-center gap-2">
      <Input type="date" name="from" defaultValue={from ?? ""} className="h-8 w-38" aria-label="From date" />
      <span className="text-xs text-muted-foreground">to</span>
      <Input type="date" name="to" defaultValue={to ?? ""} className="h-8 w-38" aria-label="To date" />
      <Button type="submit" size="sm" variant="outline">Filter</Button>
    </form>
  );
}
