"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Archive, Loader2, Megaphone, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setAnnouncementStatus } from "@/app/(app)/news/actions";

export function AnnouncementStatusButtons({ id, status }: { id: string; status: "draft" | "published" | "archived" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const set = (s: "published" | "archived" | "draft") =>
    start(async () => {
      const res = await setAnnouncementStatus(id, s);
      if (res.ok) {
        toast.success(res.message ?? "Saved");
        router.refresh();
      } else toast.error(res.error);
    });
  return (
    <>
      {status !== "published" && (
        <Button size="sm" disabled={pending} onClick={() => set("published")} className="bg-brand-gradient text-white hover:opacity-95">
          {pending ? <Loader2 className="animate-spin" /> : <Megaphone />} Publish
        </Button>
      )}
      {status === "published" && (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => set("archived")}>
          {pending ? <Loader2 className="animate-spin" /> : <Archive />} Archive
        </Button>
      )}
      {status === "archived" && (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => set("draft")}>
          <Undo2 /> Move to draft
        </Button>
      )}
    </>
  );
}
