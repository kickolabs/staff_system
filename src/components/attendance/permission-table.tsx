import Link from "next/link";
import { CalendarClock, ChevronRight } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatClock, formatDateTime, formatDay } from "@/lib/format";
import { PERMISSION_STATUS_META, formatDuration, leaveLabel } from "@/lib/permissions";
import { cn } from "@/lib/utils";

export type PermissionRow = {
  id: string;
  employee_id: string;
  permission_date: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  leave_days: number;
  leave_days_override: number | null;
  reason: string;
  status: string;
  created_at: string;
};

export function PermissionStatusBadge({ status }: { status: string }) {
  const m = PERMISSION_STATUS_META[status] ?? PERMISSION_STATUS_META.pending!;
  return <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap", m.cls)}>{m.label}</span>;
}

export function PermissionTable({
  rows,
  names,
  timezone,
  showEmployee,
  emptyText = "No permission requests.",
}: {
  rows: PermissionRow[];
  names?: Map<string, string>;
  timezone: string;
  showEmployee: boolean;
  emptyText?: string;
}) {
  if (!rows.length) {
    return (
      <div className="rounded-2xl border bg-card px-6 py-10 text-center shadow-soft">
        <CalendarClock className="mx-auto size-8 text-muted-foreground/60" />
        <p className="mt-3 text-sm text-muted-foreground">{emptyText}</p>
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-soft">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            {showEmployee && <TableHead>Employee</TableHead>}
            <TableHead>Date</TableHead>
            <TableHead>Time</TableHead>
            <TableHead>Duration</TableHead>
            <TableHead>Leave</TableHead>
            <TableHead className="min-w-48">Reason</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Requested</TableHead>
            <TableHead className="w-8"><span className="sr-only">Open</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => {
            const leave = Number(r.leave_days_override ?? r.leave_days);
            return (
              <TableRow key={r.id}>
                {showEmployee && <TableCell className="text-sm font-medium text-heading">{names?.get(r.employee_id) ?? "Staff"}</TableCell>}
                <TableCell className="text-xs whitespace-nowrap tabular-nums">{formatDay(r.permission_date)}</TableCell>
                <TableCell className="text-xs whitespace-nowrap tabular-nums">{formatClock(r.start_time)} – {formatClock(r.end_time)}</TableCell>
                <TableCell className="text-xs tabular-nums">{formatDuration(r.duration_minutes)}</TableCell>
                <TableCell className={cn("text-xs whitespace-nowrap", leave > 0 ? "font-medium text-status-pending" : "text-muted-foreground")}>
                  {leaveLabel(leave)}
                  {r.leave_days_override !== null && <span className="block text-[10px] text-muted-foreground">adjusted by Management</span>}
                </TableCell>
                <TableCell className="max-w-72 truncate text-sm" title={r.reason}>{r.reason}</TableCell>
                <TableCell><PermissionStatusBadge status={r.status} /></TableCell>
                <TableCell className="text-xs text-muted-foreground tabular-nums">{formatDateTime(r.created_at, timezone)}</TableCell>
                <TableCell>
                  <Link href={`/attendance/permissions/${r.id}`} aria-label="Open permission request" className="inline-flex rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-heading">
                    <ChevronRight className="size-4" />
                  </Link>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
