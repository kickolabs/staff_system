import { cn } from "@/lib/utils";
import {
  FINANCE_STATUS_META,
  TASK_STATUS_META,
  type FinanceStatus,
  type TaskStatus,
} from "@/lib/constants";

const base = "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap";

export function TaskStatusBadge({ status, className }: { status: TaskStatus; className?: string }) {
  const meta = TASK_STATUS_META[status];
  return (
    <span className={cn(base, meta.badge, className)}>
      <span className={cn("size-1.5 rounded-full", meta.dot)} aria-hidden />
      {meta.label}
    </span>
  );
}

export function FinanceStatusBadge({ status, className }: { status: FinanceStatus; className?: string }) {
  const meta = FINANCE_STATUS_META[status];
  return <span className={cn(base, meta.badge, className)}>{meta.label}</span>;
}
