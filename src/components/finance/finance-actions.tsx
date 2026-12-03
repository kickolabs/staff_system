"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Loader2, Send, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { reviewFinancialRecord, submitFinancialRecord } from "@/app/(app)/finance/actions";

export function SubmitRecordButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      disabled={pending}
      className="bg-brand-gradient text-white hover:opacity-95"
      onClick={() =>
        start(async () => {
          const res = await submitFinancialRecord(id);
          if (res.ok) {
            toast.success(res.message ?? "Submitted");
            router.refresh();
          } else toast.error(res.error);
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <Send />} Submit for review
    </Button>
  );
}

/** Management decision: approve or reject (reason required when rejecting). */
export function ReviewPanel({ id, status, remarks }: { id: string; status: string; remarks: string | null }) {
  const router = useRouter();
  const [text, setText] = useState(remarks ?? "");
  const [pending, start] = useTransition();
  const [which, setWhich] = useState<string | null>(null);

  function decide(decision: "approved" | "rejected") {
    setWhich(decision);
    start(async () => {
      const res = await reviewFinancialRecord({ id, decision, remarks: text });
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
        rows={3}
        maxLength={2000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Required when rejecting – e.g. receipt missing"
      />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={pending || status === "approved"} onClick={() => decide("approved")} className="bg-brand-gradient text-white hover:opacity-95">
          {which === "approved" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Approve
        </Button>
        <Button size="sm" variant="destructive" disabled={pending || status === "rejected"} onClick={() => decide("rejected")}>
          {which === "rejected" ? <Loader2 className="animate-spin" /> : <XCircle />} Reject
        </Button>
      </div>
      <p className="text-[11px] text-muted-foreground">The employee is notified of your decision. Records are never deleted.</p>
    </div>
  );
}
