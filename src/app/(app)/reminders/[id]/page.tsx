import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BellRing, ExternalLink, History, Pencil, Users } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { getReminder } from "@/lib/data/reminders";
import { getOrgTimezone, staffNameMap } from "@/lib/data/tasks";
import { SectionCard } from "@/components/dashboard/section-card";
import { CompleteReminderButton, DeleteReminderButton, ReminderStatusButton } from "@/components/reminders/reminder-controls";
import { Button } from "@/components/ui/button";
import { REMINDER_CATEGORY_LABEL, frequencyText, type ReminderCategory, type ReminderFrequency } from "@/lib/validation/reminder";
import { formatClock, formatDateTime, formatDay } from "@/lib/format";
import { humanize } from "@/lib/constants";

export const metadata = { title: "Reminder" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ReminderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { isSuperAdmin } = await requireSession();
  const [result, names, timezone] = await Promise.all([getReminder(id), staffNameMap(), getOrgTimezone()]);
  if (!result) notFound(); // missing, or not a recipient (RLS)
  const { reminder: r, recipientIds, logs } = result;
  const name = (uid: string | null) => (uid ? names.get(uid) ?? "Staff member" : "—");

  return (
    <div className="mx-auto max-w-[1000px] space-y-4">
      <Link href="/reminders" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to reminders
      </Link>
      <header className="flex flex-wrap items-start gap-3 rounded-2xl border bg-card p-5 shadow-soft">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold break-words">{r.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {REMINDER_CATEGORY_LABEL[r.category as ReminderCategory]} · {frequencyText(r.frequency as ReminderFrequency, r.custom_interval_days)} · {humanize(r.status)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {r.status !== "completed" && <CompleteReminderButton id={r.id} />}
          {isSuperAdmin && (
            <>
              {r.status !== "completed" && <ReminderStatusButton id={r.id} status={r.status} />}
              {r.status === "completed" && <ReminderStatusButton id={r.id} status="completed" />}
              <Button size="sm" variant="outline" render={<Link href={`/reminders/${r.id}/edit`} />} nativeButton={false}>
                <Pencil /> Edit
              </Button>
              <DeleteReminderButton id={r.id} />
            </>
          )}
        </div>
      </header>
      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="space-y-4">
          <SectionCard title="Schedule" icon={BellRing}>
            <dl className="grid gap-x-6 gap-y-3 px-5 py-4 text-sm sm:grid-cols-2">
              {[
                ["First reminder", `${formatDay(r.start_date)}, ${formatClock(r.remind_time)}`],
                ["Repeats", frequencyText(r.frequency as ReminderFrequency, r.custom_interval_days)],
                ["Next reminder", r.next_run_at ? formatDateTime(r.next_run_at, timezone) : r.status === "active" ? "Sent – mark completed when done" : "—"],
                ["Last sent", r.last_sent_at ? formatDateTime(r.last_sent_at, timezone) : "—"],
                ["Created by", name(r.created_by)],
                ["Completed", r.completed_at ? `${formatDateTime(r.completed_at, timezone)} by ${name(r.completed_by)}` : "—"],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-muted-foreground">{k}</dt>
                  <dd className="font-medium text-heading">{v}</dd>
                </div>
              ))}
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted-foreground">Notes</dt>
                <dd className="whitespace-pre-wrap">{r.notes ?? "—"}</dd>
              </div>
              {r.link && (
                <div className="sm:col-span-2">
                  <Link href={r.link} className="inline-flex items-center gap-1 text-sm font-medium text-accent-foreground hover:underline">
                    <ExternalLink className="size-3.5" /> Open related page
                  </Link>
                </div>
              )}
            </dl>
          </SectionCard>
          <SectionCard title={`Sent reminders (${logs.length})`} icon={History}>
            {logs.length === 0 ? (
              <p className="px-5 py-4 text-sm text-muted-foreground">Not sent yet.</p>
            ) : (
              <ul className="divide-y text-sm">
                {logs.map((l) => (
                  <li key={l.id} className="flex justify-between px-5 py-2">
                    <span>Reminder {l.occurrence + 1} · to {l.recipients.length} {l.recipients.length === 1 ? "person" : "people"}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">{formatDateTime(l.sent_at, timezone)}</span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
        <SectionCard title="Reminded" icon={Users}>
          <ul className="divide-y text-sm">
            {r.notify_management && <li className="px-5 py-2.5 font-medium text-heading">Management</li>}
            {recipientIds.map((pid) => <li key={pid} className="px-5 py-2.5 font-medium text-heading">{name(pid)}</li>)}
          </ul>
        </SectionCard>
      </div>
    </div>
  );
}
