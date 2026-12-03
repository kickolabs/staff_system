"use client";

import { submitWithoutReset } from "@/lib/form-submit";
import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Paperclip, Save, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, NativeSelect } from "@/components/shared/form-fields";
import { MEETING_STATUSES, MEETING_STATUS_LABEL } from "@/lib/validation/meeting";
import { uploadFile, validateFile } from "@/lib/upload";
import { createMeeting, updateMeeting } from "@/app/(app)/meetings/actions";
import type { ActionResult } from "@/lib/action-result";
import type { Tables } from "@/lib/types/database";

type Staff = { id: string; full_name: string; designation: string | null; role: string };

export function MeetingForm({
  mode,
  meeting,
  participantIds = [],
  staff,
  currentUserId,
  today,
}: {
  mode: "create" | "edit";
  meeting?: Tables<"meetings">;
  participantIds?: string[];
  staff: Staff[];
  currentUserId: string;
  today: string;
}) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const action = mode === "create" ? createMeeting : updateMeeting.bind(null, meeting!.id);
  const [state, formAction, pending] = useActionState<ActionResult<{ id: string }> | null, FormData>(action, null);

  useEffect(() => {
    if (!state) return;
    if (!state.ok) {
      toast.error(state.error);
      return;
    }
    const id = state.data?.id;
    if (!id) return;
    (async () => {
      if (files.length) {
        setUploading(true);
        const errors = (await Promise.all(files.map((f) => uploadFile("meeting", id, f)))).filter(Boolean);
        setUploading(false);
        errors.forEach((e) => toast.error(e));
      }
      toast.success(state.message ?? "Saved");
      router.push(`/meetings/${id}`);
      router.refresh();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const fe = state && !state.ok ? state.fieldErrors ?? {} : {};
  const busy = pending || uploading;
  const organiser = meeting?.created_by ?? currentUserId;
  const others = staff.filter((s) => s.id !== organiser);

  return (
    <form onSubmit={submitWithoutReset(formAction)} className="space-y-6" noValidate>
      <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <h2 className="mb-4 text-sm font-semibold">Meeting</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Meeting Title" htmlFor="title" required error={fe.title} className="sm:col-span-3">
            <Input id="title" name="title" maxLength={200} defaultValue={meeting?.title} required aria-invalid={!!fe.title} />
          </Field>
          <Field label="Description" htmlFor="description" error={fe.description} className="sm:col-span-3">
            <Textarea id="description" name="description" rows={3} maxLength={5000} defaultValue={meeting?.description ?? ""} />
          </Field>
          <Field label="Meeting Date" htmlFor="meeting_date" required error={fe.meeting_date}>
            <Input id="meeting_date" name="meeting_date" type="date" defaultValue={meeting?.meeting_date ?? today} required />
          </Field>
          <Field label="Start Time" htmlFor="start_time" required error={fe.start_time}>
            <Input id="start_time" name="start_time" type="time" defaultValue={meeting?.start_time?.slice(0, 5) ?? "10:00"} required />
          </Field>
          <Field label="End Time" htmlFor="end_time" required error={fe.end_time}>
            <Input id="end_time" name="end_time" type="time" defaultValue={meeting?.end_time?.slice(0, 5) ?? "11:00"} required aria-invalid={!!fe.end_time} />
          </Field>
          <Field label="Meeting Location" htmlFor="location" error={fe.location} className="sm:col-span-2">
            <Input id="location" name="location" maxLength={300} defaultValue={meeting?.location ?? ""} placeholder="e.g. Head office, conference room" />
          </Field>
          <Field label="Meeting Status" htmlFor="status" error={fe.status}>
            <NativeSelect id="status" name="status" defaultValue={meeting?.status ?? "scheduled"}>
              {MEETING_STATUSES.map((s) => (
                <option key={s} value={s}>{MEETING_STATUS_LABEL[s]}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Meeting Link" htmlFor="meeting_link" error={fe.meeting_link} hint="Google Meet, Zoom or Teams link (https://…)" className="sm:col-span-3">
            <Input id="meeting_link" name="meeting_link" type="url" maxLength={500} defaultValue={meeting?.meeting_link ?? ""} placeholder="https://" aria-invalid={!!fe.meeting_link} />
          </Field>
        </div>
      </section>

      <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <h2 className="text-sm font-semibold">Participants</h2>
        <p className="mb-3 text-xs text-muted-foreground">The organiser is always included. Participants are notified when added and when the meeting changes.</p>
        {others.length === 0 ? (
          <p className="text-sm text-muted-foreground">No other active staff.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {others.map((s) => (
              <label key={s.id} className="flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 hover:bg-muted/60 has-checked:border-ring has-checked:bg-accent/40">
                <input type="checkbox" name="participants" value={s.id} defaultChecked={participantIds.includes(s.id)} className="size-4 accent-[var(--primary)]" />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-heading">
                    {s.full_name} {s.role === "super_admin" && <span className="text-xs font-normal text-muted-foreground">(Management)</span>}
                  </span>
                  {s.designation && <span className="block truncate text-xs text-muted-foreground">{s.designation}</span>}
                </span>
              </label>
            ))}
          </div>
        )}
        {fe.participants && <p className="mt-2 text-xs text-destructive">{fe.participants}</p>}

        {mode === "create" && (
          <div className="mt-5 space-y-2">
            <p className="text-xs font-medium text-heading">Meeting documents (optional)</p>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.ppt,.pptx,.txt"
              className="sr-only"
              onChange={(e) => {
                const ok: File[] = [];
                for (const f of Array.from(e.target.files ?? [])) {
                  const err = validateFile("meeting", f);
                  if (err) toast.error(err);
                  else ok.push(f);
                }
                setFiles((p) => [...p, ...ok].slice(0, 10));
                e.target.value = "";
              }}
            />
            <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
              <Paperclip /> Add documents
            </Button>
            {files.length > 0 && (
              <ul className="divide-y rounded-lg border">
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                    <Paperclip className="size-3.5 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">{f.name}</span>
                    <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remove ${f.name}`} onClick={() => setFiles((p) => p.filter((_, j) => j !== i))}>
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {state && !state.ok && (
        <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">{state.error}</p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" render={<Link href={meeting ? `/meetings/${meeting.id}` : "/meetings"} />} nativeButton={false}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy} className="bg-brand-gradient text-white hover:opacity-95">
          {busy ? <Loader2 className="animate-spin" /> : <Save />}
          {uploading ? "Uploading documents…" : mode === "create" ? "Create meeting" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
