import { cn } from "@/lib/utils";
import { EVENT_CATEGORY_META, EVENT_STATUS_LABEL, type EventCategory } from "@/lib/validation/event";

const base = "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap";

export function EventCategoryBadge({ category }: { category: EventCategory }) {
  return <span className={cn(base, EVENT_CATEGORY_META[category].cls)}>{EVENT_CATEGORY_META[category].label}</span>;
}

export function EventStatusBadge({ status }: { status: "scheduled" | "completed" | "cancelled" }) {
  const cls =
    status === "completed"
      ? "bg-status-completed/10 text-status-completed border-status-completed/20"
      : status === "cancelled"
        ? "bg-muted text-muted-foreground border-border line-through"
        : "bg-status-progress/10 text-status-progress border-status-progress/20";
  return <span className={cn(base, cls)}>{EVENT_STATUS_LABEL[status]}</span>;
}
