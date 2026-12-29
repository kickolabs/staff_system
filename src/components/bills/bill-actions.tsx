"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, CircleSlash, Loader2, Play, Trash2, XCircle } from "lucide-react";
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
import { PAYMENT_METHODS, PAYMENT_METHOD_LABEL } from "@/lib/validation/finance";
import { deleteBill, recordPayment, setBillActive, verifyPayment } from "@/app/(app)/finance/bills/actions";

/** Mark as Paid (Management) / Record payment (assigned employee → verification). */
export function PaymentDialog({ billId, amount, method, today, isSuperAdmin }: { billId: string; amount: number; method: string | null; today: string; isSuperAdmin: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [form, setForm] = useState({ amount: amount.toFixed(2), paid_on: today, payment_method: method ?? "", reference_number: "", remarks: "" });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const label = isSuperAdmin ? "Mark as Paid" : "Record payment";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" className="bg-brand-gradient text-white hover:opacity-95" />}>
        <CheckCircle2 /> {label}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>
            {isSuperAdmin ? "The bill is marked paid and its next payment is scheduled automatically." : "Management will verify this payment before the bill is marked paid."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs font-medium text-heading">Amount paid (INR)<Input inputMode="decimal" value={form.amount} onChange={set("amount")} /></label>
          <label className="space-y-1 text-xs font-medium text-heading">Paid on<Input type="date" max={today} value={form.paid_on} onChange={set("paid_on")} /></label>
          <label className="space-y-1 text-xs font-medium text-heading">Payment method
            <NativeSelect value={form.payment_method} onChange={set("payment_method")}>
              <option value="">Not set</option>
              {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABEL[m]}</option>)}
            </NativeSelect>
          </label>
          <label className="space-y-1 text-xs font-medium text-heading">Reference number<Input maxLength={100} value={form.reference_number} onChange={set("reference_number")} /></label>
          <label className="space-y-1 text-xs font-medium text-heading sm:col-span-2">Remarks<Textarea rows={2} maxLength={2000} value={form.remarks} onChange={set("remarks")} /></label>
        </div>
        <p className="text-[11px] text-muted-foreground">Upload the invoice or receipt in the Invoices section of the bill.</p>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button
            disabled={pending}
            className="bg-brand-gradient text-white"
            onClick={() =>
              start(async () => {
                const res = await recordPayment({ bill_id: billId, ...form });
                if (res.ok) {
                  toast.success(res.message ?? "Saved");
                  setOpen(false);
                  router.refresh();
                } else toast.error(res.error);
              })
            }
          >
            {pending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} {label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function VerifyPaymentButtons({ paymentId, billId }: { paymentId: string; billId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [reason, setReason] = useState("");
  const run = (approve: boolean) =>
    start(async () => {
      const res = await verifyPayment(paymentId, billId, approve, reason);
      if (res.ok) {
        toast.success(res.message ?? "Saved");
        router.refresh();
      } else toast.error(res.error);
    });
  return (
    <div className="mt-2 space-y-2">
      <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Remarks (required to reject)" className="h-8 text-xs" />
      <div className="flex gap-2">
        <Button size="xs" disabled={pending} onClick={() => run(true)} className="bg-brand-gradient text-white">
          <CheckCircle2 /> Verify
        </Button>
        <Button size="xs" variant="destructive" disabled={pending} onClick={() => run(false)}>
          <XCircle /> Reject
        </Button>
      </div>
    </div>
  );
}

export function BillActiveButton({ id, active }: { id: string; active: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await setBillActive(id, !active);
          if (res.ok) {
            toast.success(res.message ?? "Saved");
            router.refresh();
          } else toast.error(res.error);
        })
      }
    >
      {active ? <><CircleSlash /> Stop bill</> : <><Play /> Re-activate</>}
    </Button>
  );
}

export function DeleteBillButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" variant="destructive" />}>
        <Trash2 /> Delete
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete this bill?</DialogTitle>
          <DialogDescription>The bill, its payment history and invoices will be permanently deleted. To keep the history, stop the bill instead.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Keep</DialogClose>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await deleteBill(id);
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
