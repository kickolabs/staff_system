import Link from "next/link";
import { CalendarX2, ChevronRight } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AttendanceStatusBadge } from "./attendance-status-badge";
import { formatDay, formatTime } from "@/lib/format";
import { lunchDuration, workedDuration, type DayTimes } from "@/lib/attendance";

export type AttendanceLine = {
  key: string;
  date: string;
  employeeName?: string;
  employeeId: string;
  row: (DayTimes & { id: string; status: string; admin_remarks: string | null }) | null;
};

function Time({ value, timezone }: { value: string | null | undefined; timezone: string }) {
  return value ? (
    <span className="tabular-nums text-heading">{formatTime(value, timezone, true)}</span>
  ) : (
    <span className="text-muted-foreground/60">—</span>
  );
}

export function AttendanceTable({
  lines,
  timezone,
  showEmployee,
  showDate = true,
  emptyText = "No attendance records found.",
}: {
  lines: AttendanceLine[];
  timezone: string;
  showEmployee: boolean;
  showDate?: boolean;
  emptyText?: string;
}) {
  if (lines.length === 0) {
    return (
      <div className="rounded-2xl border bg-card px-6 py-12 text-center shadow-soft">
        <CalendarX2 className="mx-auto size-8 text-muted-foreground/60" />
        <p className="mt-3 text-sm text-muted-foreground">{emptyText}</p>
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-soft">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            {showDate && <TableHead>Date</TableHead>}
            {showEmployee && <TableHead>Employee</TableHead>}
            <TableHead>Check-in</TableHead>
            <TableHead>Lunch Out</TableHead>
            <TableHead>Lunch In</TableHead>
            <TableHead>Check-out</TableHead>
            <TableHead>Lunch</TableHead>
            <TableHead>Worked</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="w-8">
              <span className="sr-only">Open</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lines.map(({ key, date, employeeName, row }) => (
            <TableRow key={key}>
              {showDate && <TableCell className="text-xs whitespace-nowrap text-heading tabular-nums">{formatDay(date)}</TableCell>}
              {showEmployee && <TableCell className="text-sm font-medium text-heading">{employeeName}</TableCell>}
              <TableCell className="text-xs"><Time value={row?.check_in_at} timezone={timezone} /></TableCell>
              <TableCell className="text-xs"><Time value={row?.lunch_out_at} timezone={timezone} /></TableCell>
              <TableCell className="text-xs"><Time value={row?.lunch_in_at} timezone={timezone} /></TableCell>
              <TableCell className="text-xs"><Time value={row?.check_out_at} timezone={timezone} /></TableCell>
              <TableCell className="text-xs text-muted-foreground tabular-nums">{lunchDuration(row) ?? "—"}</TableCell>
              <TableCell className="text-xs text-muted-foreground tabular-nums">{workedDuration(row) ?? "—"}</TableCell>
              <TableCell>
                <AttendanceStatusBadge status={row?.status ?? null} />
                {row?.admin_remarks && (
                  <p className="mt-0.5 max-w-48 truncate text-[11px] text-muted-foreground" title={row.admin_remarks}>
                    {row.admin_remarks}
                  </p>
                )}
              </TableCell>
              <TableCell>
                {row && (
                  <Link href={`/attendance/${row.id}`} aria-label="Open attendance record" className="inline-flex rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-heading">
                    <ChevronRight className="size-4" />
                  </Link>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
