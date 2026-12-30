"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarCheck2, CalendarX2, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { decideCompanyHoliday, removeHolidayDecision } from "@/app/(app)/salary/actions";
import type { ActionResult } from "@/lib/action-result";

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult>, after?: () => void) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(res.message ?? "Saved");
        after?.();
        router.refresh();
      } else toast.error(res.error);
    });
  return { pending, run };
}

/** Confirm a date as a paid company holiday. */
export function MarkHolidayDialog({ date, defaultDate, label = "Mark as company holiday", min, max }: { date?: string; defaultDate?: string; label?: string; min?: string; max?: string }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ date: date ?? defaultDate ?? "", name: "", notes: "" });
  const { pending, run } = useRun();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant={date ? "outline" : "default"} className={date ? "" : "bg-brand-gradient text-white hover:opacity-95"} />}>
        {date ? <CalendarCheck2 /> : <Plus />} {label}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Company holiday</DialogTitle>
          <DialogDescription>A confirmed company holiday is a paid day for every employee: no attendance needed and no salary deduction.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <label className="space-y-1 text-xs font-medium text-heading">Date
            <Input type="date" value={form.date} min={min} max={max} disabled={Boolean(date)} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
          </label>
          <label className="space-y-1 text-xs font-medium text-heading">Holiday name
            <Input maxLength={120} value={form.name} placeholder="e.g. Christmas" onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          </label>
          <label className="space-y-1 text-xs font-medium text-heading">Notes<Textarea rows={2} maxLength={500} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} /></label>
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button disabled={pending} className="bg-brand-gradient text-white" onClick={() => run(() => decideCompanyHoliday({ ...form, holiday: true }), () => setOpen(false))}>
            {pending ? <Loader2 className="animate-spin" /> : <CalendarCheck2 />} Confirm holiday
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "Not a holiday" for a flagged date (each employee's day then goes to review). */
export function NotHolidayButton({ date }: { date: string }) {
  const { pending, run } = useRun();
  return (
    <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => decideCompanyHoliday({ date, holiday: false }))}>
      {pending ? <Loader2 className="animate-spin" /> : <CalendarX2 />} Not a holiday
    </Button>
  );
}

/** Withdraw a holiday decision (reason required; history kept). */
export function RemoveHolidayButton({ id, label }: { id: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { pending, run } = useRun();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="icon-xs" variant="ghost" aria-label={`Remove ${label}`} />}>
        <Trash2 />
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove “{label}”?</DialogTitle>
          <DialogDescription>The decision is kept in the holiday history. Unpaid salaries are recalculated straight away.</DialogDescription>
        </DialogHeader>
        <label className="space-y-1 text-xs font-medium text-heading">Reason (required)<Textarea rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button variant="destructive" disabled={pending} onClick={() => run(() => removeHolidayDecision(id, reason), () => setOpen(false))}>
            {pending ? <Loader2 className="animate-spin" /> : <Trash2 />} Remove
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
