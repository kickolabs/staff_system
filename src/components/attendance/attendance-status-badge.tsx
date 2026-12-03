import { cn } from "@/lib/utils";

const META: Record<string, { label: string; cls: string }> = {
  in_progress: { label: "Working", cls: "bg-status-progress/10 text-status-progress border-status-progress/20" },
  complete: { label: "Complete", cls: "bg-status-completed/10 text-status-completed border-status-completed/20" },
  pending_verification: { label: "Pending Verification", cls: "bg-status-pending/10 text-status-pending border-status-pending/20" },
  verified: { label: "Verified", cls: "bg-status-completed/15 text-status-completed border-status-completed/30" },
  exception: { label: "Exception", cls: "bg-status-blocked/10 text-status-blocked border-status-blocked/20" },
  not_recorded: { label: "Not Recorded", cls: "bg-muted text-muted-foreground border-border" },
};

/** Missing records are "Not Recorded" – never "Absent" (plan §15.5). */
export function AttendanceStatusBadge({ status, className }: { status: string | null; className?: string }) {
  const m = META[status ?? "not_recorded"] ?? META.not_recorded!;
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap", m.cls, className)}>
      {m.label}
    </span>
  );
}
