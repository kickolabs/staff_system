import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { getOrgTimezone, getStaffDirectory } from "@/lib/data/tasks";
import { ReminderForm } from "@/components/reminders/reminder-form";
import { REMINDER_CATEGORIES } from "@/lib/validation/reminder";
import { todayIn } from "@/lib/format";

export const metadata = { title: "New reminder" };

export default async function NewReminderPage({ searchParams }: { searchParams: Promise<{ title?: string; category?: string; link?: string }> }) {
  const { profile } = await requireSuperAdmin();
  const sp = await searchParams;
  const [staff, tz] = await Promise.all([getStaffDirectory(), getOrgTimezone()]);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/reminders" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to reminders
      </Link>
      <h2 className="text-lg font-semibold">New reminder</h2>
      <ReminderForm
        staff={staff.filter((s) => s.status === "active" && s.id !== profile.id)}
        today={todayIn(tz)}
        prefill={{
          title: sp.title?.slice(0, 200),
          category: REMINDER_CATEGORIES.includes(sp.category as never) ? sp.category : undefined,
          link: sp.link && /^\/[A-Za-z0-9/_\-?=&.%]*$/.test(sp.link) ? sp.link : undefined,
        }}
      />
    </div>
  );
}
