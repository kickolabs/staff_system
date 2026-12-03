import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { StaffForm } from "@/components/staff/staff-form";

export const metadata = { title: "Edit staff" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditStaffPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { profile: me } = await requireSuperAdmin();
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle();
  if (!profile) notFound();
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/staff/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to staff member
      </Link>
      <h2 className="text-lg font-semibold">Edit {profile.full_name}</h2>
      <StaffForm mode="edit" profile={profile} isSelf={profile.id === me.id} />
    </div>
  );
}
