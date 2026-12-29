import { z } from "zod";
import { TASK_STATUSES } from "@/lib/constants";
import { isPerformanceResult, type PerformanceResult } from "@/lib/performance";

export const TASK_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

/** "" → null, trims text. */
const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max.toLocaleString()} characters or fewer`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

const optionalDate = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional()
  .transform((v) => v ?? null)
  .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Enter a valid date");

export const taskFormSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(200, "Title must be 200 characters or fewer"),
  description: optionalText(10000, "Description"),
  customer_name: optionalText(200, "Customer name"),
  customer_contact: optionalText(300, "Customer contact details"),
  assigned_to: z.uuid("Select an employee"),
  priority: z.enum(TASK_PRIORITIES, "Select a priority"),
  status: z.enum(TASK_STATUSES, "Select a status"),
  due_date: optionalDate,
  due_time: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null)
    .refine((v) => v === null || /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(v), "Enter a valid time"),
  customer_message: optionalText(20000, "Customer message"),
  internal_notes: optionalText(20000, "Internal notes"),
}).refine((v) => !v.due_time || Boolean(v.due_date), { message: "Choose a due date for the due time", path: ["due_time"] });

export type TaskFormValues = z.infer<typeof taskFormSchema>;

export const taskStatusSchema = z.enum(TASK_STATUSES);

// ---------------------------------------------------------------------------
// List filters (from URL search params)
// ---------------------------------------------------------------------------
export const PAGE_SIZE = 20;

export type TaskFilters = {
  status: (typeof TASK_STATUSES)[number] | "all";
  employee: string | null;
  customer: string | null;
  priority: TaskPriority | null;
  from: string | null;
  to: string | null;
  q: string | null;
  /** Performance result (view task_performance): timely | late | pending | overdue | blocked. */
  perf: PerformanceResult | null;
  page: number;
};

const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseTaskFilters(sp: Record<string, string | string[] | undefined>): TaskFilters {
  const one = (k: string) => {
    const v = sp[k];
    const s = (Array.isArray(v) ? v[0] : v)?.trim();
    return s ? s.slice(0, 200) : null;
  };
  const status = one("status");
  const priority = one("priority");
  const page = Number.parseInt(one("page") ?? "1", 10);
  const employee = one("employee");
  const from = one("from");
  const to = one("to");
  return {
    status: (TASK_STATUSES as string[]).includes(status ?? "") ? (status as TaskFilters["status"]) : "all",
    employee: employee && uuid.test(employee) ? employee : null,
    customer: one("customer"),
    priority: (TASK_PRIORITIES as readonly string[]).includes(priority ?? "") ? (priority as TaskPriority) : null,
    from: from && isoDate.test(from) ? from : null,
    to: to && isoDate.test(to) ? to : null,
    q: one("q"),
    perf: isPerformanceResult(one("perf")) ? (one("perf") as PerformanceResult) : null,
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 10000) : 1,
  };
}
