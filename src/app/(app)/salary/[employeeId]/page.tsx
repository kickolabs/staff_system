import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft, CalendarClock, CalendarRange, FileCheck2, History, ReceiptText, Scale, Wallet } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { salaryForEmployee } from "@/lib/data/salary";
import { getOrgTimezone, staffNameMap } from "@/lib/data/tasks";
import { SectionCard } from "@/components/dashboard/section-card";
import { RecalculateButton, SalaryForm } from "@/components/salary/salary-form";
import { ApplyCorrectionButton, ClassifyDay, MarkSalaryPaidDialog, VoidSalaryPaymentButton } from "@/components/salary/salary-payments";
import { PaymentStatusBadge } from "@/components/salary/payment-status-badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatClock, formatDateTime, formatDay, formatINR, todayIn } from "@/lib/format";
import { formatDuration, leaveLabel } from "@/lib/permissions";
import { monthLabel } from "@/lib/performance";
import { DAY_KIND_META, daysLabel, weeklyHolidayLabel } from "@/lib/salary";
import { PAYMENT_METHOD_LABEL } from "@/lib/validation/finance";
import { cn } from "@/lib/utils";

export const metadata = { title: "Employee salary" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EmployeeSalaryPage({ params, searchParams }: { params: Promise<{ employeeId: string }>; searchParams: Promise<{ month?: string }> }) {
  const { employeeId } = await params;
  if (!UUID.test(employeeId)) notFound();
  await requireSuperAdmin();
  const { month: m } = await searchParams;
  const timezone = await getOrgTimezone();
  const today = todayIn(timezone);
  const month = m && /^\d{4}-\d{2}$/.test(m) && m <= today.slice(0, 7) ? m : today.slice(0, 7);
  const [data, names] = await Promise.all([salaryForEmployee(employeeId, month), staffNameMap()]);
  if (!data || data.profile.role !== "employee") notFound();
  const { profile: p, details, history, records, record, calc: c, days, permissions, payments, corrections, reviews } = data;
  const money = (v: unknown) => (v === null || v === undefined ? "—" : formatINR(Number(v)));
  const who = (id: string | null) => (id ? names.get(id) ?? "Management" : "System");
  const paid = record?.payment_status === "paid";
  const v = paid ? record : c?.has_salary ? c : null; // paid months: figures fixed at payment
  const reviewDays = Number(c?.review_days ?? 0);

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <Link href={`/salary?month=${month}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to salary management
      </Link>
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-5 shadow-soft">
        <div>
          <h2 className="text-lg font-semibold">{p.full_name}</h2>
          <p className="text-sm text-muted-foreground">
            {[p.company_name, p.designation ?? p.employee_id, `Joined ${p.joining_date ? formatDay(p.joining_date) : "—"}`].filter(Boolean).join(" · ")}
          </p>
        </div>
        <form method="get" className="flex items-center gap-2">
          <Input type="month" name="month" defaultValue={month} max={today.slice(0, 7)} className="h-9 w-44" aria-label="Month" />
          <Button type="submit" size="sm" variant="outline">Show</Button>
        </form>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <SectionCard title={`Salary for ${monthLabel(month)}`} icon={Wallet}>
            {v ? (
              <div className="space-y-4 p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <PaymentStatusBadge status={record ? (paid ? "paid" : "unpaid") : "none"} />
                  {paid && record?.paid_on && (
                    <span className="text-xs text-muted-foreground">
                      {money(record.paid_amount)} paid on {formatDay(record.paid_on)} · figures fixed at payment
                    </span>
                  )}
                  {!paid && record && <span className="text-xs text-muted-foreground">Updates automatically · last calculated {formatDateTime(record.last_calculated_at, timezone)}</span>}
                </div>

                {paid && record?.recalculated_net !== null && record?.recalculated_net !== undefined && (
                  <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-orange-500/30 bg-orange-500/10 p-3 text-sm text-orange-800">
                    <AlertTriangle className="size-4 shrink-0" />
                    <span className="min-w-0 flex-1">
                      Attendance, leave or holidays changed after payment. The latest calculation is <strong>{money(record.recalculated_net)}</strong> (paid figure {money(record.net_salary)}).
                      Nothing changes until Management reviews it.
                    </span>
                    <ApplyCorrectionButton recordId={record.id} employeeId={p.id} />
                  </div>
                )}

                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {[
                    ["Monthly Salary", money(v.monthly_salary)],
                    ["Salary Calculation Days", v.working_days_per_month],
                    ["Daily Salary", money(v.daily_salary)],
                    ["Total Attendance", daysLabel(v.attendance_days)],
                    ["Sundays (weekly holidays)", daysLabel(v.weekly_holidays)],
                    ["Company Holidays", daysLabel(v.company_holidays)],
                    ["Unpaid Leave / Absence", daysLabel(Number(v.unpaid_leave_days))],
                    ["Approved Permission Leave", daysLabel(Number(v.permission_leave_days))],
                    ["Before Joining", daysLabel(v.before_joining_days)],
                    ["Total Deduction Days", daysLabel(Number(v.leave_days))],
                    ["Total Deduction", money(v.total_deduction)],
                    ["Final Payable Salary", money(v.net_salary)],
                  ].map(([k, val]) => (
                    <div key={k as string} className={cn("rounded-xl border bg-background p-3", k === "Final Payable Salary" && "border-ring/40 bg-accent/30")}>
                      <dt className="text-[11px] text-muted-foreground">{k}</dt>
                      <dd className={cn("text-base font-semibold tabular-nums", k === "Total Deduction" ? "text-status-blocked" : "text-heading")}>{val}</dd>
                    </div>
                  ))}
                </dl>
                {reviewDays > 0 && !paid && (
                  <p className="flex items-center gap-2 rounded-lg border border-yellow-500/30 bg-yellow-400/15 px-3 py-2 text-xs text-yellow-800">
                    <AlertTriangle className="size-3.5" /> {reviewDays} working day(s) without attendance are not deducted until you classify them below.
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {record && !paid && <MarkSalaryPaidDialog recordId={record.id} employeeId={p.id} amount={Number(record.net_salary)} today={today} reviewDays={reviewDays} />}
                  {record && paid && <MarkSalaryPaidDialog recordId={record.id} employeeId={p.id} amount={Math.max(0.01, Number(record.net_salary) - Number(record.paid_amount ?? 0))} today={today} reviewDays={0} additional />}
                  {!paid && <RecalculateButton employeeId={p.id} month={month} exists={Boolean(record)} />}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {money(v.monthly_salary)} ÷ {v.working_days_per_month} = {money(v.daily_salary)} per day · {money(v.daily_salary)} × {Number(v.leave_days)} deduction day(s) = {money(v.total_deduction)} · {money(v.monthly_salary)} − {money(v.total_deduction)} = {money(v.net_salary)}
                </p>
              </div>
            ) : (
              <p className="px-5 py-6 text-sm text-status-pending">No salary in force for this month yet. Set the salary on the right.</p>
            )}
          </SectionCard>

          <SectionCard title="Day by day" icon={CalendarRange}>
            <div id="days" className="scroll-mt-20">
              {days.length === 0 ? (
                <p className="px-5 py-6 text-sm text-muted-foreground">No days to show.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {days.map((d) => {
                    const meta = DAY_KIND_META[d.kind] ?? DAY_KIND_META.upcoming;
                    const label = d.kind === "weekly_holiday" ? weeklyHolidayLabel(d.day) : d.kind === "company_holiday" ? `Company Holiday – ${d.holiday_name}` : meta.label;
                    const reviewable = ["absent_review", "unpaid_leave", "half_day_unpaid", "paid_leave"].includes(d.kind) || (d.kind === "permission_leave" && !d.attendance_id);
                    const review = reviews.get(d.day);
                    return (
                      <li key={d.day} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-2">
                        <span className="w-32 tabular-nums">{formatDay(d.day)} <span className="text-xs text-muted-foreground">{new Date(`${d.day}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" })}</span></span>
                        <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium", meta.className)}>{label}</span>
                        {Number(d.permission_days) > 0 && d.kind !== "permission_leave" && <span className="text-[11px] text-orange-600">+ permission {leaveLabel(Number(d.permission_days))}</span>}
                        {d.attendance_id && <Link href={`/attendance/${d.attendance_id}`} className="text-[11px] text-accent-foreground hover:underline">attendance</Link>}
                        <span className="ml-auto flex items-center gap-3">
                          {reviewable && !paid && <ClassifyDay employeeId={p.id} date={d.day} current={d.classification} />}
                          <span className={cn("w-16 text-right text-xs tabular-nums", Number(d.deduction) > 0 ? "font-medium text-status-blocked" : "text-muted-foreground")}>
                            {Number(d.deduction) > 0 ? `−${Number(d.deduction)} d` : "paid"}
                          </span>
                        </span>
                        {review && <span className="w-full pl-32 text-[11px] text-muted-foreground">Reviewed by {who(review.reviewed_by)} · {formatDateTime(review.reviewed_at, timezone)}{review.remarks ? ` · ${review.remarks}` : ""}</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </SectionCard>

          <SectionCard title={`Payment history (${payments.length})`} icon={ReceiptText}>
            {payments.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted-foreground">{record ? "No payment recorded – Unpaid." : "No salary record for this month yet."}</p>
            ) : (
              <ul className="divide-y text-sm">
                {payments.map((x) => (
                  <li key={x.id} className={cn("px-5 py-2.5", x.status === "voided" && "opacity-70")}>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span className={cn("font-semibold tabular-nums", x.status === "voided" ? "text-muted-foreground line-through" : "text-heading")}>{money(x.amount)}</span>
                      <span className="tabular-nums">{formatDay(x.paid_on)}</span>
                      {x.payment_method && <span className="text-xs text-muted-foreground">{PAYMENT_METHOD_LABEL[x.payment_method]}</span>}
                      {x.reference && <span className="text-xs text-muted-foreground">Ref: {x.reference}</span>}
                      <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium", x.status === "voided" ? "bg-muted text-muted-foreground" : "border-status-completed/25 bg-status-completed/10 text-status-completed")}>
                        {x.status === "voided" ? "Voided" : "Paid"}
                      </span>
                      {x.status === "recorded" && <span className="ml-auto"><VoidSalaryPaymentButton paymentId={x.id} employeeId={p.id} /></span>}
                    </div>
                    {x.remarks && <p className="text-xs text-muted-foreground">{x.remarks}</p>}
                    <p className="text-[11px] text-muted-foreground">
                      Recorded by {who(x.recorded_by)} · {formatDateTime(x.created_at, timezone)}
                      {x.status === "voided" && ` · voided by ${who(x.voided_by)}${x.voided_at ? ` on ${formatDateTime(x.voided_at, timezone)}` : ""} – ${x.void_reason}`}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          {corrections.length > 0 && (
            <SectionCard title={`Corrections after payment (${corrections.length})`} icon={Scale}>
              <ul className="divide-y text-sm">
                {corrections.map((x) => {
                  const o = x.old_values as { net_salary?: number; leave_days?: number };
                  const n = x.new_values as { net_salary?: number; leave_days?: number };
                  return (
                    <li key={x.id} className="px-5 py-2.5">
                      <p className="tabular-nums">{money(o.net_salary)} → <strong>{money(n.net_salary)}</strong> <span className="text-xs text-muted-foreground">({Number(o.leave_days)} → {Number(n.leave_days)} deduction days)</span></p>
                      <p className="text-xs text-muted-foreground">{x.reason}</p>
                      <p className="text-[11px] text-muted-foreground">{who(x.corrected_by)} · {formatDateTime(x.created_at, timezone)}</p>
                    </li>
                  );
                })}
              </ul>
            </SectionCard>
          )}

          <SectionCard title="Approved permissions this month" icon={CalendarClock}>
            {permissions.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted-foreground">No approved permissions – no permission deduction.</p>
            ) : (
              <ul className="divide-y">
                {permissions.map((r) => {
                  const leave = Number(r.leave_days_override ?? r.leave_days);
                  return (
                    <li key={r.id}>
                      <Link href={`/attendance/permissions/${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5 text-sm hover:bg-muted/60">
                        <span className="tabular-nums">{formatDay(r.permission_date)}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">{formatClock(r.start_time)} – {formatClock(r.end_time)} · {formatDuration(r.duration_minutes)}</span>
                        <span className="ml-auto text-xs font-medium text-status-pending">{leaveLabel(leave)}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Monthly salary records" icon={FileCheck2}>
            {records.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted-foreground">No monthly records yet. They are created automatically once a salary is set.</p>
            ) : (
              <ul className="divide-y text-sm">
                {records.map((s) => (
                  <li key={s.id}>
                    <Link href={`/salary/${p.id}?month=${s.salary_month.slice(0, 7)}`} className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5 hover:bg-muted/60", s.salary_month.startsWith(month) && "bg-accent/30")}>
                      <span className="w-32 font-medium text-heading">{monthLabel(s.salary_month.slice(0, 7))}</span>
                      <span className="text-xs text-muted-foreground">{money(s.monthly_salary)} − {money(s.total_deduction)} ({Number(s.leave_days)} deduction days)</span>
                      <span className="ml-auto font-semibold text-heading tabular-nums">{money(s.net_salary)}</span>
                      <PaymentStatusBadge status={s.payment_status === "paid" ? "paid" : "unpaid"} />
                      {s.paid_on && <span className="w-full text-[11px] text-muted-foreground">Paid {money(s.paid_amount)} on {formatDay(s.paid_on)}</span>}
                    </Link>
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
                    <p className="text-[11px] text-muted-foreground">{h.working_days_per_month} calculation days · {Number(h.working_hours_per_day)} h/day · {who(h.changed_by)} · {formatDateTime(h.created_at, timezone)}</p>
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
