"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCheck, Circle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { markAllNotificationsRead, markNotificationRead } from "@/app/(app)/notifications/actions";
import { cn } from "@/lib/utils";

export function NotificationRow({
  id,
  title,
  body,
  link,
  read,
  meta,
}: {
  id: string;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  meta: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function open() {
    start(async () => {
      if (!read) await markNotificationRead(id, true);
      if (link) router.push(link);
      else router.refresh();
    });
  }

  return (
    <li className={cn("flex gap-3 px-5 py-3.5", !read && "bg-accent/30")}>
      <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", read ? "bg-border" : "bg-brand-gradient")} aria-hidden />
      <button type="button" onClick={open} className="min-w-0 flex-1 text-left">
        <span className="block text-sm font-medium text-heading hover:underline">{title}</span>
        <span className="mt-0.5 block text-xs whitespace-pre-line text-muted-foreground">{body}</span>
        <span className="mt-1 block text-[11px] text-muted-foreground">{meta}</span>
      </button>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={read ? "Mark as unread" : "Mark as read"}
        title={read ? "Mark as unread" : "Mark as read"}
        disabled={pending}
        onClick={() =>
          start(async () => {
            await markNotificationRead(id, !read);
            router.refresh();
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" /> : read ? <Circle /> : <CheckCheck />}
      </Button>
    </li>
  );
}

export function MarkAllReadButton({ disabled }: { disabled: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={disabled || pending}
      onClick={() =>
        start(async () => {
          const res = await markAllNotificationsRead();
          if (res.ok) toast.success(res.message ?? "Done");
          else toast.error(res.error);
          router.refresh();
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <CheckCheck />} Mark all as read
    </Button>
  );
}
