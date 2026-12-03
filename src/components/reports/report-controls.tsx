"use client";

import { useState } from "react";
import { FileBarChart, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/shared/form-fields";
import { REPORT_PERIODS, type ReportPeriod } from "@/lib/reports";

/** Period / employee picker. Plain GET form: every report has a shareable URL. */
export function ReportControls({
  period,
  date,
  from,
  to,
  employee,
  employees,
  today,
}: {
  period: ReportPeriod;
  date: string;
  from: string;
  to: string;
  employee: string | null;
  employees: { id: string; full_name: string }[] | null;
  today: string;
}) {
  const [p, setP] = useState<ReportPeriod>(period);
  return (
    <form method="get" action="/reports" className="no-print rounded-2xl border bg-card p-4 shadow-soft">
      <fieldset>
        <legend className="mb-2 text-xs font-medium text-heading">Reporting period</legend>
        <div className="flex flex-wrap gap-2">
          {REPORT_PERIODS.map((r) => (
            <label
              key={r.key}
              className="flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium has-checked:border-transparent has-checked:bg-[linear-gradient(120deg,var(--brand-from),var(--brand-to))] has-checked:text-white"
            >
              <input type="radio" name="period" value={r.key} checked={p === r.key} onChange={() => setP(r.key)} className="sr-only" />
              {r.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        {p === "day" && (
          <label className="space-y-1 text-xs text-muted-foreground">
            Date
            <Input type="date" name="date" defaultValue={date} max={today} className="h-9 w-44" />
          </label>
        )}
        {p === "custom" && (
          <>
            <label className="space-y-1 text-xs text-muted-foreground">
              Start date
              <Input type="date" name="from" defaultValue={from} max={today} className="h-9 w-44" required />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              End date
              <Input type="date" name="to" defaultValue={to} max={today} className="h-9 w-44" required />
            </label>
          </>
        )}
        {employees && (
          <label className="space-y-1 text-xs text-muted-foreground">
            Employee
            <NativeSelect name="employee" defaultValue={employee ?? ""} className="w-52">
              <option value="">All employees (organisation)</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
            </NativeSelect>
          </label>
        )}
        <Button type="submit" className="bg-brand-gradient h-9 text-white hover:opacity-95">
          <FileBarChart /> Generate report
        </Button>
      </div>
    </form>
  );
}

export function PrintButton({ label = "Print" }: { label?: string }) {
  return (
    <Button variant="outline" onClick={() => window.print()}>
      <Printer /> {label}
    </Button>
  );
}
