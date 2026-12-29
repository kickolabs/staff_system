"use client";

import { submitWithoutReset } from "@/lib/form-submit";
import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, Paperclip, Save, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, NativeSelect } from "@/components/shared/form-fields";
import { TASK_STATUSES, TASK_STATUS_META, humanize } from "@/lib/constants";
import { TASK_PRIORITIES } from "@/lib/validation/task";
import { uploadTaskFile, validateTaskFile } from "@/lib/upload";
import { createTask, updateTask } from "@/app/(app)/tasks/actions";
import type { ActionResult } from "@/lib/action-result";
import type { Tables } from "@/lib/types/database";
import { nameWithCompany } from "@/lib/staff-label";

type Task = Tables<"tasks">;
type StaffOption = { id: string; full_name: string; role: string; company_name?: string | null };

type Props = {
  mode: "create" | "edit";
  task?: Task;
  staff: StaffOption[];
  isSuperAdmin: boolean;
  currentUserId: string;
  currentUserName: string;
  defaultAssignee?: string;
  /** Shown as the deadline when no due time is entered, e.g. "06:30 PM". */
  defaultDueTimeLabel?: string;
};

export function TaskForm({ mode, task, staff, isSuperAdmin, currentUserId, currentUserName, defaultAssignee, defaultDueTimeLabel = "06:30 PM" }: Props) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const action = mode === "create" ? createTask : updateTask.bind(null, task!.id);
  const [state, formAction, pending] = useActionState<ActionResult<{ id: string }> | null, FormData>(
    action as (prev: ActionResult<{ id: string }> | null, fd: FormData) => Promise<ActionResult<{ id: string }>>,
    null,
  );

  useEffect(() => {
    if (!state) return;
    if (!state.ok) {
      toast.error(state.error);
      return;
    }
    const id = mode === "create" ? state.data?.id : task!.id;
    if (!id) return;
    (async () => {
      if (files.length) {
        setUploading(true);
        const errors = (await Promise.all(files.map((f) => uploadTaskFile(id, f)))).filter(Boolean);
        setUploading(false);
        errors.forEach((e) => toast.error(e));
      }
      toast.success(state.message ?? "Saved");
      router.push(`/tasks/${id}`);
      router.refresh();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const accepted: File[] = [];
    for (const f of Array.from(list)) {
      const err = validateTaskFile(f);
      if (err) toast.error(err);
      else accepted.push(f);
    }
    setFiles((prev) => [...prev, ...accepted].slice(0, 10));
    if (fileInput.current) fileInput.current.value = "";
  }

  const fe = state && !state.ok ? state.fieldErrors ?? {} : {};
  const busy = pending || uploading;
  const assignable = staff.filter((s) => s.role === "employee" || s.id === currentUserId);

  return (
    <form onSubmit={submitWithoutReset(formAction)} className="space-y-6" noValidate>
      <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <h2 className="mb-4 text-sm font-semibold">Task details</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Task Title" htmlFor="title" required error={fe.title} className="sm:col-span-2">
            <Input id="title" name="title" defaultValue={task?.title} maxLength={200} required aria-invalid={!!fe.title} />
          </Field>
          <Field label="Task Description" htmlFor="description" error={fe.description} className="sm:col-span-2">
            <Textarea id="description" name="description" defaultValue={task?.description ?? ""} rows={4} maxLength={10000} />
          </Field>
          <Field label="Assigned Employee" htmlFor="assigned_to" required error={fe.assigned_to}>
            {isSuperAdmin ? (
              <NativeSelect
                id="assigned_to"
                name="assigned_to"
                defaultValue={task?.assigned_to ?? defaultAssignee ?? ""}
                required
                aria-invalid={!!fe.assigned_to}
              >
                <option value="" disabled>
                  Select employee…
                </option>
                {assignable.map((s) => (
                  <option key={s.id} value={s.id}>
                    {nameWithCompany(s.full_name, s.company_name)}
                    {s.role === "super_admin" ? " (Management)" : ""}
                  </option>
                ))}
              </NativeSelect>
            ) : (
              <>
                <Input id="assigned_to" value={currentUserName} disabled readOnly />
                <input type="hidden" name="assigned_to" value={task?.assigned_to ?? currentUserId} />
              </>
            )}
          </Field>
          <Field label="Priority" htmlFor="priority" required error={fe.priority}>
            <NativeSelect id="priority" name="priority" defaultValue={task?.priority ?? "medium"}>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {humanize(p)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Task Status" htmlFor="status" required error={fe.status}>
            <NativeSelect id="status" name="status" defaultValue={task?.status ?? "pending"}>
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {TASK_STATUS_META[s].label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Due Date" htmlFor="due_date" error={fe.due_date}>
            <Input id="due_date" name="due_date" type="date" defaultValue={task?.due_date ?? ""} />
          </Field>
          <Field label="Due Time" htmlFor="due_time" error={fe.due_time} hint={`Empty = ${defaultDueTimeLabel} (end of day)`}>
            <Input id="due_time" name="due_time" type="time" defaultValue={task?.due_time?.slice(0, 5) ?? ""} />
          </Field>
        </div>
      </section>

      <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <h2 className="mb-4 text-sm font-semibold">Customer</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Customer Name" htmlFor="customer_name" error={fe.customer_name}>
            <Input id="customer_name" name="customer_name" defaultValue={task?.customer_name ?? ""} maxLength={200} />
          </Field>
          <Field label="Customer Contact Details" htmlFor="customer_contact" error={fe.customer_contact} hint="Phone, email or other contact">
            <Input id="customer_contact" name="customer_contact" defaultValue={task?.customer_contact ?? ""} maxLength={300} />
          </Field>
          <Field
            label="Customer Message"
            htmlFor="customer_message"
            error={fe.customer_message}
            className="sm:col-span-2"
            hint={mode === "edit" ? "Changing this saves a new entry in the message history." : "The complete message is visible to Management."}
          >
            <Textarea id="customer_message" name="customer_message" defaultValue={task?.customer_message ?? ""} rows={5} maxLength={20000} />
          </Field>
        </div>
      </section>

      <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <h2 className="mb-4 text-sm font-semibold">Internal</h2>
        <Field label="Internal Notes" htmlFor="internal_notes" error={fe.internal_notes} hint="Visible to the assigned employee and Management only.">
          <Textarea id="internal_notes" name="internal_notes" defaultValue={task?.internal_notes ?? ""} rows={4} maxLength={20000} />
        </Field>

        {mode === "create" && (
          <div className="mt-4 space-y-2">
            <p className="text-xs font-medium text-heading">Attachments (optional)</p>
            <input
              ref={fileInput}
              type="file"
              multiple
              className="sr-only"
              id="task-files"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.txt,.csv"
              onChange={(e) => addFiles(e.target.files)}
            />
            <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
              <Paperclip /> Add files
            </Button>
            <p className="text-xs text-muted-foreground">PDF, images, Word, Excel, text or CSV · up to 10 MB each.</p>
            {files.length > 0 && (
              <ul className="divide-y rounded-lg border">
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                    <Paperclip className="size-3.5 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">{f.name}</span>
                    <span className="text-xs text-muted-foreground">{(f.size / 1024).toFixed(0)} KB</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Remove ${f.name}`}
                      onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                    >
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
        <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {state.error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          variant="outline"
          render={<Link href={mode === "edit" ? `/tasks/${task!.id}` : "/tasks"} />}
          nativeButton={false}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={busy} className="bg-brand-gradient text-white hover:opacity-95">
          {busy ? <Loader2 className="animate-spin" /> : <Save />}
          {uploading ? "Uploading files…" : pending ? "Saving…" : mode === "create" ? "Create task" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
