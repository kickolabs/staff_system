import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { getStaffDirectory } from "@/lib/data/tasks";
import { PartnerForm } from "@/components/b2b/partner-form";

export const metadata = { title: "Add B2B partner" };

export default async function NewPartnerPage() {
  const { profile, isSuperAdmin } = await requireSession();
  const employees = isSuperAdmin ? (await getStaffDirectory()).filter((d) => d.role === "employee" && d.status === "active") : [];
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/b2b" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to B2B partners
      </Link>
      <div>
        <h2 className="text-lg font-semibold">Add B2B partner</h2>
        <p className="text-sm text-muted-foreground">
          {isSuperAdmin ? "Add a partner and assign it to an employee." : "The partner will be assigned to you. Management is notified."}
        </p>
      </div>
      <PartnerForm mode="create" employees={employees} isSuperAdmin={isSuperAdmin} currentUserName={profile.full_name} />
    </div>
  );
}
