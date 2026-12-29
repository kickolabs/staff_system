"use client";

import { submitWithoutReset } from "@/lib/form-submit";
import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { AlertTriangle, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, NativeSelect } from "@/components/shared/form-fields";
import { updateNotificationPreferences, updateOrgSettings } from "@/app/(app)/settings/actions";
import type { ActionResult } from "@/lib/action-result";
import type { Tables } from "@/lib/types/database";

function useToastResult(state: ActionResult | null) {
  useEffect(() => {
    if (!state) return;
    if (state.ok) toast.success(state.message ?? "Saved");
    else toast.error(state.error);
  }, [state]);
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function OrgSettingsForm({ settings, timezones }: { settings: Tables<"org_settings">; timezones: string[] }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(updateOrgSettings, null);
  useToastResult(state);
  const fe = state && !state.ok ? state.fieldErrors ?? {} : {};
  const t = (v: string) => v.slice(0, 5);

  return (
    <form onSubmit={submitWithoutReset(action)} className="space-y-5" noValidate>
      <Field label="Organisation timezone" htmlFor="timezone" error={fe.timezone} hint="All attendance times and dates use this timezone.">
        <NativeSelect id="timezone" name="timezone" defaultValue={settings.timezone} className="max-w-sm">
          {timezones.map((tz) => <option key={tz} value={tz}>{tz}</option>)}
        </NativeSelect>
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Expected check-in" htmlFor="expected_check_in" error={fe.expected_check_in}>
          <Input id="expected_check_in" name="expected_check_in" type="time" defaultValue={t(settings.expected_check_in)} />
        </Field>
        <Field label="Check-in alert time" htmlFor="check_in_alert_time" error={fe.check_in_alert_time} hint="Alert if no check-in by then">
          <Input id="check_in_alert_time" name="check_in_alert_time" type="time" defaultValue={t(settings.check_in_alert_time)} />
        </Field>
        <Field label="Reminder interval (minutes)" htmlFor="reminder_interval_minutes" error={fe.reminder_interval_minutes} hint="Gap between repeat alerts (max 3/day)">
          <Input id="reminder_interval_minutes" name="reminder_interval_minutes" type="number" min={5} max={1440} defaultValue={settings.reminder_interval_minutes} />
        </Field>
        <Field label="Expected lunch out" htmlFor="expected_lunch_out" error={fe.expected_lunch_out}>
          <Input id="expected_lunch_out" name="expected_lunch_out" type="time" defaultValue={t(settings.expected_lunch_out)} />
        </Field>
        <Field label="Expected lunch in" htmlFor="expected_lunch_in" error={fe.expected_lunch_in}>
          <Input id="expected_lunch_in" name="expected_lunch_in" type="time" defaultValue={t(settings.expected_lunch_in)} />
        </Field>
        <Field label="Expected check-out" htmlFor="expected_check_out" error={fe.expected_check_out}>
          <Input id="expected_check_out" name="expected_check_out" type="time" defaultValue={t(settings.expected_check_out)} />
        </Field>
        <Field label="Attendance reminder time" htmlFor="attendance_reminder_time" error={fe.attendance_reminder_time} hint="Alert if no check-out by then">
          <Input id="attendance_reminder_time" name="attendance_reminder_time" type="time" defaultValue={t(settings.attendance_reminder_time)} />
        </Field>
      </div>
      <fieldset className="rounded-xl border p-4">
        <legend className="px-1 text-xs font-medium text-heading">Task deadlines &amp; reminders</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Default deadline time" htmlFor="default_task_due_time" error={fe.default_task_due_time} hint="Used when a task has a due date but no time">
            <Input id="default_task_due_time" name="default_task_due_time" type="time" defaultValue={t(settings.default_task_due_time)} />
          </Field>
          <Field label="Overdue reminder every (hours)" htmlFor="task_reminder_interval_hours" error={fe.task_reminder_interval_hours} hint="24 = daily until completed">
            <Input id="task_reminder_interval_hours" name="task_reminder_interval_hours" type="number" min={1} max={168} defaultValue={settings.task_reminder_interval_hours} />
          </Field>
          <Field label="Due-soon reminder (hours before)" htmlFor="task_due_soon_hours" error={fe.task_due_soon_hours} hint="0 = off">
            <Input id="task_due_soon_hours" name="task_due_soon_hours" type="number" min={0} max={168} defaultValue={settings.task_due_soon_hours} />
          </Field>
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-xs font-medium text-heading">Working days</legend>
        <div className="flex flex-wrap gap-2">
          {DAYS.map((d, i) => (
            <label key={d} className="flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm has-checked:border-ring has-checked:bg-accent/40">
              <input type="checkbox" name="working_days" value={i + 1} defaultChecked={settings.working_days.includes(i + 1)} className="accent-[var(--primary)]" />
              {d}
            </label>
          ))}
        </div>
        {fe.working_days && <p className="mt-1 text-xs text-destructive">{fe.working_days}</p>}
      </fieldset>
      <Button type="submit" disabled={pending} className="bg-brand-gradient text-white hover:opacity-95">
        {pending ? <Loader2 className="animate-spin" /> : <Save />} Save organisation settings
      </Button>
    </form>
  );
}

type Prefs = Tables<"notification_preferences"> | null;

export function NotificationPrefsForm({
  prefs,
  defaultName,
  defaultEmail,
  configured,
  groups,
}: {
  prefs: Prefs;
  defaultName: string;
  defaultEmail: string;
  configured: { whatsapp: boolean; push: boolean; sms: boolean; email: boolean };
  groups: { group: string; events: [string, string][] }[];
}) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(updateNotificationPreferences, null);
  useToastResult(state);
  const fe = state && !state.ok ? state.fieldErrors ?? {} : {};
  const off = (prefs?.event_types ?? {}) as Record<string, boolean>;

  const channels: { key: "website" | "whatsapp" | "push" | "sms" | "email"; label: string; ready: boolean; on: boolean }[] = [
    { key: "whatsapp", label: "WhatsApp Business (primary)", ready: configured.whatsapp, on: prefs?.whatsapp_enabled ?? false },
    { key: "website", label: "MG-OCC website (real-time)", ready: true, on: prefs?.website_enabled ?? true },
    { key: "push", label: "Mobile / browser push", ready: configured.push, on: prefs?.push_enabled ?? false },
    { key: "sms", label: "SMS (backup)", ready: configured.sms, on: prefs?.sms_enabled ?? false },
    { key: "email", label: "Email (backup)", ready: configured.email, on: prefs?.email_enabled ?? false },
  ];

  return (
    <form onSubmit={submitWithoutReset(action)} className="space-y-6" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Super Admin name" htmlFor="display_name" error={fe.display_name}>
          <Input id="display_name" name="display_name" defaultValue={prefs?.display_name ?? defaultName} maxLength={120} />
        </Field>
        <Field label="Email address" htmlFor="email" error={fe.email}>
          <Input id="email" name="email" type="email" defaultValue={prefs?.email ?? defaultEmail} />
        </Field>
        <Field label="Primary mobile number" htmlFor="mobile_number" error={fe.mobile_number} hint="International format, e.g. +919876543210">
          <Input id="mobile_number" name="mobile_number" type="tel" defaultValue={prefs?.mobile_number ?? ""} placeholder="+91…" />
        </Field>
        <Field
          label="WhatsApp number"
          htmlFor="whatsapp_number"
          error={fe.whatsapp_number}
          hint={prefs?.whatsapp_number ? (prefs.whatsapp_verified_at ? "Verified" : "Not yet verified – verification is sent once WhatsApp is connected") : "Recipient for WhatsApp alerts"}
        >
          <Input id="whatsapp_number" name="whatsapp_number" type="tel" defaultValue={prefs?.whatsapp_number ?? ""} placeholder="+91…" />
        </Field>
        <Field label="Preferred channel" htmlFor="preferred_channel">
          <NativeSelect id="preferred_channel" name="preferred_channel" defaultValue={prefs?.preferred_channel ?? "whatsapp"}>
            <option value="whatsapp">WhatsApp</option>
            <option value="website">Website</option>
            <option value="push">Push</option>
            <option value="sms">SMS</option>
            <option value="email">Email</option>
          </NativeSelect>
        </Field>
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-semibold">Channels</legend>
        {channels.map((c) => (
          <label key={c.key} className="flex items-center gap-3 rounded-xl border px-3 py-2.5">
            <input type="checkbox" name={`${c.key}_enabled`} defaultChecked={c.on} className="size-4 accent-[var(--primary)]" />
            <span className="flex-1 text-sm text-heading">{c.label}</span>
            {c.ready ? (
              <span className="text-xs text-status-completed">Ready</span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-status-pending">
                <AlertTriangle className="size-3.5" /> Not connected – messages are queued, not sent
              </span>
            )}
          </label>
        ))}
        <label className="flex items-center gap-3 px-1 pt-1 text-sm">
          <input type="checkbox" name="send_to_all_channels" defaultChecked={prefs?.send_to_all_channels ?? false} className="size-4 accent-[var(--primary)]" />
          Send through every enabled channel (otherwise only the first available in priority order: WhatsApp → Push → SMS → Email)
        </label>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Notify me about</legend>
        <div className="grid gap-4 md:grid-cols-2">
          {groups.map((g) => (
            <div key={g.group} className="rounded-xl border p-3">
              <p className="mb-1.5 text-xs font-semibold text-heading">{g.group}</p>
              <div className="space-y-1">
                {g.events.map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name={`event:${key}`} defaultChecked={off[key] !== false} className="size-3.5 accent-[var(--primary)]" />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </fieldset>

      <Button type="submit" disabled={pending} className="bg-brand-gradient text-white hover:opacity-95">
        {pending ? <Loader2 className="animate-spin" /> : <Save />} Save notification settings
      </Button>
    </form>
  );
}
