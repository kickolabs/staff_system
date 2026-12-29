import { z } from "zod";

export const MEETING_STATUSES = ["scheduled", "in_progress", "completed", "cancelled"] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];
export const MEETING_STATUS_LABEL: Record<MeetingStatus, string> = {
  scheduled: "Scheduled",
  in_progress: "In Progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const MEETING_PLATFORMS = ["in_person", "google_meet", "zoom", "teams", "phone", "other"] as const;
export type MeetingPlatform = (typeof MEETING_PLATFORMS)[number];
export const MEETING_PLATFORM_LABEL: Record<MeetingPlatform, string> = {
  in_person: "In person",
  google_meet: "Google Meet",
  zoom: "Zoom",
  teams: "Microsoft Teams",
  phone: "Phone call",
  other: "Other online",
};
export const GOOGLE_MEET_URL = /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}(\?.*)?$/i;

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
    platform: z.enum(MEETING_PLATFORMS),
    participants: z.array(z.uuid()).max(50, "Too many participants"),
  })
  .refine((m) => m.end_time > m.start_time, { message: "End time must be after start time", path: ["end_time"] })
  .refine((m) => m.platform !== "google_meet" || m.meeting_link === null || GOOGLE_MEET_URL.test(m.meeting_link), {
    message: "Enter a Google Meet link like https://meet.google.com/abc-defg-hij",
    path: ["meeting_link"],
  });

export type MeetingFormValues = z.infer<typeof meetingFormSchema>;
