"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fieldErrorsFrom, friendlyDbError, type ActionResult } from "@/lib/action-result";
import { NOTIFICATION_EVENT_GROUPS } from "@/lib/notification-channels";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time");

const orgSchema = z
  .object({
    timezone: z.string().refine((tz) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, "Choose a valid timezone"),
    expected_check_in: time,
    check_in_alert_time: time,
    expected_lunch_out: time,
    expected_lunch_in: time,
    expected_check_out: time,
    attendance_reminder_time: time,
    reminder_interval_minutes: z.coerce.number().int().min(5, "At least 5 minutes").max(1440),
    working_days: z.array(z.coerce.number().int().min(1).max(7)).min(1, "Choose at least one working day"),
    default_task_due_time: time,
    task_reminder_interval_hours: z.coerce.number().int().min(1, "At least 1 hour").max(168, "At most 168 hours (7 days)"),
    task_due_soon_hours: z.coerce.number().int().min(0).max(168, "At most 168 hours"),
  })
  .refine((v) => v.check_in_alert_time >= v.expected_check_in, { message: "Alert time must be after the expected check-in", path: ["check_in_alert_time"] })
  .refine((v) => v.expected_lunch_in > v.expected_lunch_out, { message: "Lunch In must be after Lunch Out", path: ["expected_lunch_in"] })
  .refine((v) => v.attendance_reminder_time >= v.expected_check_out, { message: "Reminder must be after the expected check-out", path: ["attendance_reminder_time"] });

export async function updateOrgSettings(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  await requireSuperAdmin();
  const g = (k: string) => fd.get(k);
  const parsed = orgSchema.safeParse({
    timezone: g("timezone"),
    expected_check_in: g("expected_check_in"),
    check_in_alert_time: g("check_in_alert_time"),
    expected_lunch_out: g("expected_lunch_out"),
    expected_lunch_in: g("expected_lunch_in"),
    expected_check_out: g("expected_check_out"),
    attendance_reminder_time: g("attendance_reminder_time"),
    reminder_interval_minutes: g("reminder_interval_minutes"),
    working_days: fd.getAll("working_days"),
    default_task_due_time: g("default_task_due_time"),
    task_reminder_interval_hours: g("task_reminder_interval_hours"),
    task_due_soon_hours: g("task_due_soon_hours"),
  });
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.from("org_settings").update(parsed.data).eq("id", true);
  if (error) return { ok: false, error: friendlyDbError(error, "Settings could not be saved.") };
  revalidatePath("/", "layout");
  return { ok: true, message: "Organisation settings saved" };
}

const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s()-]/g, ""))
  .transform((v) => (v === "" ? null : v))
  .refine((v) => v === null || /^\+[1-9]\d{7,14}$/.test(v), "Use international format, e.g. +919876543210");

const prefsSchema = z.object({
  display_name: z.string().trim().min(2, "Enter a name").max(120),
  mobile_number: phone,
  whatsapp_number: phone,
  email: z
    .string()
    .trim()
    .toLowerCase()
    .transform((v) => (v === "" ? null : v))
    .refine((v) => v === null || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Enter a valid email"),
  preferred_channel: z.enum(["whatsapp", "website", "push", "sms", "email"]),
  whatsapp_enabled: z.boolean(),
  website_enabled: z.boolean(),
  push_enabled: z.boolean(),
  sms_enabled: z.boolean(),
  email_enabled: z.boolean(),
  send_to_all_channels: z.boolean(),
});

const ALL_EVENTS = NOTIFICATION_EVENT_GROUPS.flatMap((g) => g.events.map(([k]) => k));

export async function updateNotificationPreferences(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { profile } = await requireSuperAdmin();
  const on = (k: string) => fd.get(k) === "on";
  const parsed = prefsSchema.safeParse({
    display_name: fd.get("display_name"),
    mobile_number: fd.get("mobile_number") ?? "",
    whatsapp_number: fd.get("whatsapp_number") ?? "",
    email: fd.get("email") ?? "",
    preferred_channel: fd.get("preferred_channel"),
    whatsapp_enabled: on("whatsapp_enabled"),
    website_enabled: on("website_enabled"),
    push_enabled: on("push_enabled"),
    sms_enabled: on("sms_enabled"),
    email_enabled: on("email_enabled"),
    send_to_all_channels: on("send_to_all_channels"),
  });
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };
  const v = parsed.data;
  if (v.whatsapp_enabled && !v.whatsapp_number) return { ok: false, error: "Add a WhatsApp number to enable WhatsApp.", fieldErrors: { whatsapp_number: "Required for WhatsApp" } };
  if (v.sms_enabled && !v.mobile_number) return { ok: false, error: "Add a mobile number to enable SMS.", fieldErrors: { mobile_number: "Required for SMS" } };
  if (v.email_enabled && !v.email) return { ok: false, error: "Add an email address to enable email.", fieldErrors: { email: "Required for email" } };

  // Store only the switched-OFF event types (missing = on).
  const event_types = Object.fromEntries(ALL_EVENTS.filter((e) => fd.get(`event:${e}`) !== "on").map((e) => [e, false]));

  const supabase = await createClient();
  const { error } = await supabase
    .from("notification_preferences")
    .upsert({ profile_id: profile.id, ...v, event_types }, { onConflict: "profile_id" });
  if (error) return { ok: false, error: friendlyDbError(error, "Notification settings could not be saved.") };
  revalidatePath("/settings");
  return { ok: true, message: "Notification settings saved" };
}
