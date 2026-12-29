"use client";

import { submitWithoutReset } from "@/lib/form-submit";
import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, NativeSelect } from "@/components/shared/form-fields";
import {
  REMINDER_CATEGORIES,
  REMINDER_CATEGORY_LABEL,
  REMINDER_FREQUENCIES,
  REMINDER_FREQUENCY_LABEL,
  type ReminderFrequency,
} from "@/lib/validation/reminder";
import { saveReminder } from "@/app/(app)/reminders/actions";
import type { ActionResult } from "@/lib/action-result";
import type { Tables } from "@/lib/types/database";

export function ReminderForm({
  reminder,
  recipientIds = [],
  staff,
  today,
  prefill,
}: {
  reminder?: Tables<"reminders">;
  recipientIds?: string[];
  staff: { id: string; full_name: string; designation: string | null }[];
  today: string;
  prefill?: { title?: string; category?: string; link?: string };
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState<ActionResult<{ id: string }> | null, FormData>(saveReminder.bind(null, reminder?.id ?? null), null);
  const [freq, setFreq] = useState<ReminderFrequency>((reminder?.frequency as ReminderFrequency) ?? "once");

  useEffect(() => {
    if (!state) return;
    if (!state.ok) return void toast.error(state.error);
    toast.success(state.message ?? "Saved");
    router.push(`/reminders/${state.data!.id}`);
    router.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const fe = state && !state.ok ? state.fieldErrors ?? {} : {};

  return (
    <form onSubmit={submitWithoutReset(action)} className="space-y-6" noValidate>
      <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Reminder Title" htmlFor="title" required error={fe.title} className="sm:col-span-2">
            <Input id="title" name="title" maxLength={200} defaultValue={reminder?.title ?? prefill?.title} required aria-invalid={!!fe.title} />
          </Field>
          <Field label="Category" htmlFor="category" error={fe.category}>
            <NativeSelect id="category" name="category" defaultValue={reminder?.category ?? prefill?.category ?? "other"}>
              {REMINDER_CATEGORIES.map((c) => <option key={c} value={c}>{REMINDER_CATEGORY_LABEL[c]}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Notes" htmlFor="notes" error={fe.notes} className="sm:col-span-3">
            <Textarea id="notes" name="notes" rows={3} maxLength={2000} defaultValue={reminder?.notes ?? ""} placeholder="e.g. Pay the Airtel Wi-Fi bill (account 1234)" />
          </Field>
          <Field label="First reminder date" htmlFor="start_date" required error={fe.start_date}>
            <Input id="start_date" name="start_date" type="date" defaultValue={reminder?.start_date ?? today} required />
          </Field>
          <Field label="Time" htmlFor="remind_time" required error={fe.remind_time}>
            <Input id="remind_time" name="remind_time" type="time" defaultValue={reminder?.remind_time?.slice(0, 5) ?? "09:00"} required />
          </Field>
          <Field label="Repeat" htmlFor="frequency" error={fe.frequency}>
            <NativeSelect id="frequency" name="frequency" value={freq} onChange={(e) => setFreq(e.target.value as ReminderFrequency)}>
              {REMINDER_FREQUENCIES.map((f) => <option key={f} value={f}>{REMINDER_FREQUENCY_LABEL[f]}</option>)}
            </NativeSelect>
          </Field>
          {freq === "custom" && (
            <Field label="Every (days)" htmlFor="custom_interval_days" required error={fe.custom_interval_days}>
              <Input id="custom_interval_days" name="custom_interval_days" type="number" min={1} max={365} defaultValue={reminder?.custom_interval_days ?? 14} />
            </Field>
          )}
          <Field label="Link to page (optional)" htmlFor="link" error={fe.link} hint="Opened from the notification, e.g. /b2b/… or /finance" className={freq === "custom" ? "sm:col-span-2" : "sm:col-span-3"}>
            <Input id="link" name="link" maxLength={300} defaultValue={reminder?.link ?? prefill?.link ?? ""} placeholder="/b2b/…" />
          </Field>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Repeating reminders continue until the reminder is marked completed or disabled. Times are Asia/Kolkata.</p>
      </section>

      <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <h2 className="text-sm font-semibold">Who is reminded</h2>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" name="notify_management" defaultChecked={reminder?.notify_management ?? true} className="size-4 accent-[var(--primary)]" />
          Management
        </label>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {staff.map((s) => (
            <label key={s.id} className="flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 hover:bg-muted/60 has-checked:border-ring has-checked:bg-accent/40">
              <input type="checkbox" name="recipients" value={s.id} defaultChecked={recipientIds.includes(s.id)} className="size-4 accent-[var(--primary)]" />
              <span>
                <span className="block text-sm font-medium text-heading">{s.full_name}</span>
                {s.designation && <span className="text-xs text-muted-foreground">{s.designation}</span>}
              </span>
            </label>
          ))}
        </div>
        {fe.recipients && <p className="mt-2 text-xs text-destructive">{fe.recipients}</p>}
      </section>

      {state && !state.ok && <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">{state.error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" render={<Link href={reminder ? `/reminders/${reminder.id}` : "/reminders"} />} nativeButton={false}>Cancel</Button>
        <Button type="submit" disabled={pending} className="bg-brand-gradient text-white hover:opacity-95">
          {pending ? <Loader2 className="animate-spin" /> : <Save />} {reminder ? "Save changes" : "Create reminder"}
        </Button>
      </div>
    </form>
  );
}
