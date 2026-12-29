import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarClock, FileCheck2, History, Wallet } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { salaryForEmployee } from "@/lib/data/salary";
import { getOrgTimezone, staffNameMap } from "@/lib/data/tasks";
import { SectionCard } from "@/components/dashboard/section-card";
import { SalaryForm, SaveStatementButton } from "@/components/salary/salary-form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatClock, formatDateTime, formatDay, formatINR, todayIn } from "@/lib/format";
import { formatDuration, leaveLabel } from "@/lib/permissions";

export const metadata = { title: "Employee salary" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EmployeeSalaryPage({ params, searchParams }: { params: Promise<{ employeeId: string }>; searchParams: Promise<{ month?: string }> }) {
  const { employeeId } = await params;
  if (!UUID.test(employeeId)) notFound();
  await requireSuperAdmin();
  const { month: m } = await searchParams;
  const timezone = await getOrgTimezone();
  const today = todayIn(timezone);
  const month = m && /^\d{4}-\d{2}$/.test(m) ? m : today.slice(0, 7);
  const [data, names] = await Promise.all([salaryForEmployee(employeeId, month), staffNameMap()]);
  if (!data || data.profile.role !== "employee") notFound();
  const { profile: p, details, history, statements, calc: c, permissions } = data;
  const money = (v: unknown) => (v === null || v === undefined ? "—" : formatINR(Number(v)));
  const savedThisMonth = statements.some((s) => s.salary_month.startsWith(month));

  return (
    <div className="mx-auto max-w-[1100px] space-y-4">
      <Link href={`/salary?month=${month}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to salary management
      </Link>
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-5 shadow-soft">
        <div>
          <h2 className="text-lg font-semibold">{p.full_name}</h2>
          <p className="text-sm text-muted-foreground">{p.designation ?? p.employee_id} · Joined {p.joining_date ? formatDay(p.joining_date) : "—"}</p>
        </div>
        <form method="get" className="flex items-center gap-2">
          <Input type="month" name="month" defaultValue={month} className="h-9 w-44" aria-label="Month" />
          <Button type="submit" size="sm" variant="outline">Show</Button>
        </form>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <SectionCard title={`Salary for ${formatDay(`${month}-01`).slice(3)}`} icon={Wallet}>
            {c?.has_salary ? (
              <div className="space-y-4 p-5">
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {[
                    ["Monthly Salary", money(c.monthly_salary)],
                    ["Working Days", c.working_days_per_month],
                    ["Daily Salary", money(c.daily_salary)],
                    ["Half-Day Salary", money(c.half_day_salary)],
                    ["Hourly Salary", money(c.hourly_salary)],
                    ["Leave Days (approved)", Number(c.leave_days)],
                    ["Total Leave Deductions", money(c.total_deduction)],
                    ["Net Salary", money(c.net_salary)],
                  ].map(([k, v]) => (
                    <div key={k as string} className="rounded-xl border bg-background p-3">
                      <dt className="text-[11px] text-muted-foreground">{k}</dt>
                      <dd className={`text-base font-semibold tabular-nums ${k === "Net Salary" ? "text-heading" : k === "Total Leave Deductions" ? "text-status-blocked" : "text-heading"}`}>{v}</dd>
                    </div>
                  ))}
                </dl>
                <SaveStatementButton employeeId={p.id} month={month} saved={savedThisMonth} />
              </div>
            ) : (
              <p className="px-5 py-6 text-sm text-status-pending">No salary in force for this month yet. Set the salary on the right.</p>
            )}
          </SectionCard>

          <SectionCard title="Approved permissions this month" icon={CalendarClock}>
            {permissions.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted-foreground">No approved permissions – no deduction.</p>
            ) : (
              <ul className="divide-y">
                {permissions.map((r) => {
                  const leave = Number(r.leave_days_override ?? r.leave_days);
                  return (
                    <li key={r.id}>
                      <Link href={`/attendance/permissions/${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5 text-sm hover:bg-muted/60">
                        <span className="tabular-nums">{formatDay(r.permission_date)}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">{formatClock(r.start_time)} – {formatClock(r.end_time)} · {formatDuration(r.duration_minutes)}</span>
                        <span className="ml-auto text-xs font-medium text-status-pending">{leaveLabel(leave)}{c?.has_salary && leave > 0 ? ` · ${money(Number(c.daily_salary) * leave)}` : ""}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Saved salary statements" icon={FileCheck2}>
            {statements.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted-foreground">No statements saved yet.</p>
            ) : (
              <ul className="divide-y text-sm">
                {statements.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5">
                    <span className="w-24 font-medium text-heading">{formatDay(s.salary_month).slice(3)}</span>
                    <span className="text-xs text-muted-foreground">{money(s.monthly_salary)} − {money(s.total_deduction)} ({Number(s.leave_days)} leave days)</span>
                    <span className="ml-auto font-semibold text-heading tabular-nums">{money(s.net_salary)}</span>
                    <span className="w-full text-[11px] text-muted-foreground">Saved by {s.calculated_by ? names.get(s.calculated_by) ?? "Management" : "—"} · {formatDateTime(s.updated_at, timezone)}</span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>

        <aside className="space-y-4">
          <SectionCard title="Edit salary" icon={Wallet}>
            <div className="p-5">
              <SalaryForm
                employeeId={p.id}
                today={today}
                details={details ? { ...details, monthly_salary: Number(details.monthly_salary), working_hours_per_day: Number(details.working_hours_per_day) } : null}
              />
            </div>
          </SectionCard>
          <SectionCard title="Salary history" icon={History}>
            {history.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted-foreground">No salary recorded yet.</p>
            ) : (
              <ol className="divide-y text-sm">
                {history.map((h) => (
                  <li key={h.id} className="px-5 py-2.5">
                    <p className="font-medium text-heading tabular-nums">{money(h.monthly_salary)} <span className="font-normal text-muted-foreground">from {formatDay(h.salary_effective_date)}</span></p>
                    <p className="text-[11px] text-muted-foreground">{h.working_days_per_month} days · {Number(h.working_hours_per_day)} h/day · {h.changed_by ? names.get(h.changed_by) ?? "Management" : "—"} · {formatDateTime(h.created_at, timezone)}</p>
                  </li>
                ))}
              </ol>
            )}
          </SectionCard>
        </aside>
      </div>
    </div>
  );
}
