import { z } from "zod";

export const REMINDER_CATEGORIES = [
  "bill_payment", "meeting", "employee_event", "customer_follow_up", "b2b_follow_up", "company_activity", "other",
] as const;
export type ReminderCategory = (typeof REMINDER_CATEGORIES)[number];
export const REMINDER_CATEGORY_LABEL: Record<ReminderCategory, string> = {
  bill_payment: "Bill Payment",
  meeting: "Meeting",
  employee_event: "Employee Event",
  customer_follow_up: "Customer Follow-up",
  b2b_follow_up: "B2B Partner Follow-up",
  company_activity: "Important Company Activity",
  other: "Other",
};

export const REMINDER_FREQUENCIES = ["once", "daily", "weekly", "monthly", "custom"] as const;
export type ReminderFrequency = (typeof REMINDER_FREQUENCIES)[number];
export const REMINDER_FREQUENCY_LABEL: Record<ReminderFrequency, string> = {
  once: "One-time",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  custom: "Custom (every N days)",
};

export const reminderFormSchema = z
  .object({
    title: z.string().trim().min(3, "Title must be at least 3 characters").max(200),
    category: z.enum(REMINDER_CATEGORIES),
    notes: z.string().trim().max(2000).transform((v) => (v === "" ? null : v)),
    link: z
      .string()
      .trim()
      .transform((v) => (v === "" ? null : v))
      .refine((v) => v === null || /^\/[A-Za-z0-9/_\-?=&.%]*$/.test(v), "Use an MG-OCC page path such as /b2b/… or /tasks/…"),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the first reminder date"),
    remind_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time"),
    frequency: z.enum(REMINDER_FREQUENCIES),
    custom_interval_days: z
      .string()
      .trim()
      .transform((v) => (v === "" ? null : Number(v)))
      .refine((v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 365), "Between 1 and 365 days"),
    notify_management: z.boolean(),
    recipients: z.array(z.uuid()).max(100),
  })
  .refine((v) => v.frequency !== "custom" || v.custom_interval_days !== null, { message: "Enter the number of days", path: ["custom_interval_days"] })
  .refine((v) => v.notify_management || v.recipients.length > 0, { message: "Choose at least one person to remind", path: ["recipients"] });

export function frequencyText(freq: ReminderFrequency, days: number | null) {
  return freq === "custom" ? `Every ${days} day${days === 1 ? "" : "s"}` : REMINDER_FREQUENCY_LABEL[freq];
}
