import Link from "next/link";
import { BellOff } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getOrgTimezone } from "@/lib/data/tasks";
import { MarkAllReadButton, NotificationRow } from "@/components/notifications/notification-row";
import { Pagination } from "@/components/shared/pagination";
import { formatDateTime, formatRelative } from "@/lib/format";
import { humanize } from "@/lib/constants";
import { cn } from "@/lib/utils";

export const metadata = { title: "Notifications" };

const PAGE = 25;
const CATEGORIES = ["task", "reminder", "attendance", "finance", "bill", "salary", "meeting", "event", "b2b", "staff", "announcement"] as const;

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { isSuperAdmin } = await requireSession();
  const sp = await searchParams;
  const state = sp.state === "unread" || sp.state === "read" ? sp.state : "all";
  const category = CATEGORIES.includes(sp.category as (typeof CATEGORIES)[number]) ? sp.category! : null;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  const supabase = await createClient();
  let q = supabase.from("notifications").select("id, title, body, link, read_at, category, created_at", { count: "exact" });
  if (state === "unread") q = q.is("read_at", null);
  if (state === "read") q = q.not("read_at", "is", null);
  if (category) q = q.eq("category", category);
  const [{ data, count, error }, unread, timezone] = await Promise.all([
    q.order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1),
    supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
    getOrgTimezone(),
  ]);
  if (error) throw new Error(`Could not load notifications: ${error.message}`);

  const href = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const merged = { state: state === "all" ? null : state, category, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    return p.toString() ? `/notifications?${p}` : "/notifications";
  };
  const chip = (active: boolean) =>
    cn("inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-xs font-medium", active ? "bg-brand-gradient border-transparent text-white" : "bg-card hover:bg-muted");

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Notification history</h2>
          <p className="text-sm text-muted-foreground">{unread.count ?? 0} unread</p>
        </div>
        <MarkAllReadButton disabled={!unread.count} />
      </div>

      <div className="flex flex-wrap gap-1">
        {(["all", "unread", "read"] as const).map((s) => (
          <Link key={s} href={href({ state: s === "all" ? null : s })} className={chip(state === s)} aria-current={state === s ? "page" : undefined}>
            {humanize(s)}
          </Link>
        ))}
        <span className="mx-1 w-px bg-border" aria-hidden />
        <Link href={href({ category: null })} className={chip(!category)}>All types</Link>
        {CATEGORIES.filter((c) => isSuperAdmin || c !== "salary").map((c) => (
          <Link key={c} href={href({ category: c })} className={chip(category === c)}>
            {c === "b2b" ? "B2B" : humanize(c)}
          </Link>
        ))}
      </div>

      <section className="overflow-hidden rounded-2xl border bg-card shadow-soft">
        {!data?.length ? (
          <div className="px-6 py-14 text-center">
            <BellOff className="mx-auto size-8 text-muted-foreground/60" />
            <p className="mt-3 text-sm text-muted-foreground">No notifications.</p>
          </div>
        ) : (
          <ul className="divide-y">
            {data.map((n) => (
              <NotificationRow
                key={n.id}
                id={n.id}
                title={n.title}
                body={n.body}
                link={n.link}
                read={Boolean(n.read_at)}
                meta={`${n.category === "b2b" ? "B2B" : humanize(n.category)} · ${formatDateTime(n.created_at, timezone)} (${formatRelative(n.created_at, timezone)})`}
              />
            ))}
          </ul>
        )}
      </section>
      <Pagination
        page={page}
        pageSize={PAGE}
        total={count ?? 0}
        params={Object.fromEntries(Object.entries({ state: state === "all" ? "" : state, category: category ?? "" }).filter(([, v]) => v))}
        basePath="/notifications"
      />
    </div>
  );
}
