import Link from "next/link";
import { Banknote, ChevronRight, Lock } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { salaryOverview } from "@/lib/data/salary";
import { getOrgTimezone } from "@/lib/data/tasks";
import { SaveStatementButton } from "@/components/salary/salary-form";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDay, formatINR, todayIn } from "@/lib/format";

export const metadata = { title: "Salary Management" };

export default async function SalaryPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requireSuperAdmin(); // Management only — enforced server-side and by RLS
  const { month: m } = await searchParams;
  const today = todayIn(await getOrgTimezone());
  const month = m && /^\d{4}-\d{2}$/.test(m) ? m : today.slice(0, 7);
  const rows = await salaryOverview(month);
  const money = (v: number | null | undefined) => (v === null || v === undefined ? "—" : formatINR(Number(v)));

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Salary management</h2>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Lock className="size-3.5" /> Visible to Management only. Deductions use approved permissions for the month.
          </p>
        </div>
        <form method="get" action="/salary" className="flex items-center gap-2">
          <Input type="month" name="month" defaultValue={month} className="h-9 w-44" aria-label="Salary month" />
          <Button type="submit" size="sm" variant="outline">Show</Button>
        </form>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-2xl border bg-card px-6 py-12 text-center shadow-soft">
          <Banknote className="mx-auto size-8 text-muted-foreground/60" />
          <p className="mt-3 text-sm text-muted-foreground">No active employees. Add staff in Staff Management.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-soft">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead>Employee Name</TableHead>
                <TableHead>Joining Date</TableHead>
                <TableHead className="text-right">Monthly Salary</TableHead>
                <TableHead className="text-right">Working Days</TableHead>
                <TableHead className="text-right">Daily</TableHead>
                <TableHead className="text-right">Half-Day</TableHead>
                <TableHead className="text-right">Hourly</TableHead>
                <TableHead className="text-right">Leave Days</TableHead>
                <TableHead className="text-right">Total Leave Deductions</TableHead>
                <TableHead className="text-right">Net Salary</TableHead>
                <TableHead>Statement</TableHead>
                <TableHead className="w-8"><span className="sr-only">Open</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ employee: e, calc: c, saved }) => (
                <TableRow key={e.id}>
                  <TableCell>
                    <Link href={`/salary/${e.id}?month=${month}`} className="font-medium text-heading hover:underline">{e.full_name}</Link>
                    <span className="block text-xs text-muted-foreground">{e.designation ?? e.employee_id}</span>
                  </TableCell>
                  <TableCell className="text-xs tabular-nums">{e.joining_date ? formatDay(e.joining_date) : "—"}</TableCell>
                  {c?.has_salary ? (
                    <>
                      <TableCell className="text-right text-sm tabular-nums">{money(c.monthly_salary)}</TableCell>
                      <TableCell className="text-right text-sm tabular-nums">{c.working_days_per_month}</TableCell>
                      <TableCell className="text-right text-sm tabular-nums">{money(c.daily_salary)}</TableCell>
                      <TableCell className="text-right text-sm tabular-nums">{money(c.half_day_salary)}</TableCell>
                      <TableCell className="text-right text-sm tabular-nums">{money(c.hourly_salary)}</TableCell>
                    </>
                  ) : (
                    <TableCell colSpan={5} className="text-center text-xs text-status-pending">
                      Salary not set – <Link href={`/salary/${e.id}?month=${month}`} className="font-medium underline">set salary</Link>
                    </TableCell>
                  )}
                  <TableCell className="text-right text-sm tabular-nums">{Number(c?.leave_days ?? 0)}</TableCell>
                  <TableCell className="text-right text-sm text-status-blocked tabular-nums">{c?.has_salary ? money(c.total_deduction) : "—"}</TableCell>
                  <TableCell className="text-right text-sm font-semibold text-heading tabular-nums">{c?.has_salary ? money(c.net_salary) : "—"}</TableCell>
                  <TableCell>
                    {c?.has_salary ? <SaveStatementButton employeeId={e.id} month={month} saved={Boolean(saved)} /> : <span className="text-xs text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell>
                    <Link href={`/salary/${e.id}?month=${month}`} aria-label={`Open ${e.full_name}`} className="inline-flex rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-heading">
                      <ChevronRight className="size-4" />
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Daily Salary = Monthly Salary ÷ Working Days · Half-Day Deduction = Daily ÷ 2 · Full-Day Deduction = Daily · Hourly = Daily ÷ Working Hours.
        Saved statements are kept as salary calculation history.
      </p>
    </div>
  );
}
