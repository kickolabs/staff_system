import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { getReminder } from "@/lib/data/reminders";
import { getOrgTimezone, getStaffDirectory } from "@/lib/data/tasks";
import { ReminderForm } from "@/components/reminders/reminder-form";
import { todayIn } from "@/lib/format";

export const metadata = { title: "Edit reminder" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditReminderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { profile } = await requireSuperAdmin();
  const [result, staff, tz] = await Promise.all([getReminder(id), getStaffDirectory(), getOrgTimezone()]);
  if (!result) notFound();
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/reminders/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to reminder
      </Link>
      <h2 className="text-lg font-semibold">Edit reminder</h2>
      <ReminderForm
        reminder={result.reminder}
        recipientIds={result.recipientIds}
        staff={staff.filter((s) => s.status === "active" && s.id !== profile.id)}
        today={todayIn(tz)}
      />
    </div>
  );
}
