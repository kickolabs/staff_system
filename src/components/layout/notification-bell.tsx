"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { createClient } from "@/lib/supabase/client";
import { formatRelative } from "@/lib/format";
import type { Tables } from "@/lib/types/database";
import { cn } from "@/lib/utils";

type Notification = Tables<"notifications">;

const PREVIEW_LIMIT = 8;

export function NotificationBell({ userId }: { userId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    const supabase = createClient();
    const [{ data }, { count }] = await Promise.all([
      supabase
        .from("notifications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(PREVIEW_LIMIT),
      supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .is("read_at", null),
    ]);
    setItems(data ?? []);
    setUnread(count ?? 0);
  }, []);

  useEffect(() => {
    void load();
    const supabase = createClient();
    // RLS ensures only this user's rows are delivered; the filter narrows the stream.
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications", filter: `recipient_id=eq.${userId}` },
        () => void load(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, load]);

  async function openNotification(n: Notification) {
    if (!n.read_at) {
      await createClient().from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id);
    }
    setOpen(false);
    void load();
    if (n.link) router.push(n.link);
  }

  async function markAllRead() {
    await createClient().rpc("mark_all_notifications_read");
    void load();
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button variant="ghost" size="icon" className="relative" aria-label={`Notifications, ${unread} unread`} />
        }
      >
        <Bell className="size-5 text-muted-foreground" />
        {unread > 0 && (
          <span className="bg-brand-gradient absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(92vw,380px)] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="text-sm font-semibold text-heading">Notifications</p>
          <Button variant="ghost" size="xs" onClick={markAllRead} disabled={unread === 0}>
            <CheckCheck /> Mark all as read
          </Button>
        </div>
        <ul className="max-h-[60vh] overflow-y-auto">
          {items.length === 0 && (
            <li className="px-4 py-10 text-center text-sm text-muted-foreground">You&apos;re all caught up.</li>
          )}
          {items.map((n) => (
            <li key={n.id} className="border-b last:border-0">
              <button
                type="button"
                onClick={() => void openNotification(n)}
                className={cn(
                  "flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-muted",
                  !n.read_at && "bg-accent/40",
                )}
              >
                <span
                  aria-hidden
                  className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-brand-gradient")}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-heading">{n.title}</span>
                  <span className="line-clamp-2 text-xs whitespace-pre-line text-muted-foreground">{n.body}</span>
                  <span className="mt-1 block text-[11px] text-muted-foreground">{formatRelative(n.created_at)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="border-t p-2">
          <Link
            href="/notifications"
            onClick={() => setOpen(false)}
            className="block rounded-md py-1.5 text-center text-xs font-medium text-accent-foreground hover:bg-accent"
          >
            View notification history
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
