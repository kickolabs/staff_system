"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BellOff, BellRing, CheckCircle2, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { completeReminder, deleteReminder, setReminderStatus } from "@/app/(app)/reminders/actions";
import type { ActionResult } from "@/lib/action-result";

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(res.message ?? "Saved");
        router.refresh();
      } else toast.error(res.error);
    });
  return { pending, run };
}

export function CompleteReminderButton({ id }: { id: string }) {
  const { pending, run } = useRun();
  return (
    <Button size="sm" disabled={pending} onClick={() => run(() => completeReminder(id))} className="bg-brand-gradient text-white hover:opacity-95">
      {pending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Mark completed
    </Button>
  );
}

export function ReminderStatusButton({ id, status }: { id: string; status: string }) {
  const { pending, run } = useRun();
  return status === "active" ? (
    <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setReminderStatus(id, "disabled"))}>
      <BellOff /> Disable
    </Button>
  ) : (
    <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setReminderStatus(id, "active"))}>
      <BellRing /> Re-activate
    </Button>
  );
}

export function DeleteReminderButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" variant="destructive" />}>
        <Trash2 /> Delete
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete this reminder?</DialogTitle>
          <DialogDescription>It and its history will be removed. To keep a record, mark it completed or disable it instead.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Keep</DialogClose>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await deleteReminder(id);
                if (res && !res.ok) toast.error(res.error);
              })
            }
          >
            {pending ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
