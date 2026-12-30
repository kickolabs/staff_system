"use client";

import { submitWithoutReset } from "@/lib/form-submit";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, RefreshCw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/shared/form-fields";
import { recalculateSalary, saveSalaryDetails } from "@/app/(app)/salary/actions";
import { formatINR } from "@/lib/format";
import type { ActionResult } from "@/lib/action-result";

type Details = {
  monthly_salary: number;
  salary_effective_date: string;
  working_days_per_month: number;
  working_hours_per_day: number;
  remarks: string | null;
} | null;

export function SalaryForm({ employeeId, details, today }: { employeeId: string; details: Details; today: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<ActionResult<{ id: string }> | null, FormData>(saveSalaryDetails.bind(null, employeeId), null);
  const [monthly, setMonthly] = useState(details ? String(Number(details.monthly_salary)) : "");
  const [days, setDays] = useState(String(details?.working_days_per_month ?? 30));
  const [hours, setHours] = useState(String(Number(details?.working_hours_per_day ?? 8)));

  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      toast.success(state.message ?? "Saved");
      router.refresh();
    } else toast.error(state.error);
  }, [state, router]);

  const m = Number(monthly);
  const d = Number(days);
  const h = Number(hours);
  const valid = m >= 0 && d >= 1 && h > 0 && monthly !== "";
  const daily = valid ? Math.round((m / d) * 100) / 100 : null;
  const fe = state && !state.ok ? state.fieldErrors ?? {} : {};

  return (
    <form onSubmit={submitWithoutReset(action)} className="space-y-4" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Monthly Salary (INR)" htmlFor="monthly_salary" required error={fe.monthly_salary}>
          <Input id="monthly_salary" name="monthly_salary" inputMode="decimal" value={monthly} onChange={(e) => setMonthly(e.target.value)} placeholder="e.g. 25000" required aria-invalid={!!fe.monthly_salary} />
        </Field>
        <Field label="Salary Effective Date" htmlFor="salary_effective_date" required error={fe.salary_effective_date} hint="Months from this date use this salary">
          <Input id="salary_effective_date" name="salary_effective_date" type="date" defaultValue={details?.salary_effective_date ?? today} required />
        </Field>
        <Field label="Salary Calculation Days" htmlFor="working_days_per_month" required error={fe.working_days_per_month} hint="Default 30: daily salary = monthly ÷ 30, every month">
          <Input id="working_days_per_month" name="working_days_per_month" type="number" min={1} max={31} value={days} onChange={(e) => setDays(e.target.value)} />
        </Field>
        <Field label="Working Hours Per Day" htmlFor="working_hours_per_day" error={fe.working_hours_per_day} hint="Used for the hourly salary">
          <Input id="working_hours_per_day" name="working_hours_per_day" type="number" min={1} max={24} step="0.5" value={hours} onChange={(e) => setHours(e.target.value)} />
        </Field>
      </div>
      <dl className="grid grid-cols-3 gap-2 rounded-xl border bg-muted/40 p-3 text-center" aria-live="polite">
        {[
          ["Daily Salary", daily],
          ["Half-Day Salary", daily === null ? null : Math.round((daily / 2) * 100) / 100],
          ["Hourly Salary", daily === null ? null : Math.round((daily / h) * 100) / 100],
        ].map(([label, v]) => (
          <div key={label as string}>
            <dt className="text-[11px] text-muted-foreground">{label as string}</dt>
            <dd className="text-sm font-semibold text-heading tabular-nums">{v === null ? "—" : formatINR(v as number)}</dd>
          </div>
        ))}
      </dl>
      <Field label="Remarks" htmlFor="remarks" error={fe.remarks}>
        <Textarea id="remarks" name="remarks" rows={2} maxLength={1000} defaultValue={details?.remarks ?? ""} />
      </Field>
      <Button type="submit" disabled={pending} className="bg-brand-gradient text-white hover:opacity-95">
        {pending ? <Loader2 className="animate-spin" /> : <Save />} Save salary
      </Button>
    </form>
  );
}

export function RecalculateButton({ employeeId, month, exists }: { employeeId: string; month: string; exists: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await recalculateSalary(employeeId, month);
          if (res.ok) {
            toast.success(res.message ?? "Saved");
            router.refresh();
          } else toast.error(res.error);
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <RefreshCw />} {exists ? "Recalculate" : "Create salary record"}
    </Button>
  );
}
