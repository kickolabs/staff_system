/**
 * Salary day types (from the database function salary_month_days) and the
 * classifications Management can give a missing working day.
 * Client-safe: labels and colours only, no data access.
 */
export const DAY_KIND_META: Record<string, { label: string; className: string; paid: boolean }> = {
  present: { label: "Present", className: "bg-status-completed/10 text-status-completed border-status-completed/25", paid: true },
  weekly_holiday: { label: "Sunday – Weekly Holiday", className: "bg-sky-500/10 text-sky-700 border-sky-500/25", paid: true },
  company_holiday: { label: "Company Holiday", className: "bg-violet-500/10 text-violet-700 border-violet-500/25", paid: true },
  absent_review: { label: "No attendance – to review", className: "bg-yellow-400/15 text-yellow-700 border-yellow-500/30", paid: true },
  unpaid_leave: { label: "Unpaid leave", className: "bg-status-blocked/10 text-status-blocked border-status-blocked/25", paid: false },
  half_day_unpaid: { label: "Half day unpaid", className: "bg-orange-500/10 text-orange-600 border-orange-500/25", paid: false },
  paid_leave: { label: "Paid leave", className: "bg-status-completed/10 text-status-completed border-status-completed/25", paid: true },
  permission_leave: { label: "Approved permission leave", className: "bg-orange-500/10 text-orange-600 border-orange-500/25", paid: false },
  before_joining: { label: "Before joining", className: "bg-muted text-muted-foreground border-border", paid: false },
  upcoming: { label: "Upcoming", className: "bg-muted/60 text-muted-foreground border-border", paid: true },
};

export const ABSENCE_CLASSIFICATIONS = ["unpaid_leave", "half_day_unpaid", "paid_leave"] as const;
export type AbsenceClassification = (typeof ABSENCE_CLASSIFICATIONS)[number];
export const ABSENCE_LABEL: Record<AbsenceClassification, string> = {
  unpaid_leave: "Unpaid leave (1 day deducted)",
  half_day_unpaid: "Half day unpaid (½ day deducted)",
  paid_leave: "Paid leave (no deduction)",
};

/** Weekly holidays are the non-working days in Settings (Sunday by default). */
export function weeklyHolidayLabel(date: string): string {
  const day = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", timeZone: "UTC" });
  return `${day} – Weekly Holiday`;
}

/** "1.5" → "1.5 days", "1" → "1 day", "0" → "0 days". */
export function daysLabel(n: number): string {
  const v = Number(n);
  return `${Number.isInteger(v) ? v : v.toFixed(1)} ${v === 1 ? "day" : "days"}`;
}
