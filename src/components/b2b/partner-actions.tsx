"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarCheck, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { BUSINESS_STATUSES, BUSINESS_STATUS_LABEL, MOU_STATUSES, MOU_STATUS_LABEL } from "@/lib/validation/b2b";
import { deletePartner, recordFollowUp } from "@/app/(app)/b2b/actions";

/** Record a follow-up: next date, status changes and a dated note. */
export function FollowUpForm({
  id,
  followUpDate,
  businessStatus,
  mouStatus,
}: {
  id: string;
  followUpDate: string | null;
  businessStatus: string;
  mouStatus: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [date, setDate] = useState(followUpDate ?? "");
  const [business, setBusiness] = useState(businessStatus);
  const [mou, setMou] = useState(mouStatus);
  const [note, setNote] = useState("");

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await recordFollowUp({ id, follow_up_date: date, business_status: business, mou_status: mou, note });
          if (res.ok) {
            toast.success(res.message ?? "Saved");
            setNote("");
            router.refresh();
          } else toast.error(res.error);
        });
      }}
    >
      <label className="block space-y-1 text-xs font-medium text-heading">
        Next follow-up date
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label className="block space-y-1 text-xs font-medium text-heading">
        Business status
        <NativeSelect value={business} onChange={(e) => setBusiness(e.target.value)}>
          {BUSINESS_STATUSES.map((s) => <option key={s} value={s}>{BUSINESS_STATUS_LABEL[s]}</option>)}
        </NativeSelect>
      </label>
      <label className="block space-y-1 text-xs font-medium text-heading">
        Agreement / MOU status
        <NativeSelect value={mou} onChange={(e) => setMou(e.target.value)}>
          {MOU_STATUSES.map((s) => <option key={s} value={s}>{MOU_STATUS_LABEL[s]}</option>)}
        </NativeSelect>
      </label>
      <label className="block space-y-1 text-xs font-medium text-heading">
        Note
        <Textarea rows={3} maxLength={5000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What happened in this follow-up?" />
      </label>
      <Button type="submit" size="sm" disabled={pending} className="bg-brand-gradient w-full text-white hover:opacity-95">
        {pending ? <Loader2 className="animate-spin" /> : <CalendarCheck />} Save follow-up
      </Button>
    </form>
  );
}

export function DeletePartnerButton({ id, name }: { id: string; name: string }) {
  const [pending, start] = useTransition();
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" variant="destructive" />}>
        <Trash2 /> Delete
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete {name}?</DialogTitle>
          <DialogDescription>The partner record, history and documents will be permanently deleted. To keep a record, set the status to Closed instead.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Keep partner</DialogClose>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await deletePartner(id);
                if (res && !res.ok) toast.error(res.error);
              })
            }
          >
            {pending ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete partner
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
