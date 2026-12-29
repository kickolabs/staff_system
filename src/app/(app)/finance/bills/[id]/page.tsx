import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, History, Paperclip, Pencil, Receipt } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { getBill } from "@/lib/data/bills";
import { getOrgTimezone, staffNameMap } from "@/lib/data/tasks";
import { SectionCard } from "@/components/dashboard/section-card";
import { AttachmentManager } from "@/components/shared/attachment-manager";
import { BillActiveButton, DeleteBillButton, PaymentDialog, VerifyPaymentButtons } from "@/components/bills/bill-actions";
import { Button } from "@/components/ui/button";
import { BILL_CATEGORY_LABEL, BILL_FREQUENCY_LABEL, BILL_STATUS_META, billDisplayStatus, type BillCategory, type BillFrequency } from "@/lib/validation/bill";
import { PAYMENT_METHOD_LABEL } from "@/lib/validation/finance";
import { formatDateTime, formatDay, formatINR, todayIn } from "@/lib/format";
import { getBillAttachmentUrl } from "../actions";
import { cn } from "@/lib/utils";

export const metadata = { title: "Bill" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function BillPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { isSuperAdmin } = await requireSession();
  const [result, names, timezone] = await Promise.all([getBill(id), staffNameMap(), getOrgTimezone()]);
  if (!result) notFound();
  const { bill: b, payments, attachments } = result;
  const today = todayIn(timezone);
  const status = billDisplayStatus(b, today);
  const name = (uid: string | null) => (uid ? names.get(uid) ?? "Staff member" : "—");
  const method = (m: string | null) => (m ? PAYMENT_METHOD_LABEL[m as keyof typeof PAYMENT_METHOD_LABEL] ?? m : "—");
  const canPay = b.is_active && b.cycle_status === "unpaid";

  return (
    <div className="mx-auto max-w-[1100px] space-y-4">
      <Link href="/finance/bills" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to bills
      </Link>
      <header className="flex flex-wrap items-start gap-3 rounded-2xl border bg-card p-5 shadow-soft">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold break-words">{b.bill_name}</h2>
          <p className="mt-1 text-2xl font-semibold text-heading tabular-nums">{formatINR(Number(b.amount))}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium", BILL_STATUS_META[status].cls)}>{BILL_STATUS_META[status].label}</span>
            <span>{b.is_active ? `Due ${formatDay(b.due_date)}` : "Closed"}</span>
            {status === "overdue" && <span className="font-medium text-destructive">· {Math.round((Date.parse(today) - Date.parse(b.due_date)) / 86400000)} day(s) overdue</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canPay && <PaymentDialog billId={b.id} amount={Number(b.amount)} method={b.payment_method} today={today} isSuperAdmin={isSuperAdmin} />}
          {isSuperAdmin && (
            <>
              <Button size="sm" variant="outline" render={<Link href={`/finance/bills/${b.id}/edit`} />} nativeButton={false}>
                <Pencil /> Edit
              </Button>
              {b.frequency !== "once" && <BillActiveButton id={b.id} active={b.is_active} />}
              <DeleteBillButton id={b.id} />
            </>
          )}
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <SectionCard title="Bill details" icon={Receipt}>
            <dl className="grid gap-x-6 gap-y-3 px-5 py-4 text-sm sm:grid-cols-2">
              {[
                ["Provider Name", b.provider_name ?? "—"],
                ["Category", BILL_CATEGORY_LABEL[b.category as BillCategory]],
                ["Account Number / Customer ID", b.account_number ?? "—"],
                ["Payment Frequency", b.frequency === "custom" ? `Every ${b.custom_interval_months} months` : BILL_FREQUENCY_LABEL[b.frequency as BillFrequency]],
                ["Billing Date", b.billing_date ? formatDay(b.billing_date) : "—"],
                ["Due Date", formatDay(b.due_date)],
                ["Payment Method", method(b.payment_method)],
                ["Reference Number", b.reference_number ?? "—"],
                ["Assigned Employee", b.assigned_to ? name(b.assigned_to) : "Management only"],
                ["Reminder", b.reminder_days_before ? `${b.reminder_days_before} day(s) before due` : "On the due date"],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-muted-foreground">{k}</dt>
                  <dd className="font-medium break-words text-heading">{v}</dd>
                </div>
              ))}
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted-foreground">Remarks</dt>
                <dd className="whitespace-pre-wrap">{b.remarks ?? "—"}</dd>
              </div>
            </dl>
          </SectionCard>
          <SectionCard title="Invoices" icon={Paperclip}>
            <div className="px-5 py-4">
              <AttachmentManager kind="bill" parentId={b.id} attachments={attachments} names={Object.fromEntries(names)} timezone={timezone} canUpload getUrl={getBillAttachmentUrl} uploadLabel="Upload invoice" emptyText="No invoices uploaded." />
            </div>
          </SectionCard>
        </div>
        <aside>
          <SectionCard title={`Payment history (${payments.length})`} icon={History}>
            {payments.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted-foreground">No payments recorded.</p>
            ) : (
              <ol className="divide-y">
                {payments.map((p) => (
                  <li key={p.id} className="px-5 py-3 text-sm">
                    <p className="flex items-center justify-between gap-2">
                      <span className="font-medium text-heading tabular-nums">{formatINR(Number(p.amount_paid))}</span>
                      <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-medium", p.status === "paid" ? BILL_STATUS_META.paid.cls : p.status === "pending_verification" ? BILL_STATUS_META.pending_verification.cls : BILL_STATUS_META.overdue.cls)}>
                        {p.status === "paid" ? "Paid" : p.status === "pending_verification" ? "Pending Verification" : "Rejected"}
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      For due {formatDay(p.cycle_due_date)} · paid {formatDay(p.paid_on)} · {method(p.payment_method)}{p.reference_number ? ` · Ref ${p.reference_number}` : ""}
                    </p>
                    <p className="text-[11px] text-muted-foreground">Recorded by {name(p.recorded_by)} · {formatDateTime(p.created_at, timezone)}</p>
                    {p.verified_at && <p className="text-[11px] text-muted-foreground">{p.status === "rejected" ? "Rejected" : "Verified"} by {name(p.verified_by)} · {formatDateTime(p.verified_at, timezone)}{p.review_remarks ? ` – ${p.review_remarks}` : ""}</p>}
                    {p.remarks && <p className="mt-1 text-xs whitespace-pre-wrap">{p.remarks}</p>}
                    {isSuperAdmin && p.status === "pending_verification" && <VerifyPaymentButtons paymentId={p.id} billId={b.id} />}
                  </li>
                ))}
              </ol>
            )}
          </SectionCard>
        </aside>
      </div>
    </div>
  );
}
