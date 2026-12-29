import { z } from "zod";

export const EVENT_CATEGORIES = [
  "birthday", "company_program", "company_event", "interview", "guest_visit", "business_meeting", "special_occasion", "other",
] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];

export const EVENT_CATEGORY_META: Record<EventCategory, { label: string; cls: string }> = {
  birthday: { label: "Employee Birthday", cls: "bg-chart-1/10 text-chart-1 border-chart-1/20" },
  company_program: { label: "Company Program", cls: "bg-status-progress/10 text-status-progress border-status-progress/20" },
  company_event: { label: "Company Event", cls: "bg-status-bidding/10 text-status-bidding border-status-bidding/20" },
  interview: { label: "Employee Interview", cls: "bg-status-pending/10 text-status-pending border-status-pending/20" },
  guest_visit: { label: "Guest Visit", cls: "bg-chart-2/10 text-chart-2 border-chart-2/20" },
  business_meeting: { label: "Business Meeting", cls: "bg-status-completed/10 text-status-completed border-status-completed/20" },
  special_occasion: { label: "Special Occasion", cls: "bg-chart-1/10 text-chart-1 border-chart-1/20" },
  other: { label: "Other Event", cls: "bg-muted text-muted-foreground border-border" },
};

export const EVENT_STATUSES = ["scheduled", "completed", "cancelled"] as const;
export const EVENT_STATUS_LABEL: Record<(typeof EVENT_STATUSES)[number], string> = {
  scheduled: "Scheduled",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const text = (max: number) => z.string().trim().max(max).transform((v) => (v === "" ? null : v));
const optTime = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .refine((v) => v === null || /^([01]\d|2[0-3]):[0-5]\d$/.test(v), "Enter a valid time");

export const eventFormSchema = z
  .object({
    title: z.string().trim().min(3, "Title must be at least 3 characters").max(200),
    category: z.enum(EVENT_CATEGORIES, "Choose a category"),
    description: text(5000),
    event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the event date"),
    start_time: optTime,
    end_time: optTime,
    location: text(300),
    assigned_to: z
      .string()
      .transform((v) => (v === "" ? null : v))
      .refine((v) => v === null || z.uuid().safeParse(v).success, "Choose an employee"),
    audience: z.enum(["all", "selected"]),
    participants: z.array(z.uuid()).max(100),
    status: z.enum(EVENT_STATUSES),
    remarks: text(2000),
  })
  .refine((v) => !v.end_time || Boolean(v.start_time), { message: "Add a start time first", path: ["end_time"] })
  .refine((v) => !v.start_time || !v.end_time || v.end_time > v.start_time, { message: "End time must be after start time", path: ["end_time"] })
  .refine((v) => v.audience === "all" || v.participants.length > 0 || Boolean(v.assigned_to), {
    message: "Select at least one participant",
    path: ["participants"],
  });
