"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban, CheckCircle2, Loader2, RotateCcw, Trash2 } from "lucide-react";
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
import { deleteEvent, setEventStatus } from "@/app/(app)/events/actions";

export function EventStatusButtons({ id, status }: { id: string; status: "scheduled" | "completed" | "cancelled" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const set = (s: "scheduled" | "completed" | "cancelled") =>
    start(async () => {
      const res = await setEventStatus(id, s);
      if (res.ok) {
        toast.success(res.message ?? "Saved");
        router.refresh();
      } else toast.error(res.error);
    });
  if (status !== "scheduled") {
    return (
      <Button size="sm" variant="outline" disabled={pending} onClick={() => set("scheduled")}>
        {pending ? <Loader2 className="animate-spin" /> : <RotateCcw />} Restore
      </Button>
    );
  }
  return (
    <>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => set("completed")}>
        <CheckCircle2 /> Mark completed
      </Button>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => set("cancelled")}>
        <Ban /> Cancel event
      </Button>
    </>
  );
}

export function DeleteEventButton({ id, title }: { id: string; title: string }) {
  const [pending, start] = useTransition();
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" variant="destructive" />}>
        <Trash2 /> Delete
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete this event?</DialogTitle>
          <DialogDescription>“{title}” will be permanently deleted. To keep a record, cancel it instead.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Keep event</DialogClose>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await deleteEvent(id);
                if (res && !res.ok) toast.error(res.error);
              })
            }
          >
            {pending ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete event
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
