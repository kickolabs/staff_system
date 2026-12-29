"use client";

import { submitWithoutReset } from "@/lib/form-submit";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarClock, Hourglass, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/shared/form-fields";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { editPermission, submitPermission } from "@/app/(app)/attendance/permission-actions";
import { formatDuration, leaveLabel, minutesBetween, permissionLeaveDays } from "@/lib/permissions";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";

type Initial = { id: string; permission_date: string; start_time: string; end_time: string; reason: string; remarks: string | null };

/** Form for a permission request (employee submit, or Management edit). */
export function PermissionForm({ today, initial, onDone }: { today: string; initial?: Initial; onDone?: () => void }) {
  const router = useRouter();
  const action = initial ? editPermission.bind(null, initial.id) : submitPermission;
  const [state, formAction, pending] = useActionState<ActionResult<{ id: string }> | null, FormData>(action, null);
  const [start, setStart] = useState(initial?.start_time.slice(0, 5) ?? "");
  const [end, setEnd] = useState(initial?.end_time.slice(0, 5) ?? "");

  useEffect(() => {
    if (!state) return;
    if (!state.ok) return void toast.error(state.error);
    toast.success(state.message ?? "Saved");
    onDone?.();
    router.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const minutes = start && end ? minutesBetween(start, end) : null;
  const leave = minutes ? permissionLeaveDays(minutes) : null;
  const fe = state && !state.ok ? state.fieldErrors ?? {} : {};

  return (
    <form onSubmit={submitWithoutReset(formAction)} className="space-y-4" noValidate>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Permission Date" htmlFor="permission_date" required error={fe.permission_date}>
          <Input id="permission_date" name="permission_date" type="date" defaultValue={initial?.permission_date ?? today} required />
        </Field>
        <Field label="Start Time" htmlFor="start_time" required error={fe.start_time}>
          <Input id="start_time" name="start_time" type="time" value={start} onChange={(e) => setStart(e.target.value)} required />
        </Field>
        <Field label="End Time" htmlFor="end_time" required error={fe.end_time}>
          <Input id="end_time" name="end_time" type="time" value={end} onChange={(e) => setEnd(e.target.value)} required aria-invalid={!!fe.end_time} />
        </Field>
      </div>

      <div
        aria-live="polite"
        className={cn(
          "flex flex-wrap items-center gap-x-6 gap-y-1 rounded-xl border px-4 py-3 text-sm",
          leave === null ? "bg-muted/50" : leave === 0 ? "border-status-completed/30 bg-status-completed/5" : "border-status-pending/30 bg-status-pending/5",
        )}
      >
        <span className="flex items-center gap-2">
          <Hourglass className="size-4 text-muted-foreground" />
          Total Permission Hours: <strong className="text-heading tabular-nums">{minutes ? formatDuration(minutes) : "—"}</strong>
        </span>
        <span>
          Leave treatment:{" "}
          <strong className={cn(leave === 0 ? "text-status-completed" : leave ? "text-status-pending" : "text-muted-foreground")}>
            {leave === null ? (start && end ? "End time must be after start time" : "Enter start and end time") : leaveLabel(leave)}
          </strong>
        </span>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Up to 6 hours: no deduction · more than 6 hours: half day · 12 hours: full day. Final leave is decided by Management on approval.
      </p>

      <Field label="Reason for Permission" htmlFor="reason" required error={fe.reason}>
        <Textarea id="reason" name="reason" rows={3} maxLength={1000} defaultValue={initial?.reason} required aria-invalid={!!fe.reason} />
      </Field>
      <Field label="Remarks (optional)" htmlFor="remarks" error={fe.remarks}>
        <Textarea id="remarks" name="remarks" rows={2} maxLength={2000} defaultValue={initial?.remarks ?? ""} />
      </Field>

      <div className="flex justify-end">
        <Button type="submit" disabled={pending} className="bg-brand-gradient text-white hover:opacity-95">
          {pending ? <Loader2 className="animate-spin" /> : <Send />} {initial ? "Save changes" : "Submit request"}
        </Button>
      </div>
    </form>
  );
}

/** "I Need Permission" button + dialog on the employee attendance page. */
export function PermissionRequestButton({ today }: { today: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" className="h-10" />}>
        <CalendarClock /> I Need Permission
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Request permission</DialogTitle>
          <DialogDescription>Management will be notified and will approve or reject your request.</DialogDescription>
        </DialogHeader>
        <PermissionForm today={today} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
