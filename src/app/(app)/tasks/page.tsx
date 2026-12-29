import Link from "next/link";
import { Plus } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getDefaultDueTime, getStaffDirectory, listTasks, staffNameMap } from "@/lib/data/tasks";
import { PAGE_SIZE, parseTaskFilters } from "@/lib/validation/task";
import { StatusTabs, TaskFilterForm } from "@/components/tasks/task-filters";
import { TaskTable } from "@/components/tasks/task-table";
import { Pagination } from "@/components/shared/pagination";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Tasks" };

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { profile, isSuperAdmin } = await requireSession();
  const sp = await searchParams;
  const filters = parseTaskFilters(sp);
  // Employees only see their own tasks (RLS); the employee filter is Management-only.
  if (!isSuperAdmin) filters.employee = null;

  const supabase = await createClient();
  const [{ tasks, total, timezone }, names, directory, countsRes, defaultDueTime] = await Promise.all([
    listTasks(filters),
    staffNameMap(),
    getStaffDirectory(),
    supabase.rpc("task_status_counts"),
    getDefaultDueTime(),
  ]);

  // Tab counts (respecting the employee filter / the employee's own scope)
  const counts: Record<string, number> = { all: 0 };
  for (const row of countsRes.data ?? []) {
    if (filters.employee && row.assigned_to !== filters.employee) continue;
    if (!isSuperAdmin && row.assigned_to !== profile.id) continue;
    counts[row.status] = (counts[row.status] ?? 0) + Number(row.total);
    counts.all += Number(row.total);
  }

  const employees = directory.filter((d) => d.role === "employee");
  const params = Object.fromEntries(
    Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" && v && k !== "page" ? [[k, v]] : [])),
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{isSuperAdmin ? "All tasks" : "My tasks"}</h2>
          <p className="text-sm text-muted-foreground">
            {isSuperAdmin
              ? "Create, assign and monitor tasks across the organisation."
              : "Tasks assigned to you and tasks you created."}
          </p>
        </div>
        <Button render={<Link href="/tasks/new" />} nativeButton={false} className="bg-brand-gradient text-white hover:opacity-95">
          <Plus /> New task
        </Button>
      </div>

      <StatusTabs filters={filters} counts={counts} />
      <TaskFilterForm filters={filters} employees={employees} showEmployee={isSuperAdmin} />
      <TaskTable tasks={tasks} names={names} timezone={timezone} showAssignee={isSuperAdmin} defaultDueTime={defaultDueTime} />
      <Pagination page={filters.page} pageSize={PAGE_SIZE} total={total} params={params} basePath="/tasks" />
    </div>
  );
}
