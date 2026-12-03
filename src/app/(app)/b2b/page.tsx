import Link from "next/link";
import { Handshake, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { listPartners } from "@/lib/data/b2b";
import { getStaffDirectory } from "@/lib/data/tasks";
import {
  B2B_PAGE_SIZE,
  BUSINESS_STATUSES,
  BUSINESS_STATUS_LABEL,
  MOU_STATUSES,
  MOU_STATUS_LABEL,
  PARTNER_TYPES,
  parsePartnerFilters,
  type PartnerFilters,
} from "@/lib/validation/b2b";
import { BusinessStatusBadge, MouStatusBadge } from "@/components/b2b/partner-badges";
import { NativeSelect } from "@/components/shared/form-fields";
import { Pagination } from "@/components/shared/pagination";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDay } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "B2B Partners" };

function hrefFor(f: PartnerFilters, patch: Record<string, string | null>) {
  const sp = new URLSearchParams();
  const merged: Record<string, string | null> = {
    status: f.status === "all" ? null : f.status,
    employee: f.employee,
    mou: f.mou,
    country: f.country,
    type: f.type,
    followup: f.followUp,
    q: f.q,
    ...patch,
  };
  for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `/b2b?${s}` : "/b2b";
}

export default async function B2BPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { isSuperAdmin } = await requireSession();
  const sp = await searchParams;
  const f = parsePartnerFilters(sp);
  if (!isSuperAdmin) f.employee = null;

  const supabase = await createClient();
  const { data: today } = await supabase.rpc("org_today");
  const [{ partners, total, counts }, directory] = await Promise.all([listPartners(f, today as string), getStaffDirectory()]);
  const names = new Map(directory.map((d) => [d.id, d.full_name]));
  const employees = directory.filter((d) => d.role === "employee");
  const params = Object.fromEntries(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" && v && k !== "page" ? [[k, v]] : [])));
  const hasExtra = Boolean(f.employee || f.mou || f.country || f.type || f.followUp || f.q);

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{isSuperAdmin ? "B2B partners" : "My B2B partners"}</h2>
          <p className="text-sm text-muted-foreground">
            {isSuperAdmin ? "All partners, assignments, agreements and follow-ups." : "Partners assigned to you."}
          </p>
        </div>
        <Button render={<Link href="/b2b/new" />} nativeButton={false} className="bg-brand-gradient text-white hover:opacity-95">
          <Plus /> Add partner
        </Button>
      </div>

      <nav aria-label="Filter by business status" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {(["all", ...BUSINESS_STATUSES] as const).map((s) => {
          const active = f.status === s;
          return (
            <Link
              key={s}
              href={hrefFor(f, { status: s === "all" ? null : s })}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium",
                active ? "bg-brand-gradient border-transparent text-white" : "bg-card hover:bg-muted",
              )}
            >
              {s === "all" ? "All" : BUSINESS_STATUS_LABEL[s]}
              <span className={cn("tabular-nums", !active && "text-muted-foreground")}>{counts[s] ?? 0}</span>
            </Link>
          );
        })}
      </nav>

      <form method="get" action="/b2b" role="search" className="rounded-2xl border bg-card p-4 shadow-soft">
        {f.status !== "all" && <input type="hidden" name="status" value={f.status} />}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <label className="relative lg:col-span-2">
            <span className="sr-only">Search partners</span>
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input name="q" defaultValue={f.q ?? ""} placeholder="Company, contact, email, country…" className="h-9 pl-8" />
          </label>
          {isSuperAdmin && (
            <NativeSelect name="employee" defaultValue={f.employee ?? ""} aria-label="Assigned employee">
              <option value="">All employees</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
            </NativeSelect>
          )}
          <NativeSelect name="mou" defaultValue={f.mou ?? ""} aria-label="MOU status">
            <option value="">Any MOU status</option>
            {MOU_STATUSES.map((m) => <option key={m} value={m}>{MOU_STATUS_LABEL[m]}</option>)}
          </NativeSelect>
          <NativeSelect name="followup" defaultValue={f.followUp ?? ""} aria-label="Follow-up">
            <option value="">Any follow-up</option>
            <option value="overdue">Overdue follow-ups</option>
            <option value="week">Due in the next 7 days</option>
          </NativeSelect>
          <div className={cn("grid grid-cols-2 gap-2", !isSuperAdmin && "lg:col-span-2")}>
            <Input name="country" defaultValue={f.country ?? ""} placeholder="Country" className="h-9" aria-label="Country" />
            <Input name="type" list="partner-type-filter" defaultValue={f.type ?? ""} placeholder="Type" className="h-9" aria-label="Partner type" />
            <datalist id="partner-type-filter">{PARTNER_TYPES.map((t) => <option key={t} value={t} />)}</datalist>
          </div>
        </div>
        <div className="mt-3 flex justify-end gap-2">
          {hasExtra && (
            <Button variant="ghost" size="sm" render={<Link href={hrefFor(f, { employee: null, mou: null, country: null, type: null, followup: null, q: null })} />} nativeButton={false}>
              <X /> Clear filters
            </Button>
          )}
          <Button type="submit" size="sm" variant="outline">
            <SlidersHorizontal /> Apply
          </Button>
        </div>
      </form>

      {partners.length === 0 ? (
        <div className="rounded-2xl border bg-card px-6 py-14 text-center shadow-soft">
          <Handshake className="mx-auto size-8 text-muted-foreground/60" />
          <p className="mt-3 text-sm font-medium text-heading">No partners found</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-soft">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="min-w-48">Company</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Country / Type</TableHead>
                {isSuperAdmin && <TableHead>Assigned</TableHead>}
                <TableHead>Agreement</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Follow-up</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {partners.map((p) => {
                const overdue = p.follow_up_date && p.follow_up_date < (today as string) && p.business_status !== "closed";
                return (
                  <TableRow key={p.id}>
                    <TableCell className="whitespace-normal">
                      <Link href={`/b2b/${p.id}`} className="font-medium text-heading hover:text-accent-foreground hover:underline">
                        {p.company_name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-xs">
                      <span className="block text-heading">{p.contact_person ?? "—"}</span>
                      <span className="text-muted-foreground">{p.email ?? p.contact_number ?? ""}</span>
                    </TableCell>
                    <TableCell className="text-xs">
                      <span className="block">{p.country ?? "—"}</span>
                      <span className="text-muted-foreground">{p.partner_type ?? ""}</span>
                    </TableCell>
                    {isSuperAdmin && <TableCell className="text-sm">{p.assigned_to ? names.get(p.assigned_to) ?? "Former staff" : <span className="text-muted-foreground">Unassigned</span>}</TableCell>}
                    <TableCell><MouStatusBadge status={p.mou_status} /></TableCell>
                    <TableCell><BusinessStatusBadge status={p.business_status} /></TableCell>
                    <TableCell className={cn("text-xs tabular-nums", overdue ? "font-medium text-destructive" : "text-muted-foreground")}>
                      {p.follow_up_date ? `${formatDay(p.follow_up_date)}${overdue ? " · overdue" : ""}` : "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <Pagination page={f.page} pageSize={B2B_PAGE_SIZE} total={total} params={params} basePath="/b2b" />
    </div>
  );
}
