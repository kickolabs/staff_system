import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ClipboardCheck, History, Pencil, Receipt, Wallet } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getFinancialRecord } from "@/lib/data/finance";
import { getOrgTimezone, staffNameMap } from "@/lib/data/tasks";
import { SectionCard } from "@/components/dashboard/section-card";
import { FinanceStatusBadge } from "@/components/shared/status-badge";
import { AttachmentManager } from "@/components/shared/attachment-manager";
import { ReviewPanel, SubmitRecordButton } from "@/components/finance/finance-actions";
import { Button } from "@/components/ui/button";
import { PAYMENT_METHOD_LABEL } from "@/lib/validation/finance";
import { FINANCE_STATUS_META } from "@/lib/constants";
import { formatDateTime, formatDay, formatINR } from "@/lib/format";
import { getFinancialAttachmentUrl } from "../actions";
import type { Json } from "@/lib/types/database";

export const metadata = { title: "Financial record" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRACKED: Record<string, string> = {
  status: "Status",
  amount: "Amount",
  description: "Description",
  category: "Category",
  transaction_date: "Transaction date",
  payment_method: "Payment method",
  reference_number: "Reference",
  employee_remarks: "Employee remarks",
  admin_remarks: "Management remarks",
};

function diff(oldData: Json, newData: Json): string[] {
  const o = (oldData ?? {}) as Record<string, unknown>;
  const n = (newData ?? {}) as Record<string, unknown>;
  const show = (v: unknown) => (v == null || v === "" ? "—" : String(v).replace(/_/g, " "));
  return Object.keys(TRACKED)
    .filter((k) => JSON.stringify(o[k] ?? null) !== JSON.stringify(n[k] ?? null))
    .map((k) => `${TRACKED[k]}: ${show(o[k])} → ${show(n[k])}`);
}

export default async function FinanceRecordPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { profile, isSuperAdmin } = await requireSession();
  const supabase = await createClient();
  const [result, names, timezone] = await Promise.all([getFinancialRecord(supabase, id), staffNameMap(), getOrgTimezone()]);
  if (!result) notFound(); // also when RLS hides it
  const { record: r, attachments, audit } = result;
  const name = (uid: string | null) => (uid ? names.get(uid) ?? "Staff member" : "System");
  const isOwner = r.employee_id === profile.id;
  const editable = (isOwner || isSuperAdmin) && r.status !== "approved";

  return (
    <div className="mx-auto max-w-[1100px] space-y-4">
      <Link href="/finance" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to financial records
      </Link>

      <header className="flex flex-wrap items-start gap-3 rounded-2xl border bg-card p-5 shadow-soft">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold break-words">{r.description}</h2>
          <p className="mt-1 text-2xl font-semibold text-heading tabular-nums">{formatINR(Number(r.amount))}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <FinanceStatusBadge status={r.status} />
            <span>{name(r.employee_id)}</span>
            <span>· {formatDay(r.transaction_date)}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {isOwner && r.status === "pending" && <SubmitRecordButton id={r.id} />}
          {editable && (
            <Button size="sm" variant="outline" render={<Link href={`/finance/${r.id}/edit`} />} nativeButton={false}>
              <Pencil /> {r.status === "rejected" ? "Edit & resubmit" : "Edit"}
            </Button>
          )}
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <SectionCard title="Details" icon={Wallet}>
            <dl className="grid gap-x-6 gap-y-3 px-5 py-4 text-sm sm:grid-cols-2">
              {[
                ["Employee Name", name(r.employee_id)],
                ["Transaction Date", formatDay(r.transaction_date)],
                ["Category", r.category],
                ["Amount", `${formatINR(Number(r.amount))} (${r.currency})`],
                ["Payment Method", PAYMENT_METHOD_LABEL[r.payment_method]],
                ["Reference Number", r.reference_number ?? "—"],
                ["Status", FINANCE_STATUS_META[r.status].label],
                ["Created", formatDateTime(r.created_at, timezone)],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-muted-foreground">{k}</dt>
                  <dd className="font-medium break-words text-heading">{v}</dd>
                </div>
              ))}
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted-foreground">Remarks</dt>
                <dd className="whitespace-pre-wrap">{r.employee_remarks ?? "—"}</dd>
              </div>
            </dl>
          </SectionCard>

          <SectionCard title="Supporting receipts" icon={Receipt}>
            <div className="px-5 py-4">
              <AttachmentManager
                kind="receipt"
                parentId={r.id}
                attachments={attachments}
                names={Object.fromEntries(names)}
                timezone={timezone}
                canUpload={(isOwner && r.status !== "approved") || isSuperAdmin}
                getUrl={getFinancialAttachmentUrl}
                uploadLabel="Upload receipt"
                emptyText="No receipts uploaded."
              />
            </div>
          </SectionCard>

          {isSuperAdmin && (
            <SectionCard title="Audit trail" icon={History}>
              {audit.length === 0 ? (
                <p className="px-5 py-6 text-sm text-muted-foreground">No changes recorded.</p>
              ) : (
                <ol className="divide-y">
                  {audit.map((a) => {
                    const lines = a.action === "INSERT" ? ["Record created"] : diff(a.old_data, a.new_data);
                    return (
                      <li key={a.id} className="px-5 py-3">
                        <p className="text-xs text-muted-foreground">
                          <span className="font-medium text-heading">{name(a.actor_id)}</span> · {formatDateTime(a.created_at, timezone)}
                        </p>
                        <ul className="mt-1 space-y-0.5 text-xs">
                          {(lines.length ? lines : ["Updated"]).map((l) => <li key={l}>{l}</li>)}
                        </ul>
                      </li>
                    );
                  })}
                </ol>
              )}
            </SectionCard>
          )}
        </div>

        <aside>
          <SectionCard title={isSuperAdmin ? "Management review" : "Review"} icon={ClipboardCheck}>
            <div className="space-y-3 p-5">
              {r.reviewed_at && (
                <p className="text-xs text-muted-foreground">
                  {FINANCE_STATUS_META[r.status].label} by <span className="font-medium text-heading">{name(r.reviewed_by)}</span> on{" "}
                  {formatDateTime(r.reviewed_at, timezone)}
                </p>
              )}
              {isSuperAdmin ? (
                <ReviewPanel id={r.id} status={r.status} remarks={r.admin_remarks} />
              ) : (
                <>
                  <p className="text-xs font-medium text-heading">Management remarks</p>
                  <p className="text-sm whitespace-pre-wrap">{r.admin_remarks ?? <span className="text-muted-foreground">None yet.</span>}</p>
                  {r.status === "rejected" && (
                    <p className="text-xs text-muted-foreground">You can edit this record and submit it again.</p>
                  )}
                </>
              )}
            </div>
          </SectionCard>
        </aside>
      </div>
    </div>
  );
}
