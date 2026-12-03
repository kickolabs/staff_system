import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { listStaff } from "@/lib/data/staff";
import { StaffForm } from "@/components/staff/staff-form";

export const metadata = { title: "Add staff" };

export default async function NewStaffPage() {
  await requireSuperAdmin();
  const staff = await listStaff();
  // Suggest the next MG-EMP-### number
  const max = Math.max(0, ...staff.map((s) => Number(/^MG-EMP-(\d+)$/.exec(s.employee_id)?.[1] ?? 0)));
  const suggested = `MG-EMP-${String(max + 1).padStart(3, "0")}`;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/staff" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to staff
      </Link>
      <div>
        <h2 className="text-lg font-semibold">Add staff member</h2>
        <p className="text-sm text-muted-foreground">Creates a secure login and staff profile. Management is notified.</p>
      </div>
      <StaffForm mode="create" suggestedEmployeeId={suggested} />
    </div>
  );
}
