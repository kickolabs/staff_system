/**
 * Report periods (plan §14). Dates are calendar days (YYYY-MM-DD) in the
 * organisation timezone; the report always states the exact range used.
 *   day          – one chosen day (default today)
 *   week         – the last 7 days including today
 *   month        – this calendar month, 1st → today
 *   prev_month   – the whole previous calendar month
 *   three_months – the last three months up to today (same day 3 months ago + 1)
 *   custom       – any start → end date (max 3 years)
 * A task is included when it was CREATED within the range; status counts show
 * each task's status at the time the report is generated.
 */
export const REPORT_PERIODS = [
  { key: "day", label: "One Day" },
  { key: "week", label: "One Week" },
  { key: "month", label: "One Month" },
  { key: "prev_month", label: "Previous Month" },
  { key: "three_months", label: "Last Three Months" },
  { key: "custom", label: "Custom Date Range" },
] as const;

export type ReportPeriod = (typeof REPORT_PERIODS)[number]["key"];

export type ReportRange = { period: ReportPeriod; from: string; to: string; error?: string };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function addDays(date: string, n: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function addMonths(date: string, n: number) {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const target = new Date(Date.UTC(y, m - 1 + n, 1, 12));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0, 12)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

export function resolveReportRange(sp: Record<string, string | undefined>, today: string): ReportRange {
  const period = (REPORT_PERIODS.some((p) => p.key === sp.period) ? sp.period : "month") as ReportPeriod;
  switch (period) {
    case "day": {
      const d = sp.date && ISO.test(sp.date) && sp.date <= today ? sp.date : today;
      return { period, from: d, to: d };
    }
    case "week":
      return { period, from: addDays(today, -6), to: today };
    case "month":
      return { period, from: `${today.slice(0, 8)}01`, to: today };
    case "prev_month": {
      const firstThis = `${today.slice(0, 8)}01`;
      return { period, from: addMonths(firstThis, -1), to: addDays(firstThis, -1) };
    }
    case "three_months":
      return { period, from: addDays(addMonths(today, -3), 1), to: today };
    case "custom": {
      const from = sp.from && ISO.test(sp.from) ? sp.from : null;
      const to = sp.to && ISO.test(sp.to) ? sp.to : null;
      if (!from || !to) return { period, from: from ?? `${today.slice(0, 8)}01`, to: to ?? today, error: "Choose both a start date and an end date." };
      if (from > to) return { period, from, to, error: "The start date must be on or before the end date." };
      if (from < addMonths(to, -36)) return { period, from, to, error: "Custom ranges can cover at most 3 years." };
      return { period, from, to };
    }
  }
}

export function periodLabel(p: ReportPeriod) {
  return REPORT_PERIODS.find((x) => x.key === p)!.label;
}

/** Query string for links between the report, print preview and CSV. */
export function reportQuery(range: ReportRange, employee: string | null) {
  const sp = new URLSearchParams({ period: range.period });
  if (range.period === "day") sp.set("date", range.from);
  if (range.period === "custom") {
    sp.set("from", range.from);
    sp.set("to", range.to);
  }
  if (employee) sp.set("employee", employee);
  return sp.toString();
}
