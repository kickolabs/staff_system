import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { avatarUrls } from "@/lib/data/staff";

// Per-user data on every page: never statically cache the authenticated area.
export const dynamic = "force-dynamic";

export default async function AuthenticatedLayout({ children }: { children: React.ReactNode }) {
  const { profile, isSuperAdmin, mustChangePassword } = await requireSession();
  const supabase = await createClient();
  const [{ data: unreadNews }, avatars] = await Promise.all([
    supabase.rpc("unread_announcement_count"),
    avatarUrls([profile.avatar_path]),
  ]);

  return (
    <AppShell
      user={{
        id: profile.id,
        fullName: profile.full_name,
        email: profile.email,
        designation: profile.designation,
        isSuperAdmin,
        avatarUrl: profile.avatar_path ? avatars.get(profile.avatar_path) ?? null : null,
      }}
      badges={{ "/news": isSuperAdmin ? 0 : (unreadNews ?? 0) }}
    >
      {mustChangePassword && (
        <div className="no-print mx-auto mb-4 flex max-w-[1400px] flex-wrap items-center gap-2 rounded-xl border border-status-pending/30 bg-status-pending/10 px-4 py-2.5 text-sm text-status-pending">
          <ShieldAlert className="size-4" />
          You signed in with a temporary password.
          <Link href="/profile" className="font-medium underline">Choose your own password</Link>
        </div>
      )}
      {children}
    </AppShell>
  );
}
