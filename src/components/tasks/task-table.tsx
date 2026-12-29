import Link from "next/link";
import { ListChecks } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TaskStatusBadge } from "@/components/shared/status-badge";
import { CustomerMessageDialog } from "./customer-message-dialog";
import { PriorityBadge } from "./priority-badge";
import { formatClock, formatDate, formatDay, todayIn } from "@/lib/format";
import type { listTasks } from "@/lib/data/tasks";

type Row = Awaited<ReturnType<typeof listTasks>>["tasks"][number];

export function TaskTable({
  tasks,
  names,
  timezone,
  showAssignee,
  defaultDueTime = "18:30:00",
}: {
  tasks: Row[];
  names: Map<string, string>;
  timezone: string;
  showAssignee: boolean;
  /** Deadline time for tasks without a due time (Settings). */
  defaultDueTime?: string;
}) {
  if (tasks.length === 0) {
    return (
      <div className="rounded-2xl border bg-card px-6 py-14 text-center shadow-soft">
        <ListChecks className="mx-auto size-8 text-muted-foreground/60" />
        <p className="mt-3 text-sm font-medium text-heading">No tasks found</p>
        <p className="mt-1 text-xs text-muted-foreground">Try a different status or clear the filters.</p>
      </div>
    );
  }

  // "YYYY-MM-DD HH:MM" in the organisation timezone, comparable with deadlines.
  const nowLocal = `${todayIn(timezone)} ${new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: timezone }).format(new Date())}`;
  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-soft">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            <TableHead className="min-w-56">Task</TableHead>
            <TableHead>Customer</TableHead>
            {showAssignee && <TableHead>Assigned</TableHead>}
            <TableHead>Priority</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Created</TableHead>
            <TableHead>Due</TableHead>
            <TableHead>Customer Message</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tasks.map((t) => {
            const assignee = names.get(t.assigned_to) ?? "—";
            const deadline = t.due_date ? `${t.due_date} ${(t.due_time ?? defaultDueTime).slice(0, 5)}` : null;
            const overdue = deadline !== null && t.status !== "completed" && deadline < nowLocal;
            return (
              <TableRow key={t.id}>
                <TableCell className="max-w-80 whitespace-normal">
                  <Link href={`/tasks/${t.id}`} className="font-medium text-heading hover:text-accent-foreground hover:underline">
                    {t.title}
                  </Link>
                </TableCell>
                <TableCell className="text-sm">{t.customer_name ?? <span className="text-muted-foreground/70">—</span>}</TableCell>
                {showAssignee && <TableCell className="text-sm">{assignee}</TableCell>}
                <TableCell>
                  <PriorityBadge priority={t.priority} />
                </TableCell>
                <TableCell>
                  <TaskStatusBadge status={t.status} />
                </TableCell>
                <TableCell className="text-xs text-muted-foreground tabular-nums">{formatDate(t.created_at, timezone)}</TableCell>
                <TableCell className={overdue ? "text-xs font-medium text-destructive tabular-nums" : "text-xs text-muted-foreground tabular-nums"}>
                  {t.due_date ? (
                    <>
                      {formatDay(t.due_date)}
                      <span className="block text-[11px]">{formatClock(t.due_time ?? defaultDueTime)}</span>
                      {overdue && (
                        <span className="mt-0.5 inline-flex rounded-full border border-destructive/25 bg-destructive/10 px-1.5 text-[10px] font-semibold">
                          Overdue
                        </span>
                      )}
                    </>
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell>
                  <CustomerMessageDialog
                    customerName={t.customer_name}
                    taskTitle={t.title}
                    employeeName={assignee}
                    message={t.customer_message}
                    messageAt={t.customer_message_at}
                    timezone={timezone}
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
