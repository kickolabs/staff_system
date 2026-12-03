import { cn } from "@/lib/utils";

const STYLES: Record<string, string> = {
  low: "text-muted-foreground border-border bg-muted/50",
  medium: "text-status-progress border-status-progress/20 bg-status-progress/5",
  high: "text-status-pending border-status-pending/25 bg-status-pending/10",
  urgent: "text-status-blocked border-status-blocked/25 bg-status-blocked/10",
};

export function PriorityBadge({ priority }: { priority: string }) {
  return (
    <span className={cn("inline-flex rounded-md border px-1.5 py-0.5 text-[11px] font-medium capitalize", STYLES[priority])}>
      {priority}
    </span>
  );
}
