"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban, CheckCircle2, Loader2, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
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
import { addMeetingNote, deleteMeeting, setMeetingStatus } from "@/app/(app)/meetings/actions";

export function MeetingStatusButtons({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [which, setWhich] = useState<string | null>(null);
  const set = (s: "completed" | "cancelled") => {
    setWhich(s);
    start(async () => {
      const res = await setMeetingStatus(id, s);
      setWhich(null);
      if (res.ok) {
        toast.success(res.message ?? "Updated");
        router.refresh();
      } else toast.error(res.error);
    });
  };
  if (status === "completed" || status === "cancelled") return null;
  return (
    <>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => set("completed")}>
        {which === "completed" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Mark completed
      </Button>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => set("cancelled")}>
        {which === "cancelled" ? <Loader2 className="animate-spin" /> : <Ban />} Cancel meeting
      </Button>
    </>
  );
}

export function AddMeetingNote({ id }: { id: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await addMeetingNote(id, text);
          if (res.ok) {
            toast.success(res.message ?? "Saved");
            setText("");
            router.refresh();
          } else toast.error(res.error);
        });
      }}
    >
      <label htmlFor="meeting-note" className="text-xs font-medium text-heading">Add meeting notes</label>
      <Textarea id="meeting-note" rows={4} maxLength={20000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Decisions, action items, follow-ups…" />
      <div className="flex justify-end">
        <Button type="submit" size="sm" variant="outline" disabled={pending || !text.trim()}>
          {pending ? <Loader2 className="animate-spin" /> : <Send />} Save notes
        </Button>
      </div>
    </form>
  );
}

export function DeleteMeetingButton({ id, title }: { id: string; title: string }) {
  const [pending, start] = useTransition();
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" variant="destructive" />}>
        <Trash2 /> Delete
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete this meeting?</DialogTitle>
          <DialogDescription>“{title}”, its notes and documents will be permanently deleted. To keep a record, cancel the meeting instead.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Keep meeting</DialogClose>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await deleteMeeting(id);
                if (res && !res.ok) toast.error(res.error);
              })
            }
          >
            {pending ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete meeting
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
