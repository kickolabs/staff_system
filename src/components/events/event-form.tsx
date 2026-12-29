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
import { EVENT_CATEGORIES, EVENT_CATEGORY_META, EVENT_STATUSES, EVENT_STATUS_LABEL } from "@/lib/validation/event";
import { saveEvent } from "@/app/(app)/events/actions";
import type { ActionResult } from "@/lib/action-result";
import type { Tables } from "@/lib/types/database";

type Staff = { id: string; full_name: string; designation: string | null; role: string };

export function EventForm({
  event,
  participantIds = [],
  staff,
  defaultDate,
}: {
  event?: Tables<"company_events">;
  participantIds?: string[];
  staff: Staff[];
  defaultDate: string;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState<ActionResult<{ id: string }> | null, FormData>(saveEvent.bind(null, event?.id ?? null), null);
  const [audience, setAudience] = useState<"all" | "selected">(event?.audience ?? "all");

  useEffect(() => {
    if (!state) return;
    if (!state.ok) return void toast.error(state.error);
    toast.success(state.message ?? "Saved");
    router.push(`/events/${state.data!.id}`);
    router.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const fe = state && !state.ok ? state.fieldErrors ?? {} : {};
  const employees = staff.filter((s) => s.role === "employee");

  return (
    <form onSubmit={submitWithoutReset(action)} className="space-y-6" noValidate>
      <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <h2 className="mb-4 text-sm font-semibold">Event</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Event Title" htmlFor="title" required error={fe.title} className="sm:col-span-2">
            <Input id="title" name="title" maxLength={200} defaultValue={event?.title} required aria-invalid={!!fe.title} />
          </Field>
          <Field label="Event Category" htmlFor="category" required error={fe.category}>
            <NativeSelect id="category" name="category" defaultValue={event?.category ?? "company_event"}>
              {EVENT_CATEGORIES.map((c) => <option key={c} value={c}>{EVENT_CATEGORY_META[c].label}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Event Description" htmlFor="description" error={fe.description} className="sm:col-span-3">
            <Textarea id="description" name="description" rows={3} maxLength={5000} defaultValue={event?.description ?? ""} />
          </Field>
          <Field label="Event Date" htmlFor="event_date" required error={fe.event_date}>
            <Input id="event_date" name="event_date" type="date" defaultValue={event?.event_date ?? defaultDate} required />
          </Field>
          <Field label="Start Time" htmlFor="start_time" error={fe.start_time} hint="Leave empty for an all-day event">
            <Input id="start_time" name="start_time" type="time" defaultValue={event?.start_time?.slice(0, 5) ?? ""} />
          </Field>
          <Field label="End Time" htmlFor="end_time" error={fe.end_time}>
            <Input id="end_time" name="end_time" type="time" defaultValue={event?.end_time?.slice(0, 5) ?? ""} aria-invalid={!!fe.end_time} />
          </Field>
          <Field label="Location" htmlFor="location" error={fe.location} className="sm:col-span-2">
            <Input id="location" name="location" maxLength={300} defaultValue={event?.location ?? ""} />
          </Field>
          <Field label="Event Status" htmlFor="status" error={fe.status}>
            <NativeSelect id="status" name="status" defaultValue={event?.status ?? "scheduled"}>
              {EVENT_STATUSES.map((s) => <option key={s} value={s}>{EVENT_STATUS_LABEL[s]}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Assigned Employee" htmlFor="assigned_to" error={fe.assigned_to} hint="Person responsible (optional)">
            <NativeSelect id="assigned_to" name="assigned_to" defaultValue={event?.assigned_to ?? ""}>
              <option value="">Nobody</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Remarks" htmlFor="remarks" error={fe.remarks} className="sm:col-span-2">
            <Input id="remarks" name="remarks" maxLength={2000} defaultValue={event?.remarks ?? ""} />
          </Field>
        </div>
      </section>

      <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <h2 className="text-sm font-semibold">Participants</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {(["all", "selected"] as const).map((a) => (
            <label key={a} className="flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm has-checked:border-ring has-checked:bg-accent/40">
              <input type="radio" name="audience" value={a} checked={audience === a} onChange={() => setAudience(a)} className="accent-[var(--primary)]" />
              {a === "all" ? "All staff" : "Selected people"}
            </label>
          ))}
        </div>
        {audience === "selected" && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {staff.map((s) => (
              <label key={s.id} className="flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 hover:bg-muted/60 has-checked:border-ring has-checked:bg-accent/40">
                <input type="checkbox" name="participants" value={s.id} defaultChecked={participantIds.includes(s.id)} className="size-4 accent-[var(--primary)]" />
                <span>
                  <span className="block text-sm font-medium text-heading">{s.full_name}</span>
                  {s.designation && <span className="text-xs text-muted-foreground">{s.designation}</span>}
                </span>
              </label>
            ))}
          </div>
        )}
        {fe.participants && <p className="mt-2 text-xs text-destructive">{fe.participants}</p>}
        <p className="mt-3 text-xs text-muted-foreground">Participants (and the assigned employee) see the event and are notified.</p>
      </section>

      {state && !state.ok && <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">{state.error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" render={<Link href={event ? `/events/${event.id}` : "/events"} />} nativeButton={false}>Cancel</Button>
        <Button type="submit" disabled={pending} className="bg-brand-gradient text-white hover:opacity-95">
          {pending ? <Loader2 className="animate-spin" /> : <Save />} {event ? "Save changes" : "Create event"}
        </Button>
      </div>
    </form>
  );
}
