"use client";

import { submitWithoutReset } from "@/lib/form-submit";
import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileClock, Loader2, Megaphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/shared/form-fields";
import { saveAnnouncement } from "@/app/(app)/news/actions";
import type { ActionResult } from "@/lib/action-result";
import type { Tables } from "@/lib/types/database";

export function AnnouncementForm({
  announcement,
  targetIds = [],
  staff,
  today,
}: {
  announcement?: Tables<"announcements">;
  targetIds?: string[];
  staff: { id: string; full_name: string; designation: string | null }[];
  today: string;
}) {
  const router = useRouter();
  const [audience, setAudience] = useState<"all" | "selected">(announcement?.audience ?? "all");
  const [state, action, pending] = useActionState<ActionResult<{ id: string }> | null, FormData>(
    saveAnnouncement.bind(null, announcement?.id ?? null),
    null,
  );

  useEffect(() => {
    if (!state) return;
    if (!state.ok) return void toast.error(state.error);
    toast.success(state.message ?? "Saved");
    router.push(`/news/${state.data!.id}`);
    router.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const fe = state && !state.ok ? state.fieldErrors ?? {} : {};
  const published = announcement?.status === "published";

  return (
    <form onSubmit={submitWithoutReset(action)} className="space-y-6" noValidate>
      <section className="space-y-4 rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <Field label="Title" htmlFor="title" required error={fe.title}>
          <Input id="title" name="title" maxLength={200} defaultValue={announcement?.title} required aria-invalid={!!fe.title} />
        </Field>
        <Field label="Announcement" htmlFor="body" required error={fe.body}>
          <Textarea id="body" name="body" rows={10} maxLength={20000} defaultValue={announcement?.body} required aria-invalid={!!fe.body} />
        </Field>
        <Field label="Announcement date" htmlFor="publish_date" required error={fe.publish_date} hint="Today publishes immediately. A future date makes it visible (and notifies staff) on that day.">
          <Input id="publish_date" name="publish_date" type="date" min={announcement ? undefined : today} defaultValue={announcement?.publish_at.slice(0, 10) ?? today} className="w-48" />
        </Field>
      </section>

      <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <h2 className="text-sm font-semibold">Audience</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {(["all", "selected"] as const).map((a) => (
            <label key={a} className="flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm has-checked:border-ring has-checked:bg-accent/40">
              <input type="radio" name="audience" value={a} checked={audience === a} onChange={() => setAudience(a)} className="accent-[var(--primary)]" />
              {a === "all" ? "Organisation-wide (all staff)" : "Selected people"}
            </label>
          ))}
        </div>
        {audience === "selected" && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {staff.map((s) => (
              <label key={s.id} className="flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 hover:bg-muted/60 has-checked:border-ring has-checked:bg-accent/40">
                <input type="checkbox" name="targets" value={s.id} defaultChecked={targetIds.includes(s.id)} className="size-4 accent-[var(--primary)]" />
                <span>
                  <span className="block text-sm font-medium text-heading">{s.full_name}</span>
                  {s.designation && <span className="text-xs text-muted-foreground">{s.designation}</span>}
                </span>
              </label>
            ))}
          </div>
        )}
        {fe.targets && <p className="mt-2 text-xs text-destructive">{fe.targets}</p>}
      </section>

      {state && !state.ok && (
        <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">{state.error}</p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" render={<Link href={announcement ? `/news/${announcement.id}` : "/news"} />} nativeButton={false}>Cancel</Button>
        {!published && (
          <Button type="submit" name="intent" value="draft" variant="outline" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <FileClock />} Save draft
          </Button>
        )}
        <Button type="submit" name="intent" value="publish" disabled={pending} className="bg-brand-gradient text-white hover:opacity-95">
          {pending ? <Loader2 className="animate-spin" /> : <Megaphone />} {published ? "Save changes" : "Publish"}
        </Button>
      </div>
    </form>
  );
}
