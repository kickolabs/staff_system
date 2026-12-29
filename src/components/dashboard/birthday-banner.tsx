import Link from "next/link";
import { CakeSlice } from "lucide-react";
import { UserAvatar } from "@/components/shared/user-avatar";

type Birthday = { profile_id: string; full_name: string; avatarUrl: string | null };

/** Automatic birthday notice on the dashboard (plan "Additional features" §2.2). */
export function BirthdayBanner({ birthdays, currentUserId }: { birthdays: Birthday[]; currentUserId: string }) {
  if (!birthdays.length) return null;
  return (
    <section aria-label="Today's birthdays" className="space-y-2">
      {birthdays.map((b) => {
        const self = b.profile_id === currentUserId;
        return (
          <Link
            key={b.profile_id}
            href="/events"
            className="flex items-center gap-3 rounded-2xl border border-chart-1/25 bg-chart-1/5 px-4 py-3 shadow-soft transition-colors hover:border-chart-1/50"
          >
            <UserAvatar name={b.full_name} url={b.avatarUrl} size={40} />
            <p className="min-w-0 flex-1 text-sm">
              {self ? (
                <>
                  <span className="font-semibold text-heading">Happy birthday, {b.full_name}!</span>{" "}
                  <span className="text-muted-foreground">Best wishes from everyone at Maverick Ghouse.</span>
                </>
              ) : (
                <>
                  <span className="font-semibold text-heading">Today is {b.full_name}&apos;s birthday!</span>{" "}
                  <span className="text-muted-foreground">Wish {b.full_name} a happy birthday.</span>
                </>
              )}
            </p>
            <CakeSlice className="size-6 shrink-0 text-chart-1" aria-hidden />
          </Link>
        );
      })}
    </section>
  );
}
