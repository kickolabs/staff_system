import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { getBill } from "@/lib/data/bills";
import { getOrgTimezone, getStaffDirectory } from "@/lib/data/tasks";
import { BillForm } from "@/components/bills/bill-form";
import { todayIn } from "@/lib/format";

export const metadata = { title: "Edit bill" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditBillPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  await requireSuperAdmin();
  const [result, staff, tz] = await Promise.all([getBill(id), getStaffDirectory(), getOrgTimezone()]);
  if (!result) notFound();
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/finance/bills/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to bill
      </Link>
      <h2 className="text-lg font-semibold">Edit bill</h2>
      <BillForm bill={result.bill} employees={staff.filter((s) => s.role === "employee" && s.status === "active")} today={todayIn(tz)} />
    </div>
  );
}
