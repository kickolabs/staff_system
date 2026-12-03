import Link from "next/link";
import { Plus } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { avatarUrls, listStaff } from "@/lib/data/staff";
import { getOrgTimezone } from "@/lib/data/tasks";
import { UserAvatar } from "@/components/shared/user-avatar";
import { RoleBadge } from "@/components/shared/role-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { formatDay, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Staff Management" };

export default async function StaffPage() {
  await requireSuperAdmin(); // Management only — enforced server-side
  const [staff, timezone] = await Promise.all([listStaff(), getOrgTimezone()]);
  const avatars = await avatarUrls(staff.map((s) => s.avatar_path));
  const active = staff.filter((s) => s.status === "active").length;

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Staff management</h2>
          <p className="text-sm text-muted-foreground">
            {active} active · {staff.length - active} inactive. Create accounts, edit profiles and control access.
          </p>
        </div>
        <Button render={<Link href="/staff/new" />} nativeButton={false} className="bg-brand-gradient text-white hover:opacity-95">
          <Plus /> Add staff
        </Button>
      </div>

      <div className="overflow-hidden rounded-2xl border bg-card shadow-soft">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead className="min-w-56">Name</TableHead>
              <TableHead>Employee ID</TableHead>
              <TableHead>Designation</TableHead>
              <TableHead>Department</TableHead>
              <TableHead>Joining Date</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Last active</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {staff.map((s) => (
              <TableRow key={s.id} className={cn(s.status === "inactive" && "opacity-60")}>
                <TableCell>
                  <Link href={`/staff/${s.id}`} className="flex items-center gap-3">
                    <UserAvatar name={s.full_name} url={s.avatar_path ? avatars.get(s.avatar_path) : null} size={34} />
                    <span className="min-w-0">
                      <span className="block font-medium text-heading hover:underline">{s.full_name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{s.email}</span>
                    </span>
                  </Link>
                </TableCell>
                <TableCell className="text-xs tabular-nums">{s.employee_id}</TableCell>
                <TableCell className="max-w-56 text-sm whitespace-normal">{s.designation ?? "—"}</TableCell>
                <TableCell className="text-sm">{s.department ?? "—"}</TableCell>
                <TableCell className="text-xs tabular-nums">{s.joining_date ? formatDay(s.joining_date) : "—"}</TableCell>
                <TableCell><RoleBadge isSuperAdmin={s.role === "super_admin"} /></TableCell>
                <TableCell>
                  <span
                    className={cn(
                      "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium",
                      s.status === "active"
                        ? "border-status-completed/20 bg-status-completed/10 text-status-completed"
                        : "border-border bg-muted text-muted-foreground",
                    )}
                  >
                    {s.status === "active" ? "Active" : "Inactive"}
                  </span>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">{s.last_active_at ? formatRelative(s.last_active_at, timezone) : "Never"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
