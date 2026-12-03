import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getOrgTimezone } from "@/lib/data/tasks";
import { FinanceForm } from "@/components/finance/finance-form";
import { todayIn } from "@/lib/format";

export const metadata = { title: "Edit financial record" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditFinancePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { profile, isSuperAdmin } = await requireSession();
  const supabase = await createClient();
  const { data: record } = await supabase.from("financial_records").select("*").eq("id", id).maybeSingle();
  if (!record) notFound();
  // Approved records are final; only the owner (or Management) edits otherwise.
  if (record.status === "approved" || (!isSuperAdmin && record.employee_id !== profile.id)) redirect(`/finance/${id}`);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/finance/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to record
      </Link>
      <h2 className="text-lg font-semibold">Edit financial record</h2>
      <FinanceForm mode="edit" record={record} today={todayIn(await getOrgTimezone())} />
    </div>
  );
}
