import Link from "next/link";
import { AlertTriangle, Banknote, CalendarDays, ChevronRight, Lock } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { holidaysForMonth, nextMonthStart, salaryOverview } from "@/lib/data/salary";
import { getOrgTimezone, staffNameMap } from "@/lib/data/tasks";
import { SectionCard } from "@/components/dashboard/section-card";
import { MarkHolidayDialog, NotHolidayButton, RemoveHolidayButton } from "@/components/salary/holiday-manager";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateTime, formatDay, formatINR, todayIn } from "@/lib/format";
import { monthLabel } from "@/lib/performance";
import { daysLabel } from "@/lib/salary";
import { cn } from "@/lib/utils";
import { PaymentStatusBadge } from "@/components/salary/payment-status-badge";

export const metadata = { title: "Salary Management" };

export default async function SalaryPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requireSuperAdmin(); // Management only — enforced server-side and by RLS
  const { month: m } = await searchParams;
  const timezone = await getOrgTimezone();
  const today = todayIn(timezone);
  const month = m && /^\d{4}-\d{2}$/.test(m) ? m : today.slice(0, 7);
  const [rows, holidays, names] = await Promise.all([salaryOverview(month), holidaysForMonth(month), staffNameMap()]);
  const money = (v: number | null | undefined) => (v === null || v === undefined ? "—" : formatINR(Number(v)));
  const last = (() => { const d = new Date(`${nextMonthStart(month)}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); })();

  // Paid months show the figures fixed at payment; others the live calculation.
  const lines = rows.map(({ employee, calc, record }) => {
    const paid = record?.payment_status === "paid";
    const v = paid ? record : calc?.has_salary ? calc : null;
    const status: "paid" | "unpaid" | "none" | "no_salary" = record ? (paid ? "paid" : "unpaid") : calc?.has_salary ? "none" : "no_salary";
    return { employee, calc, record, v, status, review: Number(calc?.review_days ?? 0) };
  });
  const payable = lines.reduce((a, l) => a + Number(l.v?.net_salary ?? 0), 0);
  const unpaid = lines.filter((l) => l.status === "unpaid");
  const current = holidays.decisions.filter((d) => d.status !== "removed");
  const removed = holidays.decisions.filter((d) => d.status === "removed");

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Salary management · {monthLabel(month)}</h2>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Lock className="size-3.5" /> Visible to Management only. Calculated automatically from salary, attendance, holidays and approved leave.
          </p>
        </div>
        <form method="get" action="/salary" className="flex items-center gap-2">
          <Input type="month" name="month" defaultValue={month} max={today.slice(0, 7)} className="h-9 w-44" aria-label="Salary month" />
          <Button type="submit" size="sm" variant="outline">Show</Button>
        </form>
      </div>

      {lines.length > 0 && (
        <section aria-label="Month summary" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {[
            ["Total payable", money(payable)],
            ["Employees", String(lines.length)],
            ["Unpaid", `${unpaid.length} · ${money(unpaid.reduce((a, l) => a + Number(l.v?.net_salary ?? 0), 0))}`],
            ["Days to review", String(lines.reduce((a, l) => a + l.review, 0))],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl border bg-card px-3 py-2.5 shadow-soft">
              <p className="text-[11px] text-muted-foreground">{k}</p>
              <p className="text-base font-semibold text-heading tabular-nums">{v}</p>
            </div>
          ))}
        </section>
      )}

      {lines.length === 0 ? (
        <div className="rounded-2xl border bg-card px-6 py-12 text-center shadow-soft">
          <Banknote className="mx-auto size-8 text-muted-foreground/60" />
          <p className="mt-3 text-sm text-muted-foreground">No active employees. Add staff in Staff Management.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-soft">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead>Staff Name</TableHead>
                <TableHead>Company</TableHead>
                <TableHead className="text-right">Monthly Salary</TableHead>
                <TableHead className="text-right">Daily Salary</TableHead>
                <TableHead className="text-right">Total Attendance</TableHead>
                <TableHead className="text-right">Sundays</TableHead>
                <TableHead className="text-right">Company Holidays</TableHead>
                <TableHead className="text-right">Leave / Absence</TableHead>
                <TableHead className="text-right">Total Deduction</TableHead>
                <TableHead className="text-right">Final Salary</TableHead>
                <TableHead>Payment Status</TableHead>
                <TableHead className="w-8"><span className="sr-only">Open</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map(({ employee: e, v, status, review }) => (
                <TableRow key={e.id}>
                  <TableCell>
                    <Link href={`/salary/${e.id}?month=${month}`} className="font-medium text-heading hover:underline">{e.full_name}</Link>
                    <span className="block text-xs text-muted-foreground">{e.designation ?? e.employee_id}</span>
                  </TableCell>
                  <TableCell className="text-sm">{e.company_name ?? <span className="text-muted-foreground">—</span>}</TableCell>
                  {v ? (
                    <>
                      <TableCell className="text-right text-sm tabular-nums">{money(v.monthly_salary)}</TableCell>
                      <TableCell className="text-right text-sm tabular-nums">{money(v.daily_salary)}</TableCell>
                      <TableCell className="text-right text-sm tabular-nums">{v.attendance_days}</TableCell>
                      <TableCell className="text-right text-sm tabular-nums">{v.weekly_holidays}</TableCell>
                      <TableCell className="text-right text-sm tabular-nums">{v.company_holidays}</TableCell>
                      <TableCell className="text-right text-sm tabular-nums">
                        {daysLabel(Number(v.leave_days))}
                        {review > 0 && status !== "paid" && (
                          <Link href={`/salary/${e.id}?month=${month}#days`} className="mt-0.5 block text-[11px] font-medium text-yellow-700 hover:underline">
                            {review} to review
                          </Link>
                        )}
                      </TableCell>
                      <TableCell className="text-right text-sm text-status-blocked tabular-nums">{money(v.total_deduction)}</TableCell>
                      <TableCell className="text-right text-sm font-semibold text-heading tabular-nums">{money(v.net_salary)}</TableCell>
                    </>
                  ) : (
                    <TableCell colSpan={8} className="text-center text-xs text-status-pending">
                      Salary not set – <Link href={`/salary/${e.id}?month=${month}`} className="font-medium underline">set salary</Link>
                    </TableCell>
                  )}
                  <TableCell><PaymentStatusBadge status={status} /></TableCell>
                  <TableCell>
                    <Link href={`/salary/${e.id}?month=${month}`} aria-label={`Open ${e.full_name}`} className="inline-flex rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-heading">
                      <ChevronRight className="size-4" />
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={9} className="text-right text-xs font-medium">Total payable</TableCell>
                <TableCell className="text-right text-sm font-semibold tabular-nums">{money(payable)}</TableCell>
                <TableCell colSpan={2} />
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Daily Salary = Monthly Salary ÷ 30 (Salary Calculation Days) · Total Deduction = Daily Salary × eligible leave / absence days · Final Salary = Monthly Salary − Total Deduction.
        Sundays and confirmed company holidays are paid. Days without attendance are deducted only after Management classifies them.
        A new Unpaid record is created for every employee on the 1st; daily reminders run for months that have ended until they are marked Paid.
      </p>

      <SectionCard title={`Company holidays · ${monthLabel(month)}`} icon={CalendarDays}>
        <div className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">Sundays are weekly holidays automatically. Confirmed company holidays are paid for everyone.</p>
            <MarkHolidayDialog label="Add company holiday" defaultDate={today.startsWith(month) ? today : `${month}-01`} min={`${month}-01`} max={last} />
          </div>
          {holidays.possible.length > 0 && (
            <div className="rounded-xl border border-yellow-500/30 bg-yellow-400/10 p-3">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-medium text-yellow-800">
                <AlertTriangle className="size-4" /> No employee recorded attendance on {holidays.possible.length} working day(s) – possible company holiday?
              </p>
              <ul className="divide-y divide-yellow-500/20">
                {holidays.possible.map((d) => (
                  <li key={d} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span className="tabular-nums">{formatDay(d)} · {new Date(`${d}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", timeZone: "UTC" })}</span>
                    <span className="flex gap-1">
                      <MarkHolidayDialog date={d} label="Mark as holiday" />
                      <NotHolidayButton date={d} />
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-[11px] text-yellow-800/80">Until reviewed, these days are not deducted from anyone.</p>
            </div>
          )}
          {current.length === 0 ? (
            <p className="text-sm text-muted-foreground">No company holidays this month.</p>
          ) : (
            <ul className="divide-y rounded-xl border">
              {current.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm">
                  <span className="w-28 tabular-nums">{formatDay(h.holiday_date)}</span>
                  <span className={cn("font-medium", h.status === "holiday" ? "text-heading" : "text-muted-foreground")}>
                    {h.status === "holiday" ? h.name : "Reviewed – not a holiday"}
                  </span>
                  {h.notes && <span className="text-xs text-muted-foreground">{h.notes}</span>}
                  <span className="ml-auto text-[11px] text-muted-foreground">{h.created_by ? names.get(h.created_by) ?? "Management" : "—"} · {formatDateTime(h.created_at, timezone)}</span>
                  <RemoveHolidayButton id={h.id} label={h.status === "holiday" ? h.name : "not a holiday"} />
                </li>
              ))}
            </ul>
          )}
          {removed.length > 0 && (
            <details className="text-xs text-muted-foreground">
              <summary className="cursor-pointer">Holiday history ({removed.length} removed)</summary>
              <ul className="mt-2 space-y-1">
                {removed.map((h) => (
                  <li key={h.id}>
                    {formatDay(h.holiday_date)} · {h.name} · removed by {h.removed_by ? names.get(h.removed_by) ?? "Management" : "—"}
                    {h.removed_at ? ` on ${formatDateTime(h.removed_at, timezone)}` : ""} – {h.removed_reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </SectionCard>
    </div>
  );
}
