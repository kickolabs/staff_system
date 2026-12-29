import { requireSession } from "@/lib/auth";
import { getAdminDashboard, getEmployeeDashboard } from "@/lib/data/dashboard";
import { AdminDashboard } from "@/components/dashboard/admin-dashboard";
import { EmployeeDashboard } from "@/components/dashboard/employee-dashboard";
import { RoleBadge } from "@/components/shared/role-badge";
import { formatDate } from "@/lib/format";
import { getBirthdays } from "@/lib/data/events";
import { BirthdayBanner } from "@/components/dashboard/birthday-banner";

export const metadata = { title: "Overview" };

export default async function OverviewPage() {
  const { profile, isSuperAdmin } = await requireSession();

  // Role decides WHICH dashboard renders; RLS decides WHAT data each can load.
  const todaysBirthdays = (await getBirthdays()).filter((b) => b.days_remaining === 0);
  const content = isSuperAdmin ? (
    <AdminDashboard data={await getAdminDashboard()} />
  ) : (
    <EmployeeDashboard data={await getEmployeeDashboard(profile.id)} />
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <section className="relative overflow-hidden rounded-2xl border bg-card px-6 py-5 shadow-soft">
        <div className="bg-brand-gradient absolute inset-x-0 top-0 h-1" aria-hidden />
        <p className="text-xs text-muted-foreground">{formatDate(new Date())}</p>
        <h2 className="mt-0.5 text-xl font-semibold">Welcome, {profile.full_name}</h2>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <RoleBadge isSuperAdmin={isSuperAdmin} />
          {profile.designation && <span>{profile.designation}</span>}
          <span aria-hidden>·</span>
          <span>{profile.employee_id}</span>
        </div>
      </section>
      <BirthdayBanner birthdays={todaysBirthdays} currentUserId={profile.id} />
      {content}
    </div>
  );
}
