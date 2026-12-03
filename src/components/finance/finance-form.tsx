"use client";

import { submitWithoutReset } from "@/lib/form-submit";
import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileClock, Loader2, Paperclip, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, NativeSelect } from "@/components/shared/form-fields";
import { FINANCE_CATEGORIES, PAYMENT_METHODS, PAYMENT_METHOD_LABEL } from "@/lib/validation/finance";
import { uploadFile, validateFile } from "@/lib/upload";
import { createFinancialRecord, updateFinancialRecord } from "@/app/(app)/finance/actions";
import type { ActionResult } from "@/lib/action-result";
import type { Tables } from "@/lib/types/database";

type Record_ = Tables<"financial_records">;

export function FinanceForm({ mode, record, today }: { mode: "create" | "edit"; record?: Record_; today: string }) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const action = mode === "create" ? createFinancialRecord : updateFinancialRecord.bind(null, record!.id);
  const [state, formAction, pending] = useActionState<ActionResult<{ id: string }> | null, FormData>(action, null);

  useEffect(() => {
    if (!state) return;
    if (!state.ok) {
      toast.error(state.error);
      return;
    }
    const id = state.data?.id;
    if (!id) return;
    (async () => {
      if (files.length) {
        setUploading(true);
        const errors = (await Promise.all(files.map((f) => uploadFile("receipt", id, f)))).filter(Boolean);
        setUploading(false);
        errors.forEach((e) => toast.error(e));
      }
      toast.success(state.message ?? "Saved");
      router.push(`/finance/${id}`);
      router.refresh();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const ok: File[] = [];
    for (const f of Array.from(list)) {
      const err = validateFile("receipt", f);
      if (err) toast.error(err);
      else ok.push(f);
    }
    setFiles((prev) => [...prev, ...ok].slice(0, 10));
    if (fileInput.current) fileInput.current.value = "";
  }

  const fe = state && !state.ok ? state.fieldErrors ?? {} : {};
  const busy = pending || uploading;

  return (
    <form onSubmit={submitWithoutReset(formAction)} className="space-y-6" noValidate>
      <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <h2 className="mb-4 text-sm font-semibold">Transaction</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Transaction Date" htmlFor="transaction_date" required error={fe.transaction_date}>
            <Input id="transaction_date" name="transaction_date" type="date" max={today} defaultValue={record?.transaction_date ?? today} required />
          </Field>
          <Field label="Amount (INR)" htmlFor="amount" required error={fe.amount}>
            <Input
              id="amount"
              name="amount"
              inputMode="decimal"
              placeholder="2499.00"
              defaultValue={record ? Number(record.amount).toFixed(2) : ""}
              required
              aria-invalid={!!fe.amount}
            />
          </Field>
          <Field label="Description" htmlFor="description" required error={fe.description} className="sm:col-span-2">
            <Input id="description" name="description" maxLength={500} defaultValue={record?.description} placeholder="e.g. Software Subscription" required aria-invalid={!!fe.description} />
          </Field>
          <Field label="Category" htmlFor="category" required error={fe.category} hint="Choose from the list or type your own">
            <Input id="category" name="category" list="finance-categories" maxLength={80} defaultValue={record?.category} required aria-invalid={!!fe.category} />
            <datalist id="finance-categories">
              {FINANCE_CATEGORIES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field label="Payment Method" htmlFor="payment_method" required error={fe.payment_method}>
            <NativeSelect id="payment_method" name="payment_method" defaultValue={record?.payment_method ?? ""} required>
              <option value="" disabled>
                Select…
              </option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABEL[m]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Reference Number" htmlFor="reference_number" error={fe.reference_number} hint="Invoice, UPI or transaction reference">
            <Input id="reference_number" name="reference_number" maxLength={100} defaultValue={record?.reference_number ?? ""} />
          </Field>
          <Field label="Remarks" htmlFor="employee_remarks" error={fe.employee_remarks} className="sm:col-span-2">
            <Textarea id="employee_remarks" name="employee_remarks" rows={3} maxLength={2000} defaultValue={record?.employee_remarks ?? ""} />
          </Field>
        </div>

        {mode === "create" && (
          <div className="mt-5 space-y-2">
            <p className="text-xs font-medium text-heading">Supporting receipts</p>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept=".pdf,.jpg,.jpeg,.png,.webp"
              className="sr-only"
              onChange={(e) => addFiles(e.target.files)}
            />
            <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
              <Paperclip /> Add receipt
            </Button>
            <p className="text-xs text-muted-foreground">PDF or image · up to 10 MB each.</p>
            {files.length > 0 && (
              <ul className="divide-y rounded-lg border">
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                    <Paperclip className="size-3.5 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">{f.name}</span>
                    <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remove ${f.name}`} onClick={() => setFiles((p) => p.filter((_, j) => j !== i))}>
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {state && !state.ok && (
        <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {state.error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="ghost" render={<Link href={record ? `/finance/${record.id}` : "/finance"} />} nativeButton={false}>
          Cancel
        </Button>
        <Button type="submit" name="intent" value="draft" variant="outline" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <FileClock />} Save as pending
        </Button>
        <Button type="submit" name="intent" value="submit" disabled={busy} className="bg-brand-gradient text-white hover:opacity-95">
          {busy ? <Loader2 className="animate-spin" /> : <Send />}
          {uploading ? "Uploading receipts…" : "Submit for review"}
        </Button>
      </div>
    </form>
  );
}
