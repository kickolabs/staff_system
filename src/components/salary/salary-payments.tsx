"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Loader2, RotateCcw, Scale, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/shared/form-fields";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABEL } from "@/lib/validation/finance";
import { ABSENCE_CLASSIFICATIONS, ABSENCE_LABEL } from "@/lib/salary";
import { applySalaryCorrection, classifyAbsence, markSalaryPaid, voidSalaryPayment } from "@/app/(app)/salary/actions";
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

/** Mark the month's salary as Paid (or record an additional payment). */
export function MarkSalaryPaidDialog({
  recordId,
  employeeId,
  amount,
  today,
  reviewDays,
  additional = false,
}: {
  recordId: string;
  employeeId: string;
  amount: number;
  today: string;
  reviewDays: number;
  additional?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useRun();
  const [form, setForm] = useState({ amount: amount.toFixed(2), paid_on: today, payment_method: "bank_transfer", reference: "", remarks: "" });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const label = additional ? "Record additional payment" : "Mark as Paid";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant={additional ? "outline" : "default"} className={additional ? "" : "bg-brand-gradient text-white hover:opacity-95"} />}>
        <CheckCircle2 /> {label}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>
            {additional
              ? "Adds a payment to this month. The salary stays Paid."
              : "The month's figures are fixed at payment and daily reminders stop. Payment records are kept and can only be voided with a reason."}
          </DialogDescription>
        </DialogHeader>
        {reviewDays > 0 && !additional && (
          <p role="alert" className="rounded-lg border border-yellow-500/30 bg-yellow-400/15 px-3 py-2 text-xs text-yellow-800">
            {reviewDays} day(s) without attendance are not classified yet and are not deducted. Review them first if needed.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs font-medium text-heading">Amount paid (INR)<Input inputMode="decimal" value={form.amount} onChange={set("amount")} /></label>
          <label className="space-y-1 text-xs font-medium text-heading">Payment date<Input type="date" max={today} value={form.paid_on} onChange={set("paid_on")} /></label>
          <label className="space-y-1 text-xs font-medium text-heading">Payment method
            <NativeSelect value={form.payment_method} onChange={set("payment_method")}>
              <option value="">Not set</option>
              {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABEL[m]}</option>)}
            </NativeSelect>
          </label>
          <label className="space-y-1 text-xs font-medium text-heading">Reference / transaction ID<Input maxLength={200} value={form.reference} onChange={set("reference")} /></label>
          <label className="space-y-1 text-xs font-medium text-heading sm:col-span-2">Remarks<Textarea rows={2} maxLength={1000} value={form.remarks} onChange={set("remarks")} /></label>
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button
            disabled={pending}
            className="bg-brand-gradient text-white"
            onClick={() => run(() => markSalaryPaid({ record_id: recordId, employee_id: employeeId, ...form }), () => setOpen(false))}
          >
            {pending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} {label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Void a recorded payment (reason required; the record stays in the history). */
export function VoidSalaryPaymentButton({ paymentId, employeeId }: { paymentId: string; employeeId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { pending, run } = useRun();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="xs" variant="ghost" className="text-destructive" />}>
        <XCircle /> Void
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Void this payment?</DialogTitle>
          <DialogDescription>The payment stays in the history marked as voided. If no payment remains, the month goes back to Unpaid and reminders resume.</DialogDescription>
        </DialogHeader>
        <label className="space-y-1 text-xs font-medium text-heading">Reason (required)<Textarea rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button variant="destructive" disabled={pending} onClick={() => run(() => voidSalaryPayment(paymentId, employeeId, reason), () => setOpen(false))}>
            {pending ? <Loader2 className="animate-spin" /> : <XCircle />} Void payment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Apply the latest calculation to a PAID month – needs a reason, keeps old figures. */
export function ApplyCorrectionButton({ recordId, employeeId }: { recordId: string; employeeId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { pending, run } = useRun();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant="outline" />}>
        <Scale /> Review &amp; apply correction
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Apply salary correction</DialogTitle>
          <DialogDescription>
            This paid month is updated to the latest calculation. The old and new figures, your name and the reason are kept in the correction history.
            Existing payments are not changed.
          </DialogDescription>
        </DialogHeader>
        <label className="space-y-1 text-xs font-medium text-heading">Reason (required)<Textarea rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button disabled={pending} className="bg-brand-gradient text-white" onClick={() => run(() => applySalaryCorrection(recordId, employeeId, reason), () => setOpen(false))}>
            {pending ? <Loader2 className="animate-spin" /> : <Scale />} Apply correction
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Classify a working day without attendance (Management review). */
export function ClassifyDay({ employeeId, date, current }: { employeeId: string; date: string; current: string | null }) {
  const { pending, run } = useRun();
  return (
    <span className="inline-flex items-center gap-1.5">
      <label className="sr-only" htmlFor={`cls-${date}`}>Classify {date}</label>
      <NativeSelect
        id={`cls-${date}`}
        value={current ?? ""}
        disabled={pending}
        className="w-56"
        onChange={(e) => run(() => classifyAbsence(employeeId, date, e.target.value || null))}
      >
        <option value="">Not reviewed (no deduction)</option>
        {ABSENCE_CLASSIFICATIONS.map((c) => <option key={c} value={c}>{ABSENCE_LABEL[c]}</option>)}
      </NativeSelect>
      {current && (
        <Button size="icon-xs" variant="ghost" aria-label={`Clear classification for ${date}`} disabled={pending} onClick={() => run(() => classifyAbsence(employeeId, date, null))}>
          <RotateCcw />
        </Button>
      )}
    </span>
  );
}
