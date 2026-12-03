import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getStaffDirectory } from "@/lib/data/tasks";
import { PartnerForm } from "@/components/b2b/partner-form";

export const metadata = { title: "Edit B2B partner" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditPartnerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { profile, isSuperAdmin } = await requireSession();
  const supabase = await createClient();
  const { data: partner } = await supabase.from("b2b_partners").select("*").eq("id", id).maybeSingle();
  if (!partner) notFound();
  if (!isSuperAdmin && partner.assigned_to !== profile.id) redirect(`/b2b/${id}`);
  const employees = (await getStaffDirectory()).filter((d) => d.role === "employee");

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/b2b/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to partner
      </Link>
      <h2 className="text-lg font-semibold">Edit partner</h2>
      <PartnerForm mode="edit" partner={partner} employees={employees} isSuperAdmin={isSuperAdmin} currentUserName={profile.full_name} />
    </div>
  );
}
