import { cn } from "@/lib/utils";

/** Salary month payment status (Paid / Unpaid) – plus states before a record exists. */
export function PaymentStatusBadge({ status }: { status: "paid" | "unpaid" | "none" | "no_salary" }) {
  const meta = {
    paid: ["Paid", "bg-status-completed/10 text-status-completed border-status-completed/25"],
    unpaid: ["Unpaid", "bg-yellow-400/15 text-yellow-700 border-yellow-500/30"],
    none: ["Not generated", "bg-muted text-muted-foreground border-border"],
    no_salary: ["Salary not set", "bg-muted text-muted-foreground border-border"],
  }[status];
  return <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap", meta[1])}>{meta[0]}</span>;
}
