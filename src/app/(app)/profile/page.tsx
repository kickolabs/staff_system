import { IdCard, KeyRound, ShieldAlert } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { avatarUrls } from "@/lib/data/staff";
import { SectionCard } from "@/components/dashboard/section-card";
import { AvatarUpload } from "@/components/shared/avatar-upload";
import { RoleBadge } from "@/components/shared/role-badge";
import { ChangePasswordForm, PhoneForm } from "@/components/profile/profile-forms";
import { formatDay } from "@/lib/format";

export const metadata = { title: "My Profile" };

export default async function ProfilePage() {
  const { profile: p, isSuperAdmin, mustChangePassword } = await requireSession();
  const avatar = p.avatar_path ? (await avatarUrls([p.avatar_path])).get(p.avatar_path) ?? null : null;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="flex flex-wrap items-center gap-4 rounded-2xl border bg-card p-5 shadow-soft">
        <AvatarUpload profileId={p.id} name={p.full_name} url={avatar} />
        <div>
          <h2 className="text-lg font-semibold">{p.full_name}</h2>
          <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
            <RoleBadge isSuperAdmin={isSuperAdmin} /> {p.designation}
          </div>
        </div>
      </header>

      {mustChangePassword && (
        <p className="flex items-start gap-2 rounded-xl border border-status-pending/30 bg-status-pending/10 px-4 py-3 text-sm text-status-pending">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          You are using a temporary password. Please choose your own password below.
        </p>
      )}

      <SectionCard title="My details" icon={IdCard}>
        <div className="space-y-4 px-5 py-4">
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            {[
              ["Employee ID", p.employee_id],
              ["Email", p.email],
              ["Designation", p.designation ?? "—"],
              ["Department", p.department ?? "—"],
              ["Company Name", p.company_name ?? "—"],
              ["Joining Date", p.joining_date ? formatDay(p.joining_date) : "—"],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="font-medium text-heading">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">To change your name, email, designation or department, please contact Management.</p>
          <PhoneForm phone={p.phone} />
        </div>
      </SectionCard>

      <SectionCard title="Change password" icon={KeyRound}>
        <div className="px-5 py-4">
          <ChangePasswordForm />
        </div>
      </SectionCard>
    </div>
  );
}
