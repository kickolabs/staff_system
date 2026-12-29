import Link from "next/link";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/shared/form-fields";
import { TASK_STATUSES, TASK_STATUS_META, humanize } from "@/lib/constants";
import { TASK_PRIORITIES, type TaskFilters } from "@/lib/validation/task";
import { cn } from "@/lib/utils";
import { PERFORMANCE_META, PERFORMANCE_RESULTS } from "@/lib/performance";

/** Builds /tasks URLs that keep the other active filters. */
export function tasksHref(filters: TaskFilters, patch: Partial<Record<keyof TaskFilters, string | null>>) {
  const sp = new URLSearchParams();
  const merged: Record<string, string | null> = {
    status: filters.status === "all" ? null : filters.status,
    employee: filters.employee,
    customer: filters.customer,
    priority: filters.priority,
    from: filters.from,
    to: filters.to,
    q: filters.q,
    perf: filters.perf,
    ...patch,
  };
  for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `/tasks?${s}` : "/tasks";
}

export function StatusTabs({ filters, counts }: { filters: TaskFilters; counts?: Partial<Record<string, number>> }) {
  const tabs = [{ key: "all", label: "All" }, ...TASK_STATUSES.map((s) => ({ key: s, label: TASK_STATUS_META[s].label }))];
  return (
    <nav aria-label="Filter by status" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
      {tabs.map((t) => {
        const active = filters.status === t.key;
        return (
          <Link
            key={t.key}
            href={tasksHref(filters, { status: t.key === "all" ? null : t.key })}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
              active ? "bg-brand-gradient border-transparent text-white" : "bg-card hover:bg-muted",
            )}
          >
            {t.key !== "all" && (
              <span
                className={cn("size-1.5 rounded-full", active ? "bg-white" : TASK_STATUS_META[t.key as keyof typeof TASK_STATUS_META].dot)}
                aria-hidden
              />
            )}
            {t.label}
            {counts?.[t.key] !== undefined && <span className={cn("tabular-nums", !active && "text-muted-foreground")}>{counts[t.key]}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

export function TaskFilterForm({
  filters,
  employees,
  showEmployee,
}: {
  filters: TaskFilters;
  employees: { id: string; full_name: string }[];
  showEmployee: boolean;
}) {
  const hasExtra = Boolean(filters.employee || filters.customer || filters.priority || filters.from || filters.to || filters.q || filters.perf);
  return (
    <form method="get" action="/tasks" className="rounded-2xl border bg-card p-4 shadow-soft" role="search">
      {filters.status !== "all" && <input type="hidden" name="status" value={filters.status} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <label className="relative lg:col-span-2">
          <span className="sr-only">Search tasks</span>
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={filters.q ?? ""} placeholder="Search title, customer, description…" className="h-9 pl-8" />
        </label>
        {showEmployee && (
          <label>
            <span className="sr-only">Employee</span>
            <NativeSelect name="employee" defaultValue={filters.employee ?? ""}>
              <option value="">All employees</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.full_name}
                </option>
              ))}
            </NativeSelect>
          </label>
        )}
        <label>
          <span className="sr-only">Customer</span>
          <Input name="customer" defaultValue={filters.customer ?? ""} placeholder="Customer name" className="h-9" />
        </label>
        <label>
          <span className="sr-only">Priority</span>
          <NativeSelect name="priority" defaultValue={filters.priority ?? ""}>
            <option value="">Any priority</option>
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {humanize(p)}
              </option>
            ))}
          </NativeSelect>
        </label>
        <div className={cn("flex items-center gap-2", !showEmployee && "lg:col-span-2")}>
          <label className="min-w-0 flex-1">
            <span className="sr-only">Created from</span>
            <Input type="date" name="from" defaultValue={filters.from ?? ""} className="h-9" title="Created from" />
          </label>
          <span className="text-xs text-muted-foreground">to</span>
          <label className="min-w-0 flex-1">
            <span className="sr-only">Created to</span>
            <Input type="date" name="to" defaultValue={filters.to ?? ""} className="h-9" title="Created to" />
          </label>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <label className="mr-auto w-full sm:w-56">
          <span className="sr-only">Performance result</span>
          <NativeSelect name="perf" defaultValue={filters.perf ?? ""}>
            <option value="">Any result</option>
            {PERFORMANCE_RESULTS.map((r) => (
              <option key={r} value={r}>
                {PERFORMANCE_META[r].label}
              </option>
            ))}
          </NativeSelect>
        </label>
        {hasExtra && (
          <Button variant="ghost" size="sm" render={<Link href={tasksHref(filters, { employee: null, customer: null, priority: null, from: null, to: null, q: null, perf: null })} />} nativeButton={false}>
            <X /> Clear filters
          </Button>
        )}
        <Button type="submit" size="sm" variant="outline">
          <SlidersHorizontal /> Apply
        </Button>
      </div>
    </form>
  );
}
