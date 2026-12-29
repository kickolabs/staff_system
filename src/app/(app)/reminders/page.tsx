import Link from "next/link";
import { BellRing, ChevronRight, Plus, Repeat } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { listReminders } from "@/lib/data/reminders";
import { getOrgTimezone } from "@/lib/data/tasks";
import { Button } from "@/components/ui/button";
import { REMINDER_CATEGORY_LABEL, frequencyText, type ReminderCategory, type ReminderFrequency } from "@/lib/validation/reminder";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Reminders" };

const TABS = [
  { key: "active", label: "Active" },
  { key: "completed", label: "Completed" },
  { key: "disabled", label: "Disabled" },
] as const;

export default async function RemindersPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { isSuperAdmin } = await requireSession();
  const { status: s } = await searchParams;
  const status = (TABS.some((t) => t.key === s) ? s : "active") as (typeof TABS)[number]["key"];
  const [rows, timezone] = await Promise.all([listReminders(status), getOrgTimezone()]);

  return (
    <div className="mx-auto max-w-[1100px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{isSuperAdmin ? "Reminders" : "My reminders"}</h2>
          <p className="text-sm text-muted-foreground">
            Bill payments, meetings, events and follow-ups. Task deadline reminders are sent automatically from each task.
          </p>
        </div>
        {isSuperAdmin && (
          <Button render={<Link href="/reminders/new" />} nativeButton={false} className="bg-brand-gradient text-white hover:opacity-95">
            <Plus /> New reminder
          </Button>
        )}
      </div>
      <nav aria-label="Reminder status" className="flex gap-1">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/reminders?status=${t.key}`}
            aria-current={status === t.key ? "page" : undefined}
            className={cn("inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium", status === t.key ? "bg-brand-gradient border-transparent text-white" : "bg-card hover:bg-muted")}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <div className="rounded-2xl border bg-card px-6 py-14 text-center shadow-soft">
          <BellRing className="mx-auto size-8 text-muted-foreground/60" />
          <p className="mt-3 text-sm text-muted-foreground">No {status} reminders.</p>
        </div>
      ) : (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-soft">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/reminders/${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 hover:bg-muted/60">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-heading">{r.title}</span>
                  <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    {REMINDER_CATEGORY_LABEL[r.category as ReminderCategory]}
                    <span className="inline-flex items-center gap-1"><Repeat className="size-3" /> {frequencyText(r.frequency as ReminderFrequency, r.custom_interval_days)}</span>
                  </span>
                </span>
                <span className="text-right text-xs text-muted-foreground">
                  {status === "active" ? (
                    r.next_run_at ? <>Next: <span className="font-medium text-heading">{formatDateTime(r.next_run_at, timezone)}</span></> : "Sent – awaiting completion"
                  ) : status === "completed" && r.completed_at ? (
                    <>Completed {formatDateTime(r.completed_at, timezone)}</>
                  ) : (
                    "Disabled"
                  )}
                </span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
