"use client";

import { submitWithoutReset } from "@/lib/form-submit";
import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, NativeSelect } from "@/components/shared/form-fields";
import { BILL_CATEGORIES, BILL_CATEGORY_LABEL, BILL_FREQUENCIES, BILL_FREQUENCY_LABEL, type BillFrequency } from "@/lib/validation/bill";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABEL } from "@/lib/validation/finance";
import { saveBill } from "@/app/(app)/finance/bills/actions";
import type { ActionResult } from "@/lib/action-result";
import type { Tables } from "@/lib/types/database";

export function BillForm({ bill, employees, today }: { bill?: Tables<"bill_records">; employees: { id: string; full_name: string }[]; today: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<ActionResult<{ id: string }> | null, FormData>(saveBill.bind(null, bill?.id ?? null), null);
  const [freq, setFreq] = useState<BillFrequency>((bill?.frequency as BillFrequency) ?? "monthly");

  useEffect(() => {
    if (!state) return;
    if (!state.ok) return void toast.error(state.error);
    toast.success(state.message ?? "Saved");
    router.push(`/finance/bills/${state.data!.id}`);
    router.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const fe = state && !state.ok ? state.fieldErrors ?? {} : {};
  return (
    <form onSubmit={submitWithoutReset(action)} className="space-y-6" noValidate>
      <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <h2 className="mb-4 text-sm font-semibold">Bill</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Bill Name" htmlFor="bill_name" required error={fe.bill_name} className="sm:col-span-2">
            <Input id="bill_name" name="bill_name" maxLength={200} defaultValue={bill?.bill_name} placeholder="e.g. Office Wi-Fi" required aria-invalid={!!fe.bill_name} />
          </Field>
          <Field label="Category" htmlFor="category" error={fe.category}>
            <NativeSelect id="category" name="category" defaultValue={bill?.category ?? "wifi"}>
              {BILL_CATEGORIES.map((c) => <option key={c} value={c}>{BILL_CATEGORY_LABEL[c]}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Provider Name" htmlFor="provider_name" error={fe.provider_name}>
            <Input id="provider_name" name="provider_name" maxLength={200} defaultValue={bill?.provider_name ?? ""} placeholder="e.g. Airtel" />
          </Field>
          <Field label="Account Number / Customer ID" htmlFor="account_number" error={fe.account_number}>
            <Input id="account_number" name="account_number" maxLength={100} defaultValue={bill?.account_number ?? ""} />
          </Field>
          <Field label="Bill Amount (INR)" htmlFor="amount" required error={fe.amount}>
            <Input id="amount" name="amount" inputMode="decimal" defaultValue={bill ? Number(bill.amount).toFixed(2) : ""} placeholder="999.00" required aria-invalid={!!fe.amount} />
          </Field>
          <Field label="Billing Date" htmlFor="billing_date" error={fe.billing_date}>
            <Input id="billing_date" name="billing_date" type="date" defaultValue={bill?.billing_date ?? ""} />
          </Field>
          <Field label="Due Date" htmlFor="due_date" required error={fe.due_date} hint={bill ? "Changing it restarts the schedule from this date" : undefined}>
            <Input id="due_date" name="due_date" type="date" defaultValue={bill?.due_date ?? today} required />
          </Field>
          <Field label="Payment Frequency" htmlFor="frequency" error={fe.frequency}>
            <NativeSelect id="frequency" name="frequency" value={freq} onChange={(e) => setFreq(e.target.value as BillFrequency)}>
              {BILL_FREQUENCIES.map((f) => <option key={f} value={f}>{BILL_FREQUENCY_LABEL[f]}</option>)}
            </NativeSelect>
          </Field>
          {freq === "custom" && (
            <Field label="Every (months)" htmlFor="custom_interval_months" required error={fe.custom_interval_months}>
              <Input id="custom_interval_months" name="custom_interval_months" type="number" min={1} max={36} defaultValue={bill?.custom_interval_months ?? 2} />
            </Field>
          )}
          <Field label="Payment Method" htmlFor="payment_method" error={fe.payment_method}>
            <NativeSelect id="payment_method" name="payment_method" defaultValue={bill?.payment_method ?? ""}>
              <option value="">Not set</option>
              {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABEL[m]}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Reference Number" htmlFor="reference_number" error={fe.reference_number}>
            <Input id="reference_number" name="reference_number" maxLength={100} defaultValue={bill?.reference_number ?? ""} />
          </Field>
          <Field label="Assigned Employee" htmlFor="assigned_to" error={fe.assigned_to} hint="Can see the bill and record payments">
            <NativeSelect id="assigned_to" name="assigned_to" defaultValue={bill?.assigned_to ?? ""}>
              <option value="">Management only</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Remind (days before due)" htmlFor="reminder_days_before" error={fe.reminder_days_before}>
            <Input id="reminder_days_before" name="reminder_days_before" type="number" min={0} max={60} defaultValue={bill?.reminder_days_before ?? 3} />
          </Field>
          <Field label="Remarks" htmlFor="remarks" error={fe.remarks} className="sm:col-span-3">
            <Textarea id="remarks" name="remarks" rows={2} maxLength={2000} defaultValue={bill?.remarks ?? ""} />
          </Field>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">MG-OCC only tracks bills and reminds you – it never makes payments or connects to bank accounts.</p>
      </section>
      {state && !state.ok && <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">{state.error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" render={<Link href={bill ? `/finance/bills/${bill.id}` : "/finance/bills"} />} nativeButton={false}>Cancel</Button>
        <Button type="submit" disabled={pending} className="bg-brand-gradient text-white hover:opacity-95">
          {pending ? <Loader2 className="animate-spin" /> : <Save />} {bill ? "Save changes" : "Add bill"}
        </Button>
      </div>
    </form>
  );
}
