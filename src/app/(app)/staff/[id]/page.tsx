import Link from "next/link";
import { notFound } from "next/navigation";
import { Activity, ArrowLeft, History, IdCard, ListChecks, Pencil } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { avatarUrls, getStaffMember } from "@/lib/data/staff";
import { getOrgTimezone, staffNameMap } from "@/lib/data/tasks";
import { SectionCard } from "@/components/dashboard/section-card";
import { RoleBadge } from "@/components/shared/role-badge";
import { AvatarUpload } from "@/components/shared/avatar-upload";
import { ResetPasswordButton, StatusToggle } from "@/components/staff/staff-controls";
import { Button } from "@/components/ui/button";
import { TASK_STATUSES, TASK_STATUS_META, humanize } from "@/lib/constants";
import { formatDateTime, formatDay, formatRelative } from "@/lib/format";
import type { Json } from "@/lib/types/database";

export const metadata = { title: "Staff member" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIELDS: Record<string, string> = {
  full_name: "Name", employee_id: "Employee ID", email: "Email", phone: "Phone", designation: "Designation",
  department: "Department", company_name: "Company name", joining_date: "Joining date", date_of_birth: "Date of birth", role: "Role", status: "Status", avatar_path: "Photo",
};

function diff(o: Json, n: Json) {
  const a = (o ?? {}) as Record<string, unknown>;
  const b = (n ?? {}) as Record<string, unknown>;
  return Object.keys(FIELDS)
    .filter((k) => JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null))
    .map((k) => (k === "avatar_path" ? "Photo changed" : `${FIELDS[k]}: ${String(a[k] ?? "—").replace(/_/g, " ")} → ${String(b[k] ?? "—").replace(/_/g, " ")}`));
}

export default async function StaffMemberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { profile: me } = await requireSuperAdmin();
  const [data, timezone, names] = await Promise.all([getStaffMember(id), getOrgTimezone(), staffNameMap()]);
  if (!data) notFound();
  const { profile: p, activity, taskCounts, audit } = data;
  const avatar = p.avatar_path ? (await avatarUrls([p.avatar_path])).get(p.avatar_path) ?? null : null;
  const isSelf = p.id === me.id;

  return (
    <div className="mx-auto max-w-[1100px] space-y-4">
      <Link href="/staff" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to staff
      </Link>

      <header className="flex flex-wrap items-center gap-4 rounded-2xl border bg-card p-5 shadow-soft">
        <AvatarUpload profileId={p.id} name={p.full_name} url={avatar} />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold">{p.full_name}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <RoleBadge isSuperAdmin={p.role === "super_admin"} />
            <span className={p.status === "active" ? "text-status-completed" : ""}>{p.status === "active" ? "Active" : "Inactive"}</span>
            <span>· Last active {p.last_active_at ? formatRelative(p.last_active_at, timezone) : "never"}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" render={<Link href={`/staff/${p.id}/edit`} />} nativeButton={false}>
            <Pencil /> Edit profile
          </Button>
          {!isSelf && <ResetPasswordButton id={p.id} name={p.full_name} />}
          {!isSelf && <StatusToggle id={p.id} name={p.full_name} status={p.status} />}
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <SectionCard title="Staff details" icon={IdCard}>
            <dl className="grid gap-x-6 gap-y-3 px-5 py-4 text-sm sm:grid-cols-2">
              {[
                ["Full Name", p.full_name],
                ["Employee ID", p.employee_id],
                ["Email", p.email],
                ["Phone Number", p.phone ?? "—"],
                ["Designation", p.designation ?? "—"],
                ["Department", p.department ?? "—"],
                ["Company Name", p.company_name ?? "—"],
                ["Joining Date", p.joining_date ? formatDay(p.joining_date) : "—"],
                ["Date of Birth", p.date_of_birth ? formatDay(p.date_of_birth) : "—"],
                ["Account Created", formatDateTime(p.created_at, timezone)],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-muted-foreground">{k}</dt>
                  <dd className="font-medium break-words text-heading">{v}</dd>
                </div>
              ))}
            </dl>
          </SectionCard>

          <SectionCard title="Recent activity" icon={Activity} href={`/activity?employee=${p.id}`} linkLabel="Activity monitor">
            {activity.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted-foreground">No recorded activity yet.</p>
            ) : (
              <ul className="divide-y">
                {activity.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                    <span className="flex-1">
                      {humanize(a.category)}: {humanize(a.event_type.split(".").slice(1).join(" ") || a.event_type)}
                    </span>
                    <span className="text-xs text-muted-foreground">{formatDateTime(a.created_at, timezone)}</span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>

        <aside className="space-y-4">
          <SectionCard title={`Tasks (${taskCounts.total ?? 0})`} icon={ListChecks} href={`/tasks?employee=${p.id}`}>
            <dl className="divide-y text-sm">
              {TASK_STATUSES.map((s) => (
                <div key={s} className="flex justify-between px-5 py-2">
                  <dt className="flex items-center gap-2 text-muted-foreground">
                    <span className={`size-1.5 rounded-full ${TASK_STATUS_META[s].dot}`} /> {TASK_STATUS_META[s].label}
                  </dt>
                  <dd className="font-medium text-heading tabular-nums">{taskCounts[s] ?? 0}</dd>
                </div>
              ))}
            </dl>
          </SectionCard>
          <SectionCard title="Profile change history" icon={History}>
            {audit.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted-foreground">No changes recorded.</p>
            ) : (
              <ol className="divide-y">
                {audit.map((a) => (
                  <li key={a.id} className="px-5 py-2.5">
                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium text-heading">{a.actor_id ? names.get(a.actor_id) ?? "Management" : "System"}</span> ·{" "}
                      {formatDateTime(a.created_at, timezone)}
                    </p>
                    <ul className="text-xs">
                      {(a.action === "INSERT" ? ["Account created"] : diff(a.old_data, a.new_data)).map((l) => <li key={l}>{l}</li>)}
                    </ul>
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
