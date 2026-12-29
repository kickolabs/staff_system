import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { getOrgTimezone, getStaffDirectory } from "@/lib/data/tasks";
import { BillForm } from "@/components/bills/bill-form";
import { todayIn } from "@/lib/format";

export const metadata = { title: "Add bill" };

export default async function NewBillPage() {
  await requireSuperAdmin();
  const [staff, tz] = await Promise.all([getStaffDirectory(), getOrgTimezone()]);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/finance/bills" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to bills
      </Link>
      <h2 className="text-lg font-semibold">Add bill</h2>
      <BillForm employees={staff.filter((s) => s.role === "employee" && s.status === "active")} today={todayIn(tz)} />
    </div>
  );
}
