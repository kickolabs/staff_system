import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BellRing, CalendarClock, Pencil, History, MessageSquareText, NotebookPen, Paperclip, UserRound, FileText } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { getDefaultDueTime, getOrgTimezone, getTask, staffNameMap } from "@/lib/data/tasks";
import { SectionCard } from "@/components/dashboard/section-card";
import { TaskStatusBadge } from "@/components/shared/status-badge";
import { PriorityBadge } from "@/components/tasks/priority-badge";
import { PerformanceBadge } from "@/components/shared/performance-badge";
import { formatLateness } from "@/lib/performance";
import {
  AddCustomerMessage,
  DeleteTaskButton,
  StatusControl,
  SubmitForReviewButton,
} from "@/components/tasks/task-actions";
import { AttachmentManager } from "@/components/shared/attachment-manager";
import { getTaskAttachmentUrl } from "../actions";
import { Button } from "@/components/ui/button";
import { TASK_ACTIVITY_LABEL, TASK_STATUS_META, humanize } from "@/lib/constants";
import { formatClock, formatDateTime, formatDay } from "@/lib/format";

export const metadata = { title: "Task details" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function TaskDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { profile, isSuperAdmin } = await requireSession();

  const [result, names, timezone, defaultDueTime] = await Promise.all([getTask(id), staffNameMap(), getOrgTimezone(), getDefaultDueTime()]);
  if (!result) notFound(); // also when RLS hides it – never reveal that it exists
  const { task, messages, attachments, activity, reminders, performance, completions } = result;
  const dueTimeLabel = formatClock(task.due_time ?? defaultDueTime);
  const name = (uid: string | null) => (uid ? names.get(uid) ?? "Staff member" : "System");
  const canEdit = isSuperAdmin || task.assigned_to === profile.id;

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <Link href="/tasks" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to tasks
      </Link>

      <header className="rounded-2xl border bg-card p-5 shadow-soft">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold break-words">{task.title}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <TaskStatusBadge status={task.status} />
              <PriorityBadge priority={task.priority} />
              <PerformanceBadge result={performance?.result ?? null} minutesLate={performance?.minutes_late} />
              {task.due_date && <span className="text-xs text-muted-foreground">Due {formatDay(task.due_date)}, {dueTimeLabel}</span>}
            </div>
          </div>
          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" render={<Link href={`/tasks/${task.id}/edit`} />} nativeButton={false}>
                <Pencil /> Edit
              </Button>
              {isSuperAdmin && <DeleteTaskButton taskId={task.id} title={task.title} />}
            </div>
          )}
        </div>
        {canEdit && (
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 border-t pt-4">
            <StatusControl taskId={task.id} status={task.status} />
            {!isSuperAdmin && (
              <SubmitForReviewButton taskId={task.id} submittedAt={task.submitted_for_review_at} timezone={timezone} />
            )}
          </div>
        )}
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <SectionCard title="Description" icon={FileText}>
            <p className="px-5 py-4 text-sm leading-relaxed break-words whitespace-pre-wrap">
              {task.description || <span className="text-muted-foreground">No description.</span>}
            </p>
          </SectionCard>

          <SectionCard title="Customer" icon={UserRound}>
            <dl className="grid gap-4 px-5 py-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted-foreground">Customer Name</dt>
                <dd className="font-medium text-heading">{task.customer_name ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Contact Details</dt>
                <dd className="font-medium break-words text-heading">{task.customer_contact ?? "—"}</dd>
              </div>
            </dl>
          </SectionCard>

          <SectionCard title="Customer messages" icon={MessageSquareText}>
            <div className="space-y-4 px-5 py-4">
              {messages.length === 0 ? (
                <p className="text-sm text-muted-foreground">No customer message recorded yet.</p>
              ) : (
                <ol className="space-y-3">
                  {messages.map((m, i) => (
                    <li key={m.id} className={i === 0 ? "rounded-xl border border-ring/40 bg-accent/30 p-4" : "rounded-xl border p-4"}>
                      <p className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        {i === 0 && <span className="bg-brand-gradient rounded-full px-1.5 py-px text-[10px] font-semibold text-white">Latest</span>}
                        <span className="font-medium text-heading">{name(m.author_id)}</span>
                        <span>· {formatDateTime(m.created_at, timezone)}</span>
                      </p>
                      <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{m.body}</p>
                    </li>
                  ))}
                </ol>
              )}
              {canEdit && <AddCustomerMessage taskId={task.id} />}
            </div>
          </SectionCard>

          <SectionCard title="Internal notes" icon={NotebookPen}>
            <p className="px-5 py-4 text-sm leading-relaxed break-words whitespace-pre-wrap">
              {task.internal_notes || <span className="text-muted-foreground">No internal notes.</span>}
            </p>
          </SectionCard>

          <SectionCard title="Attachments" icon={Paperclip}>
            <div className="px-5 py-4">
              <AttachmentManager
                kind="task"
                parentId={task.id}
                attachments={attachments}
                names={Object.fromEntries(names)}
                timezone={timezone}
                canUpload={true}
                getUrl={getTaskAttachmentUrl}
              />
            </div>
          </SectionCard>
        </div>

        <aside className="space-y-4">
          <SectionCard title="Details">
            <dl className="divide-y text-sm">
              {[
                ["Assigned Employee", name(task.assigned_to)],
                ["Created By", name(task.created_by)],
                ["Created Date", formatDateTime(task.created_at, timezone)],
                ["Deadline", task.due_date ? `${formatDay(task.due_date)}, ${dueTimeLabel}${task.due_time ? "" : " (default)"}` : "—"],
                ["Last Updated", formatDateTime(task.updated_at, timezone)],
                ["Completed", task.completed_at ? formatDateTime(task.completed_at, timezone) : "—"],
                ["Submitted for Review", task.submitted_for_review_at ? formatDateTime(task.submitted_for_review_at, timezone) : "—"],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 px-5 py-2.5">
                  <dt className="text-xs text-muted-foreground">{k}</dt>
                  <dd className="text-right text-xs font-medium text-heading">{v}</dd>
                </div>
              ))}
            </dl>
          </SectionCard>

          <SectionCard title="Completion timeline" icon={CalendarClock}>
            <ol className="divide-y text-sm">
              {[
                ["Created", formatDateTime(task.created_at, timezone)],
                ["Assigned", `${formatDateTime(task.assigned_at, timezone)} · ${name(task.assigned_to)}`],
                ["Deadline", performance?.deadline_at ? formatDateTime(performance.deadline_at, timezone) : "No deadline"],
                ["Completed", task.completed_at ? formatDateTime(task.completed_at, timezone) : "Not completed"],
              ].map(([k, v]) => (
                <li key={k} className="flex justify-between gap-3 px-5 py-2.5">
                  <span className="text-xs text-muted-foreground">{k}</span>
                  <span className="text-right text-xs font-medium text-heading">{v}</span>
                </li>
              ))}
              <li className="flex items-center justify-between gap-3 px-5 py-2.5">
                <span className="text-xs text-muted-foreground">Result</span>
                {performance ? <PerformanceBadge result={performance.result} minutesLate={performance.minutes_late} /> : <span className="text-xs">—</span>}
              </li>
            </ol>
            {completions.length > 0 && (
              <div className="border-t px-5 py-3">
                <p className="mb-2 text-xs font-medium text-heading">Completion history</p>
                <ul className="space-y-2">
                  {completions.map((c) => (
                    <li key={c.id} className="text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="tabular-nums">{formatDateTime(c.completed_at, timezone)}</span>
                        <PerformanceBadge result={c.result} />
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Deadline then: {c.deadline_at ? formatDateTime(c.deadline_at, timezone) : "none"}
                        {c.minutes_late > 0 && ` · ${formatLateness(c.minutes_late)} late`}
                        {c.reopened_at && ` · reopened ${formatDateTime(c.reopened_at, timezone)}`}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </SectionCard>

          <SectionCard title={`Reminders sent (${reminders.length})`} icon={BellRing}>
            {reminders.length === 0 ? (
              <p className="px-5 py-4 text-sm text-muted-foreground">
                {task.status === "completed" ? "Completed – no reminders." : task.due_date ? "None yet. Reminders start near the deadline." : "No deadline set."}
              </p>
            ) : (
              <ul className="divide-y">
                {reminders.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2 px-5 py-2 text-xs">
                    <span className={r.kind === "overdue" ? "font-medium text-destructive" : r.kind === "blocked" ? "font-medium text-muted-foreground" : "text-heading"}>
                      {r.kind === "due_soon" ? "Due soon" : r.kind === "blocked" ? "Blocked past deadline" : `Overdue reminder ${r.slot + 1}`}
                    </span>
                    <span className="text-muted-foreground tabular-nums">{formatDateTime(r.sent_at, timezone)}</span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Activity history" icon={History}>
            {activity.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted-foreground">No activity yet.</p>
            ) : (
              <ol className="relative space-y-4 px-5 py-4 before:absolute before:top-5 before:bottom-5 before:left-[25px] before:w-px before:bg-border">
                {activity.map((a) => (
                  <li key={a.id} className="relative flex gap-3">
                    <span className="bg-brand-gradient relative z-10 mt-1 size-2.5 shrink-0 rounded-full ring-4 ring-card" aria-hidden />
                    <div className="min-w-0 text-sm">
                      <p>
                        <span className="font-medium text-heading">{name(a.actor_id)}</span>{" "}
                        {TASK_ACTIVITY_LABEL[a.action]?.replace(" a task", "") ?? humanize(a.action).toLowerCase()}
                      </p>
                      {a.action === "deadline_changed" && <DeadlineChange details={a.details} timezone={timezone} />}
                      {a.action !== "created" && a.from_status && a.to_status && (
                        <p className="text-xs text-muted-foreground">
                          {TASK_STATUS_META[a.from_status].label} → {TASK_STATUS_META[a.to_status].label}
                        </p>
                      )}
                      <p className="text-[11px] text-muted-foreground">{formatDateTime(a.created_at, timezone)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </SectionCard>
        </aside>
      </div>
    </div>
  );
}

function DeadlineChange({ details, timezone }: { details: unknown; timezone: string }) {
  const d = (details ?? {}) as { from_deadline?: string | null; to_deadline?: string | null };
  const fmt = (v: string | null | undefined) => (v ? formatDateTime(v, timezone) : "none");
  return (
    <p className="text-xs text-muted-foreground">
      {fmt(d.from_deadline)} → {fmt(d.to_deadline)}
    </p>
  );
}
