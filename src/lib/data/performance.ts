import "server-only";

import { createClient } from "@/lib/supabase/server";
import { dayStartISO, nextDayStartISO, todayIn } from "@/lib/format";
import { TASK_STATUSES } from "@/lib/constants";
import { PERFORMANCE_RESULTS, isPerformanceResult, type PerformanceResult } from "@/lib/performance";
import { getOrgTimezone, getStaffDirectory } from "@/lib/data/tasks";

/**
 * Task performance (view task_performance, security_invoker): task RLS applies,
 * so employees only ever see and count their own tasks, whatever the URL says.
 */

export type PerformanceCounts = Record<PerformanceResult, number> & { total: number; completed: number };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PerformanceFilters = {
  month: string | null;
  from: string;
  to: string;
  employee: string | null;
  status: (typeof TASK_STATUSES)[number] | null;
  result: PerformanceResult | null;
  error?: string;
};

function monthBounds(month: string) {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

export function parsePerformanceFilters(sp: Record<string, string | undefined>, today: string, allowEmployee: boolean): PerformanceFilters {
  const v = (k: string) => sp[k]?.trim() || null;
  const status = v("status");
  const result = v("result");
  const employee = v("employee");
  const base = {
    employee: allowEmployee && employee && UUID.test(employee) ? employee : null,
    status: (TASK_STATUSES as readonly string[]).includes(status ?? "") ? (status as PerformanceFilters["status"]) : null,
    result: isPerformanceResult(result) ? result : null,
  };
  const from = v("from");
  const to = v("to");
  if (from || to) {
    if (!from || !to || !ISO.test(from) || !ISO.test(to)) return { ...base, month: null, from: today, to: today, error: "Choose both a valid start and end date." };
    if (from > to) return { ...base, month: null, from, to, error: "The start date must be on or before the end date." };
    return { ...base, month: null, from, to };
  }
  const month = v("month") && MONTH.test(v("month")!) ? v("month")! : today.slice(0, 7);
  return { ...base, month, ...monthBounds(month) };
}

export function performanceQuery(f: PerformanceFilters, patch: Partial<Record<"result" | "status" | "employee", string | null>> = {}) {
  const sp = new URLSearchParams();
  if (f.month) sp.set("month", f.month);
  else {
    sp.set("from", f.from);
    sp.set("to", f.to);
  }
  const merged = { employee: f.employee, status: f.status, result: f.result, ...patch };
  for (const [k, val] of Object.entries(merged)) if (val) sp.set(k, val);
  return sp.toString();
}

function emptyCounts(): PerformanceCounts {
  return { total: 0, completed: 0, timely: 0, late: 0, pending: 0, overdue: 0, blocked: 0 };
}

/** Counts of tasks ASSIGNED in [from, to] (org-local dates), per result. */
export async function getPerformanceCounts(from: string | null, to: string | null, employee: string | null = null) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("task_performance_counts", { p_from: from ?? undefined, p_to: to ?? undefined });
  if (error) throw new Error(`Could not load task performance: ${error.message}`);
  const counts = emptyCounts();
  const byEmployee = new Map<string, PerformanceCounts>();
  for (const row of data ?? []) {
    if (!isPerformanceResult(row.result)) continue;
    if (employee && row.assigned_to !== employee) continue;
    const n = Number(row.total);
    const per = byEmployee.get(row.assigned_to) ?? emptyCounts();
    for (const c of [counts, per]) {
      c[row.result] += n;
      c.total += n;
      if (row.result === "timely" || row.result === "late") c.completed += n;
    }
    byEmployee.set(row.assigned_to, per);
  }
  return { counts, byEmployee };
}

export type PerformanceRow = {
  id: string;
  title: string;
  customer_name: string | null;
  assigned_to: string;
  status: (typeof TASK_STATUSES)[number];
  priority: string;
  created_at: string;
  assigned_at: string;
  deadline_at: string | null;
  completed_at: string | null;
  result: PerformanceResult;
  minutes_late: number;
};

export const PERFORMANCE_LIST_LIMIT = 500;

export async function buildPerformanceReport(sp: Record<string, string | undefined>, isSuperAdmin: boolean, limit = PERFORMANCE_LIST_LIMIT) {
  const timezone = await getOrgTimezone();
  const today = todayIn(timezone);
  const filters = parsePerformanceFilters(sp, today, isSuperAdmin);
  const directory = await getStaffDirectory();
  const names = new Map(directory.map((d) => [d.id, d.full_name]));
  if (filters.error) return { filters, timezone, today, directory, names, rows: [] as PerformanceRow[], counts: emptyCounts(), truncated: false };

  const supabase = await createClient();
  let query = supabase
    .from("task_performance")
    .select("id, title, customer_name, assigned_to, status, priority, created_at, assigned_at, deadline_at, completed_at, result, minutes_late")
    .gte("assigned_at", dayStartISO(filters.from, timezone))
    .lt("assigned_at", nextDayStartISO(filters.to, timezone));
  if (filters.employee) query = query.eq("assigned_to", filters.employee);
  if (filters.status) query = query.eq("status", filters.status);
  if (filters.result) query = query.eq("result", filters.result);
  const { data, error } = await query.order("assigned_at", { ascending: false }).limit(limit + 1);
  if (error) throw new Error(`Could not load task performance: ${error.message}`);

  const rows = ((data ?? []) as PerformanceRow[]).filter((r) => (PERFORMANCE_RESULTS as readonly string[]).includes(r.result));
  const truncated = rows.length > limit;
  // Summary counts ignore the status/result filters so the boxes always show the whole period.
  const { counts } = await getPerformanceCounts(filters.from, filters.to, filters.employee);
  return { filters, timezone, today, directory, names, rows: rows.slice(0, limit), counts, truncated };
}
