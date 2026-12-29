import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { getStaffDirectory } from "@/lib/data/tasks";
import { TaskForm } from "@/components/tasks/task-form";
import { getDefaultDueTime } from "@/lib/data/tasks";
import { formatClock } from "@/lib/format";

export const metadata = { title: "New task" };

export default async function NewTaskPage({ searchParams }: { searchParams: Promise<{ assign?: string }> }) {
  const { profile, isSuperAdmin } = await requireSession();
  const { assign } = await searchParams;
  const staff = isSuperAdmin ? await getStaffDirectory() : [];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/tasks" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to tasks
      </Link>
      <div>
        <h2 className="text-lg font-semibold">New task</h2>
        <p className="text-sm text-muted-foreground">
          {isSuperAdmin ? "Create a task and assign it to an employee." : "Create a task for yourself. Management is notified automatically."}
        </p>
      </div>
      <TaskForm
        mode="create"
        staff={staff}
        isSuperAdmin={isSuperAdmin}
        currentUserId={profile.id}
        currentUserName={profile.full_name}
        defaultDueTimeLabel={formatClock(await getDefaultDueTime())}
        defaultAssignee={assign && staff.some((s) => s.id === assign) ? assign : undefined}
      />
    </div>
  );
}
