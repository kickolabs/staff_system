import { ShieldCheck, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

export function RoleBadge({ isSuperAdmin, className }: { isSuperAdmin: boolean; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
        isSuperAdmin
          ? "bg-brand-gradient text-white"
          : "border border-border bg-secondary text-secondary-foreground",
        className,
      )}
    >
      {isSuperAdmin ? <ShieldCheck className="size-3" /> : <UserRound className="size-3" />}
      {isSuperAdmin ? "Management" : "Employee"}
    </span>
  );
}
