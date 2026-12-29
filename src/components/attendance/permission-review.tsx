"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban, CheckCircle2, Loader2, RotateCcw, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/shared/form-fields";
import { cancelPermission, reviewPermission } from "@/app/(app)/attendance/permission-actions";
import { leaveLabel } from "@/lib/permissions";

/** Management decision panel for one permission request. */
export function PermissionReviewPanel({
  id,
  status,
  calculatedLeave,
  override,
  remarks,
}: {
  id: string;
  status: string;
  calculatedLeave: number;
  override: number | null;
  remarks: string | null;
}) {
  const router = useRouter();
  const [text, setText] = useState(remarks ?? "");
  const [leave, setLeave] = useState(override === null ? "" : String(override));
  const [pending, start] = useTransition();
  const [which, setWhich] = useState<string | null>(null);

  const decide = (decision: "approved" | "rejected" | "pending") => {
    setWhich(decision);
    start(async () => {
      const res = await reviewPermission({ id, decision, admin_remarks: text, leave_days_override: leave });
      setWhich(null);
      if (res.ok) {
        toast.success(res.message ?? "Saved");
        router.refresh();
      } else toast.error(res.error);
    });
  };

  const options = [0, 0.5, 1, 1.5, 2, 2.5, 3];
  return (
    <div className="space-y-3">
      <label className="block space-y-1 text-xs font-medium text-heading">
        Leave to deduct
        <NativeSelect value={leave} onChange={(e) => setLeave(e.target.value)}>
          <option value="">As calculated – {leaveLabel(calculatedLeave)}</option>
          {options.map((o) => (
            <option key={o} value={String(o)}>Adjust: {leaveLabel(o)}</option>
          ))}
        </NativeSelect>
      </label>
      <label className="block space-y-1 text-xs font-medium text-heading">
        Management remarks
        <Textarea rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Required when rejecting" />
      </label>
      <div className="flex flex-wrap gap-2">
        {status !== "approved" && (
          <Button size="sm" disabled={pending} onClick={() => decide("approved")} className="bg-brand-gradient text-white hover:opacity-95">
            {which === "approved" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Approve
          </Button>
        )}
        {status !== "rejected" && (
          <Button size="sm" variant="destructive" disabled={pending} onClick={() => decide("rejected")}>
            {which === "rejected" ? <Loader2 className="animate-spin" /> : <XCircle />} Reject
          </Button>
        )}
        {status === "approved" && (
          <Button size="sm" variant="outline" disabled={pending} onClick={() => decide("approved")}>
            {which === "approved" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Save changes
          </Button>
        )}
        {(status === "approved" || status === "rejected") && (
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => decide("pending")}>
            <RotateCcw /> Reopen
          </Button>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground">Approved leave is deducted in Salary Management for the month of the permission date. The employee is notified.</p>
    </div>
  );
}

export function CancelPermissionButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await cancelPermission(id);
          if (res.ok) {
            toast.success(res.message ?? "Cancelled");
            router.refresh();
          } else toast.error(res.error);
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <Ban />} Cancel request
    </Button>
  );
}
