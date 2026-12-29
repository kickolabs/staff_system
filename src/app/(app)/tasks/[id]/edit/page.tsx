import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getStaffDirectory } from "@/lib/data/tasks";
import { TaskForm } from "@/components/tasks/task-form";
import { getDefaultDueTime } from "@/lib/data/tasks";
import { formatClock } from "@/lib/format";

export const metadata = { title: "Edit task" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditTaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { profile, isSuperAdmin } = await requireSession();

  const supabase = await createClient();
  const { data: task } = await supabase.from("tasks").select("*").eq("id", id).maybeSingle();
  if (!task) notFound();
  // A creator who is no longer the assignee can view but not edit (RLS agrees).
  if (!isSuperAdmin && task.assigned_to !== profile.id) redirect(`/tasks/${id}`);

  const staff = isSuperAdmin ? await getStaffDirectory() : [];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/tasks/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to task
      </Link>
      <h2 className="text-lg font-semibold">Edit task</h2>
      <TaskForm
        mode="edit"
        task={task}
        staff={staff}
        isSuperAdmin={isSuperAdmin}
        currentUserId={profile.id}
        currentUserName={profile.full_name}
        defaultDueTimeLabel={formatClock(await getDefaultDueTime())}
      />
    </div>
  );
}
