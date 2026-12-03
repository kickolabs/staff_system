import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ClipboardCheck, History, ListOrdered } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { getAttendanceRecord } from "@/lib/data/attendance";
import { getOrgTimezone, staffNameMap } from "@/lib/data/tasks";
import { SectionCard } from "@/components/dashboard/section-card";
import { AttendanceStatusBadge } from "@/components/attendance/attendance-status-badge";
import { AttendanceReviewForm } from "@/components/attendance/review-form";
import { ATTENDANCE_EVENT_LABEL } from "@/lib/constants";
import { lunchDuration, workedDuration } from "@/lib/attendance";
import { formatDateTime, formatDay, formatTime } from "@/lib/format";
import type { Json } from "@/lib/types/database";

export const metadata = { title: "Attendance record" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRACKED: Record<string, string> = {
  status: "Status",
  check_in_at: "Check-in",
  lunch_out_at: "Lunch Out",
  lunch_in_at: "Lunch In",
  check_out_at: "Check-out",
  admin_remarks: "Remarks",
};

function changes(oldData: Json, newData: Json, timezone: string): string[] {
  const o = (oldData ?? {}) as Record<string, unknown>;
  const n = (newData ?? {}) as Record<string, unknown>;
  const fmt = (k: string, v: unknown) =>
    v == null || v === "" ? "—" : k.endsWith("_at") ? formatTime(String(v), timezone, true) : String(v).replace(/_/g, " ");
  return Object.keys(TRACKED)
    .filter((k) => JSON.stringify(o[k] ?? null) !== JSON.stringify(n[k] ?? null))
    .map((k) => `${TRACKED[k]}: ${fmt(k, o[k])} → ${fmt(k, n[k])}`);
}

export default async function AttendanceRecordPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { isSuperAdmin } = await requireSession();
  const [record, names, timezone] = await Promise.all([getAttendanceRecord(id), staffNameMap(), getOrgTimezone()]);
  if (!record) notFound();
  const { row, events, audit } = record;
  const name = (uid: string | null) => (uid ? names.get(uid) ?? "Staff member" : "System");

  return (
    <div className="mx-auto max-w-[1100px] space-y-4">
      <Link
        href={isSuperAdmin ? `/attendance?view=history&employee=${row.employee_id}` : "/attendance"}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading"
      >
        <ArrowLeft className="size-4" /> Back to attendance
      </Link>

      <header className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-5 shadow-soft">
        <div className="flex-1">
          <h2 className="text-lg font-semibold">{name(row.employee_id)}</h2>
          <p className="text-sm text-muted-foreground">{formatDay(row.work_date)}</p>
        </div>
        <AttendanceStatusBadge status={row.status} />
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <SectionCard title="Recorded events (exact server time)" icon={ListOrdered}>
            {events.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted-foreground">No events recorded.</p>
            ) : (
              <ul className="divide-y">
                {events.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
                    <span className="w-24 text-sm font-medium text-heading">{ATTENDANCE_EVENT_LABEL[e.event_type]}</span>
                    <span className="text-sm text-heading tabular-nums">{formatTime(e.occurred_at, timezone, true)}</span>
                    <span className="ml-auto text-xs text-muted-foreground">
                      {e.source === "self" ? "Recorded by employee" : `Correction by ${name(e.recorded_by)}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <dl className="grid grid-cols-2 gap-2 border-t p-4 text-center">
              <div className="rounded-lg bg-muted/60 py-2">
                <dt className="text-[11px] text-muted-foreground">Lunch break</dt>
                <dd className="text-sm font-medium text-heading">{lunchDuration(row) ?? "—"}</dd>
              </div>
              <div className="rounded-lg bg-muted/60 py-2">
                <dt className="text-[11px] text-muted-foreground">Time worked</dt>
                <dd className="text-sm font-medium text-heading">{workedDuration(row) ?? "—"}</dd>
              </div>
            </dl>
          </SectionCard>

          {isSuperAdmin && (
            <SectionCard title="Audit history" icon={History}>
              {audit.length === 0 ? (
                <p className="px-5 py-6 text-sm text-muted-foreground">No changes recorded.</p>
              ) : (
                <ol className="divide-y">
                  {audit.map((a) => {
                    const diff = a.action === "INSERT" ? ["Record created"] : changes(a.old_data, a.new_data, timezone);
                    return (
                      <li key={a.id} className="px-5 py-3 text-sm">
                        <p className="text-xs text-muted-foreground">
                          <span className="font-medium text-heading">{name(a.actor_id)}</span> · {formatDateTime(a.created_at, timezone)}
                        </p>
                        <ul className="mt-1 space-y-0.5">
                          {(diff.length ? diff : ["Updated"]).map((d) => (
                            <li key={d} className="text-xs">{d}</li>
                          ))}
                        </ul>
                      </li>
                    );
                  })}
                </ol>
              )}
            </SectionCard>
          )}
        </div>

        <aside className="space-y-4">
          <SectionCard title={isSuperAdmin ? "Management review" : "Review status"} icon={ClipboardCheck}>
            <div className="space-y-3 p-5">
              {row.verified_at && (
                <p className="text-xs text-muted-foreground">
                  Verified by <span className="font-medium text-heading">{name(row.verified_by)}</span> on {formatDateTime(row.verified_at, timezone)}
                </p>
              )}
              {isSuperAdmin ? (
                <AttendanceReviewForm id={row.id} status={row.status} remarks={row.admin_remarks} />
              ) : (
                <p className="text-sm whitespace-pre-wrap">
                  {row.admin_remarks ?? <span className="text-muted-foreground">No remarks from Management.</span>}
                </p>
              )}
            </div>
          </SectionCard>
        </aside>
      </div>
    </div>
  );
}
