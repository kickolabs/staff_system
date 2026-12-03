"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/shared/form-fields";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { TASK_STATUSES, TASK_STATUS_META, type TaskStatus } from "@/lib/constants";
import { formatDateTime } from "@/lib/format";
import {
  addCustomerMessage,
  deleteTask,
  submitTaskForReview,
  updateTaskStatus,
} from "@/app/(app)/tasks/actions";
import type { ActionResult } from "@/lib/action-result";

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult<unknown>>, onOk?: () => void) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(res.message ?? "Saved");
        onOk?.();
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  return { pending, run };
}

export function StatusControl({ taskId, status }: { taskId: string; status: TaskStatus }) {
  const { pending, run } = useAction();
  return (
    <label className="flex items-center gap-2">
      <span className="text-xs text-muted-foreground">Status</span>
      <NativeSelect
        aria-label="Change task status"
        value={status}
        disabled={pending}
        onChange={(e) => run(() => updateTaskStatus(taskId, e.target.value))}
        className="w-40"
      >
        {TASK_STATUSES.map((s) => (
          <option key={s} value={s}>
            {TASK_STATUS_META[s].label}
          </option>
        ))}
      </NativeSelect>
      {pending && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
    </label>
  );
}

export function AddCustomerMessage({ taskId }: { taskId: string }) {
  const { pending, run } = useAction();
  const [text, setText] = useState("");
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addCustomerMessage(taskId, text), () => setText(""));
      }}
    >
      <label htmlFor="new-customer-message" className="text-xs font-medium text-heading">
        Add customer message
      </label>
      <Textarea
        id="new-customer-message"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        maxLength={20000}
        placeholder="Paste or type the customer's message…"
      />
      <div className="flex justify-end">
        <Button type="submit" size="sm" variant="outline" disabled={pending || !text.trim()}>
          {pending ? <Loader2 className="animate-spin" /> : <Send />} Save message
        </Button>
      </div>
    </form>
  );
}

export function SubmitForReviewButton({ taskId, submittedAt, timezone }: { taskId: string; submittedAt: string | null; timezone: string }) {
  const { pending, run } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => submitTaskForReview(taskId))}>
        {pending ? <Loader2 className="animate-spin" /> : <Send />}
        {submittedAt ? "Submit for review again" : "Submit for review"}
      </Button>
      {submittedAt && (
        <span className="text-xs text-muted-foreground">Last submitted {formatDateTime(submittedAt, timezone)}</span>
      )}
    </div>
  );
}

export function DeleteTaskButton({ taskId, title }: { taskId: string; title: string }) {
  const [pending, start] = useTransition();
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" variant="destructive" />}>
        <Trash2 /> Delete
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete this task?</DialogTitle>
          <DialogDescription>
            “{title}” and its messages, attachments and activity history will be permanently deleted. The audit log keeps a record.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await deleteTask(taskId);
                if (res && !res.ok) toast.error(res.error);
              })
            }
          >
            {pending ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete task
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
