import { z } from "zod";

export const MEETING_STATUSES = ["scheduled", "in_progress", "completed", "cancelled"] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];
export const MEETING_STATUS_LABEL: Record<MeetingStatus, string> = {
  scheduled: "Scheduled",
  in_progress: "In Progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

const text = (max: number, label: string) =>
  z.string().trim().max(max, `${label} must be ${max.toLocaleString()} characters or fewer`).transform((v) => (v === "" ? null : v));

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, "Enter a valid time");

export const meetingFormSchema = z
  .object({
    title: z.string().trim().min(3, "Title must be at least 3 characters").max(200),
    description: text(5000, "Description"),
    meeting_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the meeting date"),
    start_time: time,
    end_time: time,
    location: text(300, "Location"),
    meeting_link: z
      .string()
      .trim()
      .max(500)
      .transform((v) => (v === "" ? null : v))
      .refine((v) => v === null || /^https:\/\/[^\s]+$/i.test(v), "Meeting link must start with https://"),
    status: z.enum(MEETING_STATUSES),
    participants: z.array(z.uuid()).max(50, "Too many participants"),
  })
  .refine((m) => m.end_time > m.start_time, { message: "End time must be after start time", path: ["end_time"] });

export type MeetingFormValues = z.infer<typeof meetingFormSchema>;
