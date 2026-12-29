import Link from "next/link";
import { Plus, Receipt } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { listBills, recentPayments } from "@/lib/data/bills";
import { getOrgTimezone, staffNameMap } from "@/lib/data/tasks";
import { FinanceTabs } from "@/components/bills/finance-tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
  BILL_CATEGORY_LABEL,
  BILL_FREQUENCY_LABEL,
  BILL_STATUS_META,
  billDisplayStatus,
  type BillCategory,
  type BillDisplayStatus,
  type BillFrequency,
} from "@/lib/validation/bill";
import { formatDateTime, formatDay, formatINR, todayIn } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Bills & recurring payments" };

const TABS: { key: BillDisplayStatus | "all"; label: string }[] = [
  { key: "all", label: "All active" },
  { key: "upcoming", label: "Upcoming" },
  { key: "due", label: "Due" },
  { key: "overdue", label: "Overdue" },
  { key: "pending_verification", label: "Pending Verification" },
  { key: "paid", label: "Paid" },
];

function StatusBadge({ status }: { status: BillDisplayStatus }) {
  return <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap", BILL_STATUS_META[status].cls)}>{BILL_STATUS_META[status].label}</span>;
}

export default async function BillsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { isSuperAdmin } = await requireSession();
  const { status: s } = await searchParams;
  const tab = (TABS.some((t) => t.key === s) ? s : "all") as BillDisplayStatus | "all";
  const timezone = await getOrgTimezone();
  const today = todayIn(timezone);
  const [bills, names] = await Promise.all([listBills(), staffNameMap()]);
  const withStatus = bills.map((b) => ({ ...b, display: billDisplayStatus(b, today) }));
  const active = withStatus.filter((b) => b.display !== "paid");
  const counts = Object.fromEntries(TABS.map((t) => [t.key, t.key === "all" ? active.length : withStatus.filter((b) => b.display === t.key).length]));
  const sum = (list: typeof withStatus) => list.reduce((n, b) => n + Number(b.amount), 0);
  const payments = tab === "paid" ? await recentPayments() : [];
  const shown = tab === "all" ? active : withStatus.filter((b) => b.display === tab);

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <FinanceTabs active="bills" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Bills &amp; recurring payments</h2>
          <p className="text-sm text-muted-foreground">Subscriptions, utilities and renewals. Tracking and reminders only – no payments are made from MG-OCC.</p>
        </div>
        {isSuperAdmin && (
          <Button render={<Link href="/finance/bills/new" />} nativeButton={false} className="bg-brand-gradient text-white hover:opacity-95">
            <Plus /> Add bill
          </Button>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(["overdue", "due", "upcoming", "pending_verification"] as const).map((k) => {
          const list = withStatus.filter((b) => b.display === k);
          return (
            <Link key={k} href={`/finance/bills?status=${k}`} className="rounded-2xl border bg-card p-3 shadow-soft hover:border-ring/60">
              <dt className="text-xs text-muted-foreground">{BILL_STATUS_META[k].label}</dt>
              <dd className="text-lg font-semibold text-heading tabular-nums">{list.length} <span className="text-sm font-normal text-muted-foreground">· {formatINR(sum(list))}</span></dd>
            </Link>
          );
        })}
      </dl>

      <nav aria-label="Bill status" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === "all" ? "/finance/bills" : `/finance/bills?status=${t.key}`}
            aria-current={tab === t.key ? "page" : undefined}
            className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium", tab === t.key ? "bg-brand-gradient border-transparent text-white" : "bg-card hover:bg-muted")}
          >
            {t.label} <span className={cn("tabular-nums", tab !== t.key && "text-muted-foreground")}>{counts[t.key]}</span>
          </Link>
        ))}
      </nav>

      {tab === "paid" && (
        <section className="overflow-hidden rounded-2xl border bg-card shadow-soft">
          <h3 className="border-b px-5 py-3 text-sm font-semibold">Payment history</h3>
          {payments.length === 0 ? (
            <p className="px-5 py-6 text-sm text-muted-foreground">No payments recorded yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead>Bill</TableHead>
                  <TableHead>For due date</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Paid on</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Recorded</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => {
                  const b = p.bill_records as { bill_name: string; provider_name: string | null } | null;
                  return (
                    <TableRow key={p.id}>
                      <TableCell><Link href={`/finance/bills/${p.bill_id}`} className="font-medium text-heading hover:underline">{b?.bill_name ?? "Bill"}</Link></TableCell>
                      <TableCell className="text-xs tabular-nums">{formatDay(p.cycle_due_date)}</TableCell>
                      <TableCell className="text-right text-sm tabular-nums">{formatINR(Number(p.amount_paid))}</TableCell>
                      <TableCell className="text-xs tabular-nums">{formatDay(p.paid_on)}</TableCell>
                      <TableCell>
                        <StatusBadge status={p.status === "paid" ? "paid" : p.status === "pending_verification" ? "pending_verification" : "overdue"} />
                        {p.status === "rejected" && <span className="ml-1 text-[11px] text-muted-foreground">rejected</span>}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{p.recorded_by ? names.get(p.recorded_by) ?? "Staff" : "—"} · {formatDateTime(p.created_at, timezone)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </section>
      )}

      {(tab !== "paid" || shown.length > 0) && (
        shown.length === 0 ? (
          <div className="rounded-2xl border bg-card px-6 py-14 text-center shadow-soft">
            <Receipt className="mx-auto size-8 text-muted-foreground/60" />
            <p className="mt-3 text-sm text-muted-foreground">No bills here.</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border bg-card shadow-soft">
            {tab === "paid" && <h3 className="border-b px-5 py-3 text-sm font-semibold">Closed one-time and stopped bills</h3>}
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead className="min-w-48">Bill</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Frequency</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Due Date</TableHead>
                  {isSuperAdmin && <TableHead>Assigned</TableHead>}
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="whitespace-normal">
                      <Link href={`/finance/bills/${b.id}`} className="font-medium text-heading hover:underline">{b.bill_name}</Link>
                      <span className="block text-xs text-muted-foreground">{[b.provider_name, b.account_number].filter(Boolean).join(" · ")}</span>
                    </TableCell>
                    <TableCell className="text-xs">{BILL_CATEGORY_LABEL[b.category as BillCategory]}</TableCell>
                    <TableCell className="text-xs">{b.frequency === "custom" ? `Every ${b.custom_interval_months} months` : BILL_FREQUENCY_LABEL[b.frequency as BillFrequency]}</TableCell>
                    <TableCell className="text-right text-sm font-medium text-heading tabular-nums">{formatINR(Number(b.amount))}</TableCell>
                    <TableCell className={cn("text-xs tabular-nums", b.display === "overdue" && "font-medium text-destructive")}>{formatDay(b.due_date)}</TableCell>
                    {isSuperAdmin && <TableCell className="text-xs">{b.assigned_to ? names.get(b.assigned_to) ?? "Staff" : "Management"}</TableCell>}
                    <TableCell><StatusBadge status={b.display} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )
      )}
    </div>
  );
}
