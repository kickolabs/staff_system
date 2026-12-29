import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarClock, ClipboardCheck, History, Pencil } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getOrgTimezone, staffNameMap } from "@/lib/data/tasks";
import { SectionCard } from "@/components/dashboard/section-card";
import { PermissionStatusBadge } from "@/components/attendance/permission-table";
import { PermissionForm } from "@/components/attendance/permission-form";
import { CancelPermissionButton, PermissionReviewPanel } from "@/components/attendance/permission-review";
import { formatClock, formatDateTime, formatDay, todayIn } from "@/lib/format";
import { formatDuration, leaveLabel } from "@/lib/permissions";
import { humanize } from "@/lib/constants";

export const metadata = { title: "Permission request" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PermissionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { profile, isSuperAdmin } = await requireSession();
  const supabase = await createClient();
  const [{ data: r }, { data: history }, names, timezone] = await Promise.all([
    supabase.from("permission_requests").select("*").eq("id", id).maybeSingle(),
    supabase.from("permission_approval_history").select("id, action, actor_id, from_status, to_status, details, created_at").eq("request_id", id).order("created_at", { ascending: false }),
    staffNameMap(),
    getOrgTimezone(),
  ]);
  if (!r) notFound(); // missing, or another employee's request (RLS)
  const name = (uid: string | null) => (uid ? names.get(uid) ?? "Staff member" : "System");
  const calculated = Number(r.leave_days);
  const effective = r.leave_days_override === null ? calculated : Number(r.leave_days_override);
  const isOwner = r.employee_id === profile.id;

  return (
    <div className="mx-auto max-w-[1100px] space-y-4">
      <Link href={isSuperAdmin ? "/attendance?view=permissions" : "/attendance"} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to {isSuperAdmin ? "permission requests" : "attendance"}
      </Link>

      <header className="flex flex-wrap items-start gap-3 rounded-2xl border bg-card p-5 shadow-soft">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold">Permission – {name(r.employee_id)}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {formatDay(r.permission_date)} · {formatClock(r.start_time)} – {formatClock(r.end_time)} · {formatDuration(r.duration_minutes)}
          </p>
        </div>
        <PermissionStatusBadge status={r.status} />
        {isOwner && r.status === "pending" && <CancelPermissionButton id={r.id} />}
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <SectionCard title="Request" icon={CalendarClock}>
            <dl className="grid gap-x-6 gap-y-3 px-5 py-4 text-sm sm:grid-cols-2">
              {[
                ["Employee Name", name(r.employee_id)],
                ["Permission Date", formatDay(r.permission_date)],
                ["Start – End", `${formatClock(r.start_time)} – ${formatClock(r.end_time)}`],
                ["Total Permission Hours", formatDuration(r.duration_minutes)],
                ["Leave (by rule)", leaveLabel(calculated)],
                ["Leave applied", `${leaveLabel(effective)}${r.leave_days_override !== null ? " (adjusted by Management)" : ""}`],
                ["Requested", formatDateTime(r.created_at, timezone)],
                ["Reviewed", r.reviewed_at ? `${name(r.reviewed_by)} · ${formatDateTime(r.reviewed_at, timezone)}` : "—"],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-muted-foreground">{k}</dt>
                  <dd className="font-medium text-heading">{v}</dd>
                </div>
              ))}
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted-foreground">Reason</dt>
                <dd className="whitespace-pre-wrap">{r.reason}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted-foreground">Remarks</dt>
                <dd className="whitespace-pre-wrap">{r.remarks ?? "—"}</dd>
              </div>
            </dl>
          </SectionCard>

          {isSuperAdmin && (
            <SectionCard title="Edit request" icon={Pencil}>
              <div className="px-5 py-4">
                <PermissionForm
                  today={todayIn(timezone)}
                  initial={{ id: r.id, permission_date: r.permission_date, start_time: r.start_time, end_time: r.end_time, reason: r.reason, remarks: r.remarks }}
                />
              </div>
            </SectionCard>
          )}
        </div>

        <aside className="space-y-4">
          <SectionCard title={isSuperAdmin ? "Management review" : "Review"} icon={ClipboardCheck}>
            <div className="p-5">
              {isSuperAdmin ? (
                <PermissionReviewPanel id={r.id} status={r.status} calculatedLeave={calculated} override={r.leave_days_override === null ? null : Number(r.leave_days_override)} remarks={r.admin_remarks} />
              ) : (
                <>
                  <p className="text-xs font-medium text-heading">Management remarks</p>
                  <p className="mt-1 text-sm whitespace-pre-wrap">{r.admin_remarks ?? <span className="text-muted-foreground">None yet.</span>}</p>
                </>
              )}
            </div>
          </SectionCard>
          <SectionCard title="Permission history" icon={History}>
            <ol className="divide-y">
              {(history ?? []).map((h) => (
                <li key={h.id} className="px-5 py-2.5 text-sm">
                  <p>
                    <span className="font-medium text-heading">{name(h.actor_id)}</span> {humanize(h.action).toLowerCase()}
                    {h.from_status && h.to_status && h.from_status !== h.to_status && (
                      <span className="text-muted-foreground"> ({humanize(h.from_status)} → {humanize(h.to_status)})</span>
                    )}
                  </p>
                  <p className="text-[11px] text-muted-foreground">{formatDateTime(h.created_at, timezone)}</p>
                </li>
              ))}
            </ol>
          </SectionCard>
        </aside>
      </div>
    </div>
  );
}
