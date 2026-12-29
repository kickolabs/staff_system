import Link from "next/link";
import { Download, Plus, Search, SlidersHorizontal, Wallet, X } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { listFinance } from "@/lib/data/finance";
import { getOrgTimezone, getStaffDirectory } from "@/lib/data/tasks";
import { FINANCE_CATEGORIES, FINANCE_PAGE_SIZE, FINANCE_STATUSES, PAYMENT_METHOD_LABEL, parseFinanceFilters, type FinanceFilters } from "@/lib/validation/finance";
import { FINANCE_STATUS_META } from "@/lib/constants";
import { FinanceStatusBadge } from "@/components/shared/status-badge";
import { FinanceTabs } from "@/components/bills/finance-tabs";
import { NativeSelect } from "@/components/shared/form-fields";
import { Pagination } from "@/components/shared/pagination";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate, formatDay, formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Financial Records" };

type SP = Record<string, string | string[] | undefined>;

function hrefFor(f: FinanceFilters, patch: Partial<Record<keyof FinanceFilters, string | null>>, base = "/finance") {
  const sp = new URLSearchParams();
  const merged: Record<string, string | null> = {
    status: f.status === "all" ? null : f.status,
    employee: f.employee,
    category: f.category,
    from: f.from,
    to: f.to,
    q: f.q,
    ...patch,
  };
  for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `${base}?${s}` : base;
}

export default async function FinancePage({ searchParams }: { searchParams: Promise<SP> }) {
  const { isSuperAdmin } = await requireSession();
  const sp = await searchParams;
  const f = parseFinanceFilters(sp);
  if (!isSuperAdmin) f.employee = null; // RLS limits employees to their own records anyway

  const [{ records, total, byStatus }, directory, timezone] = await Promise.all([listFinance(f), getStaffDirectory(), getOrgTimezone()]);
  const names = new Map(directory.map((d) => [d.id, d.full_name]));
  const employees = directory.filter((d) => d.role === "employee");
  const params = Object.fromEntries(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" && v && k !== "page" ? [[k, v]] : [])));
  const hasExtra = Boolean(f.employee || f.category || f.from || f.to || f.q);

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <FinanceTabs active="records" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{isSuperAdmin ? "Financial records" : "My financial records"}</h2>
          <p className="text-sm text-muted-foreground">
            {isSuperAdmin ? "Review, approve or reject staff submissions." : "Submit expenses with receipts and track their status."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" render={<a href={hrefFor(f, {}, "/finance/export")} />} nativeButton={false}>
            <Download /> Download CSV
          </Button>
          <Button render={<Link href="/finance/new" />} nativeButton={false} className="bg-brand-gradient text-white hover:opacity-95">
            <Plus /> New record
          </Button>
        </div>
      </div>

      {/* Status tabs with count + amount */}
      <nav aria-label="Filter by status" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {(["all", ...FINANCE_STATUSES] as const).map((s) => {
          const active = f.status === s;
          const t = byStatus[s] ?? { count: 0, amount: 0 };
          return (
            <Link
              key={s}
              href={hrefFor(f, { status: s === "all" ? null : s })}
              aria-current={active ? "page" : undefined}
              className={cn(
                "rounded-xl border px-3 py-2 transition-colors",
                active ? "bg-brand-gradient border-transparent text-white" : "bg-card hover:bg-muted",
              )}
            >
              <span className={cn("block text-xs", active ? "text-white/90" : "text-muted-foreground")}>
                {s === "all" ? "All" : FINANCE_STATUS_META[s].label} · {t.count}
              </span>
              <span className={cn("block text-sm font-semibold tabular-nums", !active && "text-heading")}>{formatINR(t.amount)}</span>
            </Link>
          );
        })}
      </nav>

      <form method="get" action="/finance" role="search" className="rounded-2xl border bg-card p-4 shadow-soft">
        {f.status !== "all" && <input type="hidden" name="status" value={f.status} />}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <label className="relative lg:col-span-2">
            <span className="sr-only">Search</span>
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input name="q" defaultValue={f.q ?? ""} placeholder="Search description, reference…" className="h-9 pl-8" />
          </label>
          {isSuperAdmin && (
            <label>
              <span className="sr-only">Employee</span>
              <NativeSelect name="employee" defaultValue={f.employee ?? ""}>
                <option value="">All employees</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.full_name}</option>
                ))}
              </NativeSelect>
            </label>
          )}
          <label>
            <span className="sr-only">Category</span>
            <Input name="category" list="finance-filter-categories" defaultValue={f.category ?? ""} placeholder="Category" className="h-9" />
            <datalist id="finance-filter-categories">
              {FINANCE_CATEGORIES.map((c) => <option key={c} value={c} />)}
            </datalist>
          </label>
          <div className={cn("flex items-center gap-2", !isSuperAdmin && "lg:col-span-2")}>
            <Input type="date" name="from" defaultValue={f.from ?? ""} className="h-9" aria-label="Transaction date from" />
            <span className="text-xs text-muted-foreground">to</span>
            <Input type="date" name="to" defaultValue={f.to ?? ""} className="h-9" aria-label="Transaction date to" />
          </div>
        </div>
        <div className="mt-3 flex justify-end gap-2">
          {hasExtra && (
            <Button variant="ghost" size="sm" render={<Link href={hrefFor(f, { employee: null, category: null, from: null, to: null, q: null })} />} nativeButton={false}>
              <X /> Clear filters
            </Button>
          )}
          <Button type="submit" size="sm" variant="outline">
            <SlidersHorizontal /> Apply
          </Button>
        </div>
      </form>

      {records.length === 0 ? (
        <div className="rounded-2xl border bg-card px-6 py-14 text-center shadow-soft">
          <Wallet className="mx-auto size-8 text-muted-foreground/60" />
          <p className="mt-3 text-sm font-medium text-heading">No financial records found</p>
          <p className="mt-1 text-xs text-muted-foreground">Try another status or clear the filters.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-soft">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead>Date</TableHead>
                {isSuperAdmin && <TableHead>Employee</TableHead>}
                <TableHead className="min-w-52">Description</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Payment</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Submitted</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {records.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="text-xs whitespace-nowrap tabular-nums">{formatDay(r.transaction_date)}</TableCell>
                  {isSuperAdmin && <TableCell className="text-sm">{names.get(r.employee_id) ?? "Former staff"}</TableCell>}
                  <TableCell className="max-w-72 whitespace-normal">
                    <Link href={`/finance/${r.id}`} className="font-medium text-heading hover:text-accent-foreground hover:underline">
                      {r.description}
                    </Link>
                  </TableCell>
                  <TableCell className="text-sm">{r.category}</TableCell>
                  <TableCell className="text-xs">{PAYMENT_METHOD_LABEL[r.payment_method]}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{r.reference_number ?? "—"}</TableCell>
                  <TableCell className="text-right text-sm font-medium text-heading tabular-nums">{formatINR(Number(r.amount))}</TableCell>
                  <TableCell>
                    <FinanceStatusBadge status={r.status} />
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground tabular-nums">{formatDate(r.created_at, timezone)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Pagination page={f.page} pageSize={FINANCE_PAGE_SIZE} total={total} params={params} basePath="/finance" />
    </div>
  );
}
