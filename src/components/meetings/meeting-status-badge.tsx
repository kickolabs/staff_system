import { cn } from "@/lib/utils";
import { MEETING_STATUS_LABEL, type MeetingStatus } from "@/lib/validation/meeting";

const CLS: Record<MeetingStatus, string> = {
  scheduled: "bg-status-progress/10 text-status-progress border-status-progress/20",
  in_progress: "bg-status-bidding/10 text-status-bidding border-status-bidding/20",
  completed: "bg-status-completed/10 text-status-completed border-status-completed/20",
  cancelled: "bg-muted text-muted-foreground border-border line-through",
};

export function MeetingStatusBadge({ status }: { status: MeetingStatus }) {
  return (
    <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap", CLS[status])}>
      {MEETING_STATUS_LABEL[status]}
    </span>
  );
}
