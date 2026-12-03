"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BadgeCheck, Flag, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { reviewAttendance } from "@/app/(app)/attendance/actions";

/** Management review of one attendance day. */
export function AttendanceReviewForm({ id, status, remarks }: { id: string; status: string; remarks: string | null }) {
  const router = useRouter();
  const [text, setText] = useState(remarks ?? "");
  const [pending, start] = useTransition();
  const [which, setWhich] = useState<string | null>(null);

  function submit(next: "verified" | "exception" | "pending_verification") {
    setWhich(next);
    start(async () => {
      const res = await reviewAttendance({ id, status: next, remarks: text });
      setWhich(null);
      if (res.ok) {
        toast.success(res.message ?? "Saved");
        router.refresh();
      } else toast.error(res.error);
    });
  }

  return (
    <div className="space-y-3">
      <label htmlFor="admin-remarks" className="text-xs font-medium text-heading">
        Management remarks
      </label>
      <Textarea
        id="admin-remarks"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        maxLength={2000}
        placeholder="e.g. Late check-in approved – client meeting"
      />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={pending} onClick={() => submit("verified")} className="bg-brand-gradient text-white hover:opacity-95">
          {which === "verified" ? <Loader2 className="animate-spin" /> : <BadgeCheck />} Verify
        </Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={() => submit("exception")}>
          {which === "exception" ? <Loader2 className="animate-spin" /> : <Flag />} Mark exception
        </Button>
        {(status === "verified" || status === "exception") && (
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => submit("pending_verification")}>
            {which === "pending_verification" ? <Loader2 className="animate-spin" /> : <RotateCcw />} Reopen
          </Button>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground">
        Verified days are locked: employees can no longer record actions for that day. Every review is kept in the audit history.
      </p>
    </div>
  );
}
